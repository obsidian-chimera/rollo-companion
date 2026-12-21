'use strict';
// Only the native connector handles OAuth tokens. Responses contain account labels and read-only results.
const agenda=(()=>{
 const calendarRoot='https://www.googleapis.com/calendar/v3/';
 const tasksRoot='https://tasks.googleapis.com/tasks/v1/';
 const fragment=location.hash.match(/^#(\d{1,5})\.([A-Za-z0-9_-]{43})$/);
 let endpoint=null;
 if(location.protocol==='file:'){
  try{
   if(fragment){
    endpoint=fragment.slice(1);
    sessionStorage.setItem('rollo-bridge',JSON.stringify(endpoint));
    history.replaceState(null,'',location.href.split('#')[0]);
   }else{
    const old=JSON.parse(sessionStorage.getItem('rollo-bridge')||'null');
    if(old&&/^\d{1,5}$/.test(old[0])&&/^[A-Za-z0-9_-]{43}$/.test(old[1]))endpoint=old;
   }
  }catch{}
 }
 const supported=!!(native?.google||endpoint);
 let counter=0;
 const replies=new Map();
 window.rolloGoogleReply=(id,txt)=>{
  const accept=replies.get(id);
  if(accept){replies.delete(id);accept(txt)}
 };
 async function call(op,id='',url=''){
  const body=JSON.stringify({op,id,url});
  let data;
  if(native?.google){
   const n=++counter;
   const encoded=await new Promise((resolve,reject)=>{
    const tm=setTimeout(()=>{replies.delete(n);reject(Error('Request timed out. Reopen Rollo to retry.'))},240000);
    replies.set(n,txt=>{clearTimeout(tm);resolve(txt)});
    if(op.startsWith('update-'))native.update(n,body);else native.google(n,body);
   });
   data=JSON.parse(encoded);
  }else if(endpoint){
   try{
    const response=await fetch('http://127.0.0.1:'+endpoint[0]+'/api',{method:'POST',body,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','X-Rollo':endpoint[1]}});
    if(!response.ok)throw Error();
    data=await response.json();
   }catch{throw Error('The Windows connector is unavailable. Reopen the EXE and allow local network access if your browser asks.')}
  }else throw Error('Open Rollo on Android or use the Windows EXE to connect Google.');
  if(data?.error)throw Error(String(data.error));
  return data;
 }
 if(endpoint)setInterval(()=>call('ping').catch(()=>{}),45000);
 let accounts=[],busy='',notice='',focus='',kind='all';
 const states=new Map();
 const agendaPanel=$('#agenda'),mainView=$('main');
 const active=()=>!agendaPanel.hidden;
 const tabs=()=>document.querySelectorAll('nav [data-do]');
 function switchView(on){
  $('#localHero').hidden=on;mainView.hidden=on;agendaPanel.hidden=!on;
  for(const t of tabs())t.setAttribute('aria-pressed',String(on===(t.dataset.do==='agenda')));
  if(on)draw();else render();
 }
 const state=id=>states.get(id)||{events:[],tasks:[],warnings:[]};
 function formatError(e){
  const msg=e?.message||'Unable to load data.';
  if(msg==='Google HTTP 403')return 'Check that the API is enabled and that you have granted read access.';
  if(msg==='Google HTTP 401')return 'Access expired. Connect this account again.';
  if(msg==='Google HTTP 429')return 'Request limit reached. Please refresh later.';
  return clean(msg,250);
 }
 async function pages(id,root,query){
  const items=[];let pageToken='';
  for(let n=0;n<40;n++){
   const params=new URLSearchParams(query);
   if(pageToken)params.set('pageToken',pageToken);
   const res=await call('page',id,root+'?'+params);
   items.push(...(res.items||[]));
   if(!res.nextPageToken)return items;
   pageToken=res.nextPageToken;
  }
  throw Error('This list exceeds the current page limit.');
 }
 async function events(a){
  const calendars=await pages(a.id,calendarRoot+'users/me/calendarList',{fields:'nextPageToken,items(id,summary,primary,selected)',maxResults:250});
  const start=new Date(),end=new Date(+start+30*86400000);
  const result=[];
  for(const cal of calendars.filter(c=>c.id&&(c.primary||c.selected))){
   const rows=await pages(a.id,calendarRoot+'calendars/'+encodeURIComponent(cal.id)+'/events',{
    timeMin:start.toISOString(),timeMax:end.toISOString(),singleEvents:true,orderBy:'startTime',
    fields:'nextPageToken,items(id,status,summary,start,end)',maxResults:200});
   for(const row of rows){
    if(!row.start||row.status==='cancelled')continue;
    const when=row.start.dateTime?uk(Date.parse(row.start.dateTime)):{date:row.start.date,time:''};
    if(!valid(when.date))continue;
    result.push({...when,title:clean(row.summary)||'Busy',category:'events',source:clean(cal.summary)||'Calendar',account:a.email});
   }
  }
  return result;
 }
 async function tasks(a){
  const lists=await pages(a.id,tasksRoot+'users/@me/lists',{fields:'nextPageToken,items(id,title)',maxResults:100});
  const result=[];
  for(const list of lists.filter(l=>l.id)){
   const rows=await pages(a.id,tasksRoot+'lists/'+encodeURIComponent(list.id)+'/tasks',{showCompleted:false,showDeleted:false,showHidden:false,showAssigned:true,maxResults:100,
    fields:'nextPageToken,items(title,status,due,deadline,deleted,hidden)'});
   for(const row of rows){
    if(row.status==='completed'||row.deleted||row.hidden)continue;
    const d=row.deadline?.date;
    const deadline=d&&ymd(d.year,d.month,d.day);
    const date=valid(deadline)?deadline:(row.due||'').slice(0,10);
    result.push({date:valid(date)?date:'',time:'',category:'tasks',title:clean(row.title)||'Untitled task',source:clean(list.title)||'Tasks',account:a.email});
   }
  }
  return result;
 }
 async function sync(a){
  const next={...state(a.id),warnings:[]};
  for(const [type,get] of [['events',events],['tasks',tasks]]){
   busy='Reading '+(type==='events'?'Calendar':'Tasks')+' · '+a.email;
   draw();
   try{next[type]=await get(a);next[type+'At']=Date.now()}
   catch(e){next.warnings.push((type==='events'?'Calendar':'Tasks')+' · '+formatError(e)+(next[type+'At']?' Showing previous results.':''))}
  }
  states.set(a.id,next);
 }
 async function perform(work){
  if(busy)return;
  busy='Connecting…';notice='';draw();
  try{await work()}catch(e){notice=formatError(e)}finally{busy='';draw()}
 }
 function draw(){
  $('#accountLabel').textContent=accounts.length?'Google · '+accounts.length:'Google';
  const disabled=busy?'disabled':'';
  const shown=accounts.filter(a=>!focus||a.id===focus);
  const all=shown.flatMap(a=>[...state(a.id).events,...state(a.id).tasks]);
  const own=items.filter(x=>!x.done).map(x=>({...x,category:'local',account:'On this device',source:x.course||x.source}));
  const list=[...all,...(!focus?own:[])].filter(r=>kind==='all'||kind===r.category).sort((a,b)=>(a.date?stamp(a):'Z').localeCompare(b.date?stamp(b):'Z'));
  let controls='<div class="between"><div><h2>Google accounts</h2><small>Read-only · This device</small></div></div>';
  for(const a of accounts){
   const st=state(a.id);
   const at=Math.max(st.eventsAt||0,st.tasksAt||0);
   controls+='<article class="gaccount"><strong>'+esc(a.email)+'</strong><small>'+(at?st.events.length+(st.events.length===1?' event · ':' events · ')+st.tasks.length+(st.tasks.length===1?' task · ':' tasks · ')+uk(at).time+' UK':'Ready to refresh')+'</small>'+
    '<div class="between">'+btn('g-refresh','Refresh','link',disabled+' data-id="'+esc(a.id)+'"')+btn('g-remove','Remove','warn',disabled+' data-id="'+esc(a.id)+'"')+'</div>'+
    st.warnings.map(t=>'<p class="warn">'+esc(t)+'</p>').join('')+'</article>';
  }
  if(supported)controls+='<p class="hint">Rollo reads visible calendars for the next 30 days and open tasks. Google items stay out of local backups.</p>'+btn('g-add',icon('plus')+'Add Google account','wide dark',disabled);
  else controls+='<p>Use the Windows EXE or Android app for Google sign-in. The standalone page keeps your local deadlines available.</p>';
  if(endpoint)controls+='<details><summary>Windows sign-in help</summary><p>If Google asks for a client secret, download the Windows Desktop OAuth JSON and save it as rollo-desktop.json next to the EXE. Keep it private. Never use the Web client file.</p></details>';
  $('#accountPanel').innerHTML=controls;
  $('#accountPanel').hidden=!supported&&accounts.length>0;
  let html='<div class="between"><h2>Upcoming</h2>'+ (accounts.length?btn('g-sync','Refresh all','dark',disabled):'')+'</div>';
  if(accounts.length)html+='<label class="filterLabel">Show<select id="accountChoice"><option value="">All accounts + local</option>'+accounts.map(a=>'<option value="'+esc(a.id)+'" '+(focus===a.id?'selected':'')+'>'+esc(a.email)+'</option>').join('')+'</select></label>';
  html+='<div class="filters">'+[['all','All'],['events','Calendar'],['tasks','Tasks'],...(!focus?[['local','Local']]:[])].map(([id,txt])=>btn('g-kind',txt,kind===id?'picked':'','data-id="'+id+'"')).join('')+'</div>';
  if(busy||notice)html+='<p role="status" class="syncstatus '+(busy?'':'warn')+'">'+esc(busy||notice)+'</p>';
  if(!accounts.length&&!busy&&supported)html+='<section class="panel invite"><h3>Bring your calendars together</h3><p>Choose a Google account to see your events and tasks here. Your Moodle data stays on this device.</p>'+btn('g-add','Connect Google','orange')+'</section>';
  if(!list.length&&accounts.length&&!busy)html+='<div class="empty"><h3>No items in this view</h3><p>Refresh to read Google or choose another filter. Check account messages for any missing data.</p></div>';
  let prev=null;
  for(const row of list){
   if(prev!==row.date){
    prev=row.date;
    html+='<h3 class="group">'+(row.date?(row.date===uk().date?'Today · ':'')+label(row.date,{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'No date')+'</h3>';
   }
   const name={events:'Calendar',tasks:'Tasks',local:'Local'}[row.category];
   html+='<div class="task grow"><div class="badge '+row.category+'">'+icon(row.category==='events'?'calendar':row.category==='tasks'?'done':'folder',19)+'</div><div class="gcopy"><strong>'+esc(row.title)+'</strong><small>'+esc(name+' · '+row.source+' · '+row.account)+'</small></div><span class="due">'+(row.time|| (row.category==='events'?'All day':''))+'</span></div>';
  }
  $('#agendaList').innerHTML=html;
 }
 function action(op,id){
  if(op==='agenda'){switchView(true);return}
  if(op==='deadlines'){switchView(false);return}
  if(op==='g-kind'){kind=id;draw();return}
  if(op==='g-remove'){
   const a=accounts.find(a=>a.id===id);if(!a)return;
   show('Remove account?','<p>Forget '+esc(a.email)+' on this device and clear its agenda here. Google data stays unchanged. You can also revoke Rollo under Google Account → Third-party connections.</p>'+btn('g-confirm','Remove from Rollo','orange','data-id="'+esc(id)+'"'));
   return;
  }
  if(op==='g-confirm')modal.close();
  perform(async()=>{
   if(op==='g-confirm'){
    await call('remove',id);accounts=accounts.filter(a=>a.id!==id);states.delete(id);
    if(focus===id)focus='';notice='Account removed from this device.';
   }else if(op==='g-add'){
    busy='Finish sign-in with Google, then return to Rollo.';draw();
    const a=await call('add');
    accounts=await call('list');focus='';kind='all';await sync(a);
   }else if(op==='g-refresh'||op==='g-sync'){
    for(const a of accounts)if(op==='g-sync'||a.id===id)await sync(a);
   }
  });
 }
 $('#agendaList').addEventListener('change',e=>{if(e.target.id==='accountChoice'){focus=e.target.value;kind='all';draw()}});
 if(supported)perform(async()=>{accounts=await call('list')});
 return {action,draw,active,checkBuild:(endpoint||native?.update)?((op,value)=>call(op,'',value)):null,desktopVault:endpoint ? (value)=>call(value===undefined?'vault-read':'vault-write','',value||'') : null};
})();
