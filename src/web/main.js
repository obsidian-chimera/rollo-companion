'use strict';
const $=s=>document.querySelector(s);
const native=window.RolloAndroid;
const modal=$('#dialog');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
  plus:'M12 5v14M5 12h14',file:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',switch:'M3 8h18l-5-5M21 16H3l5 5',
  close:'M6 6l12 12M6 18 18 6',calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 11h16m-11 5 2 2 4-4',
  back:'M15 6l-6 6 6 6',next:'M9 6l6 6-6 6',search:'M18 10a8 8 0 1 0-16 0 8 8 0 1 0 16 0m-2 6 5 5',
  done:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12l3 3 5-6',circle:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  folder:'M3 6h7l2 2h9v12H3zM3 11h18',sun:'M6 13a6 6 0 0 1 12 0M3 16h18M6 20h12M12 2v2m8 1-2 2M4 5l2 2'
};
function icon(k,n=18){return '<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'}
for(let [id,k] of Object.entries({add:'plus',import:'file',sync:'switch',find:'search'}))$('#'+id).insertAdjacentHTML('afterbegin',icon(k));
const storageKey='rollo-v1';
let items=[],loadError=false;
try{items=JSON.parse(localStorage.getItem(storageKey)||'[]').map(record)}catch(e){loadError=true;$('#local').textContent='Storage error'}
let tab='active',filter='',month=uk().date.slice(0,7),timer,editing=null,drafts=[],raw='',isBackup=false;
function notify(s){clearTimeout(timer);$('#toast').textContent=s;timer=setTimeout(()=>$('#toast').textContent='',3300)}
function save(next){
 if(loadError)throw Error('Storage unavailable. Reopen in a regular browser profile.');
 if(next.length>2000)throw Error('This version supports up to 2,000 deadlines.');
 localStorage.setItem(storageKey,JSON.stringify(next));items=next;render();cloud.changed();
}
function uuid(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')}
function label(d,opt={day:'numeric',month:'short'}){return new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{...opt,timeZone:'UTC'})}
function btn(action,text,style='',extra=''){return '<button type="button" data-do="'+action+'" class="'+style+'" '+extra+'>'+text+'</button>'}
function resetView(){tab='active';filter='';$('#query').value='';$('#query').hidden=true;month=uk().date.slice(0,7)}
function render(){
 const now=uk(),today=now.date;
 const active=items.filter(x=>!x.done),overdue=x=>stamp(x)<stamp(now);
 const late=active.filter(overdue).length,soon=active.filter(x=>!overdue(x)&&x.date<day(today,7)).length;
 $('#today').innerHTML=icon('sun',20)+label(today,{weekday:'long',day:'numeric',month:'long'});
 $('#summary').textContent=active.length?soon+' due in the next 7 days  ·  '+late+' overdue':items.length?'All caught up.':'Your Moodle dates and personal tasks in one place.';
 document.querySelectorAll('.tabs button').forEach(b=>{let on=b.dataset.do===tab;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',on)});
 const q=$('#query').value.toLowerCase().trim();
 const list=items.filter(x=>x.done===(tab==='done')&&(!filter||filter===x.date)&&(x.title+' '+x.course).toLowerCase().includes(q)).sort((a,b)=>stamp(a).localeCompare(stamp(b))*(tab==='done'?-1:1));
 let html=filter?btn('clear',label(filter,{day:'numeric',month:'short',year:'numeric'})+icon('close'),'dark'):'';
 if(loadError)html+='<p class="error">Cannot read local storage. Reopen using the same profile or restore your backup in a fresh browser.</p>';
 else if(!list.length){
  const restricted=q||filter,empty=!items.length&&tab==='active'&&!restricted;
  html+='<div class="empty"><div class="symbol">'+icon('calendar',31)+'</div><h2>'+(empty?'Add your first deadline':restricted?'No matches':tab==='done'?'Nothing completed yet':'All caught up')+'</h2><p>'+(empty?'Paste dates from your Moodle Timeline or import a calendar file. You can review each date before saving.':restricted?'Choose another date or clear the filters.':tab==='done'?'Tick an open item to move it here.':'There are no open deadlines on this device.')+'</p>'+ (restricted?btn('clear','Clear filters','dark'):empty?btn('import','Paste deadlines','dark'):btn(tab==='done'?'active':'add',tab==='done'?'View open items':'Add deadline','dark'))+'</div>';
 }
 let prev='';
 for(const x of list){
  let group=x.done?label(x.date,{month:'long',year:'numeric'}):overdue(x)?'Overdue':x.date===today?'Today':x.date===day(today,1)?'Tomorrow':x.date<day(today,7)?'Next 7 days':label(x.date,{month:'long',year:'numeric'});
  if(group!==prev)html+='<h3 class="group">'+group+'</h3>';
  prev=group;
  html+='<div class="task '+(x.done?'finished':'')+'">'+btn('toggle',icon(x.done?'done':'circle',22),'status','data-id="'+x.id+'" aria-label="'+(x.done?'Reopen ':'Complete ')+esc(x.title)+'"')+btn('edit','<span><strong>'+esc(x.title)+'</strong><small>'+esc([x.course,x.source].filter(Boolean).join(' · '))+'</small></span><span class="due '+(overdue(x)&&!x.done?'late':'')+'">'+label(x.date)+'<small>'+(x.time||'Time unset')+'</small></span>','open','data-id="'+x.id+'"')+'</div>';
 }
 $('#list').innerHTML=html;
 const first=month+'-01',offset=(new Date(first+'T12:00:00Z').getUTCDay()+6)%7;
 let grid=['M','T','W','T','F','S','S'].map(t=>'<div>'+t+'</div>').join('')+'<i></i>'.repeat(offset);
 const selected=items.filter(x=>x.done===(tab==='done')).map(x=>x.date);
 for(let i=1;i<=31;i++){
  let d=month+'-'+two(i);if(!valid(d))break;
  grid+=btn('date',i,(d===today?'now ':'')+(selected.includes(d)?'has ':'')+(filter===d?'focus':''),'data-id="'+d+'" aria-label="'+label(d,{day:'numeric',month:'long',year:'numeric'})+'"');
 }
 $('#month').innerHTML='<div class="between"><h3>'+label(first,{month:'long',year:'numeric'})+'</h3><div>'+btn('prev',icon('back'),'','aria-label="Previous month"')+btn('next',icon('next'),'','aria-label="Next month"')+'</div></div><div class="grid">'+grid+'</div><div class="between"><small><b>●</b> '+(tab==='done'?'Completed':'Open')+' deadlines</small>'+btn('today','Today','link')+'</div>';
}
function show(title,content){
 modal.innerHTML='<div class="between"><h2 id="heading">'+title+'</h2>'+btn('close',icon('close',21),'dark','aria-label="Close"')+'</div>'+content+'<div class="error" role="alert"></div>';
 if(!modal.open)modal.showModal();modal.scrollTop=0;
}
function message(s){if(modal.open){const err=$('.error[role=alert]');err.textContent=s;err.scrollIntoView({block:'nearest'})}else notify(s)}
function editor(x){
 return '<label>Title<input name="title" maxlength="140" placeholder="Lab report" value="'+esc(x.title)+'"></label><label>Module or project<input name="course" maxlength="48" placeholder="Optional" value="'+esc(x.course)+'"></label><div class="fields"><div><label>Date<input type="date" name="date" value="'+esc(x.date)+'" min="2000-01-01" max="2099-12-31"></label></div><div><label>Time (UK)<input type="time" name="time" value="'+esc(x.time)+'"></label></div></div>';
}
function getFields(node,x){
 const obj={...x};for(let name of ['title','course','date','time'])obj[name]=node.querySelector('[name='+name+']').value;
 return record(obj)
}
function openImport(txt=''){
 show('Import from Moodle','<p>Sign in and complete MFA in your own browser. Copy the Timeline date headings, times, titles and module lines together. Repeated entries are skipped.</p>'+btn('moodle','Open UCL Moodle','link')+'<label for="paste">Deadline text · include the year</label><textarea id="paste" maxlength="60000" placeholder="ELEC0009 Lab report – 19 January 2027, 16:00&#10;Project review – 22/01/2027 12:30"></textarea><div class="hint">Processed on this device. Never paste passwords, login codes or private URLs.</div><div class="row">'+btn('review','Review dates','orange')+btn('choose',icon('folder')+'Open .ics file','dark')+'</div>');
 $('#paste').value=txt;
}
function preview(result,backup=false){
 if(!result.rows.length)throw Error('No deadlines recognised. Include the heading with the full date, time and activity details, or add it manually.');
 if(result.rows.length>2000)throw Error('Split the file into smaller groups.');
 isBackup=backup;
 const plan=raw?planPaste(result.rows,items):{rows:result.rows,duplicates:0};
 drafts=plan.rows;
 let html=plan.duplicates?'<p class="duplicates">'+plan.duplicates+' already imported or repeated · skipped</p>':'';
 if(result.skipped)html+='<p class="warn">'+result.skipped+' skipped. Check the original.</p>';
 if(result.warnings?.length)html+='<p>'+result.warnings.slice(0,5).map(esc).join('<br>')+'</p>';
 if(!drafts.length){
  show('No new deadlines',html+btn('close','Done','orange'));return;
 }
 html+='<p>'+esc(result.info)+'</p><div class="between">'+btn('all','Select all','link')+btn('none','Select none','link')+'</div>';
 drafts.forEach((x,i)=>{
  const match=raw?items.find(y=>y.id===x.previous):locate(items,x);
  const label=match?(raw?'Review change':'Update matching item'):'Include item '+(i+1);
  html+='<div class="candidate"><label><input class="pick" type="checkbox" '+(match||x.review?'':'checked')+'>'+label+(x.done?' · Completed':'')+'</label>';
  if(x.kind||x.courseName)html+='<small>'+esc([x.kind,x.courseName].filter(Boolean).join(' · '))+'</small>';
  if(match)html+='<p class="hint">Saved · '+esc(match.title)+' · '+match.date+' '+match.time+(match.done?' · Completed':' · Open')+'</p>';
  if(x.review)html+='<p class="warn">'+esc(x.review)+'</p>';
  html+=editor(x)+'</div>';
 });
 show('Review '+drafts.length+(drafts.length===1?' date':' dates'),html+'<div class="row bar">'+btn('commit','Save selected','orange')+btn('back',raw?'Edit text':'Cancel','dark')+'</div>');
}
function download(type){
 const json=type==='backup',open=items.filter(x=>!x.done);
 if(!(json?items:open).length)throw Error(json?'Add a deadline before exporting.':'No open deadlines to export.');
 const file='Rollo-'+uk().date+(json?'.json':'.ics'),text=json?JSON.stringify({format:'rollo-1',items},null,2):calendar(open);
 if(native)native.saveFile(file,text);
 else{
  const a=document.createElement('a');a.download=file;a.href=URL.createObjectURL(new Blob([text],{type:json?'application/json':'text/calendar'}));document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
 }
}
function action(k,id){
 if(k.startsWith('update-'))return updater.action(k);
 if(k.startsWith('cloud-'))return cloud.action(k);
 if(k==='agenda'||k==='deadlines'||k.startsWith('g-'))return agenda.action(k,id);
 const old=items.find(x=>x.id===id);
 switch(k){
 case 'close':modal.close();break;
 case 'updates':updatePanel();break;
 case 'help':show('Help & privacy','<p>Rollo stores deadlines in this app or browser profile. Clearing its data or uninstalling can remove them. Export a backup first.</p><p>Dates use London time. Items with no time stay open until the day ends. Always check your actual submission page for time changes and extensions.</p><p>Imports are snapshots. Google Agenda refreshes on connection or request. Account links stay on your device and Google results stay in memory. Rollo Cloud optionally syncs saved deadlines, including Moodle details and completion status, via Supabase while Rollo is open. Google results stay separate. No AI calls or university sign-in. Use Transfer to move records between devices or add dates to a calendar.</p><p>Rollo never submits work. Marking an item complete updates your deadline list across linked devices.</p>');break;
 case 'import':openImport();break;
 case 'moodle':if(native)native.openMoodle();else window.open('https://moodle.ucl.ac.uk/my/','_blank','noopener,noreferrer');break;
 case 'review':raw=$('#paste').value;preview(parseText(raw));break;
 case 'back':if(raw)openImport(raw);else modal.close();break;
 case 'all':case 'none':document.querySelectorAll('.pick').forEach(n=>n.checked=k==='all');break;
 case 'commit':{
  const next=[...items];let count=0;
  document.querySelectorAll('.candidate').forEach((node,i)=>{
   if(!node.querySelector('.pick').checked)return;
   let x;try{x=getFields(node,drafts[i])}catch(e){throw Error('Item '+(i+1)+' – '+e.message)}
   const existing=raw?(next.find(y=>y.id===drafts[i].previous)||moodleMatch(next,x)):locate(next,x);
   if(raw&&existing&&stamp(existing)===stamp(x)&&!legacyId(existing))return;
   if(existing){
    if(!items.includes(existing))throw Error('Two selections match. Untick the duplicate.');
    if(!isBackup){x.done=existing.done;x.source=existing.source;}
    x.id=existing.id;x.uid=x.uid||existing.uid;next[next.indexOf(existing)]=x;
   }else{x.id=x.id||uuid();next.push(x)}
   count++;
  });
  if(!count)throw Error('Select at least one entry. Matching items are unticked by default.');
  resetView();save(next);agenda.action('deadlines');modal.close();notify('Saved '+count+(count===1?' item':' items'));break;
 }
 case 'active':case 'done':tab=k;filter='';render();break;
 case 'search':$('#query').hidden=!$('#query').hidden;$('#query').value='';if(!$('#query').hidden)$('#query').focus();render();break;
 case 'clear':filter='';$('#query').value='';render();break;
 case 'date':filter=filter===id?'':id;render();if(innerWidth<=760)$('#list').scrollIntoView({block:'start'});break;
 case 'prev':case 'next':{
  let m=day(month+'-01',k==='prev'?-1:31).slice(0,7);if(valid(m+'-01'))month=m;filter='';render();break;
 }
 case 'today':month=uk().date.slice(0,7);filter=uk().date;render();if(innerWidth<=760)$('#list').scrollIntoView();break;
 case 'toggle':if(old){save(items.map(x=>x===old?{...x,done:!x.done}:x));notify(old.done?'Reopened':'Marked complete')}break;
 case 'edit':case 'add':
  editing=old||{date:filter||uk().date,time:'',course:'',title:'',done:false,source:'Manual'};
  show(old?'Edit deadline':'Add deadline',(old?.kind?'<p>'+esc([old.kind,old.courseName].filter(Boolean).join(' · '))+'</p>':'')+editor(editing)+'<small>Use London time. Leave time blank if unknown.</small><div class="row">'+btn('save','Save deadline','orange')+(old?btn('delete','Delete','warn'):'')+'</div>');break;
 case 'save':{
  const x=getFields(modal,editing);
  if(items.some(y=>key(x)===key(y)&&x.id!==y.id))throw Error('That deadline already exists.');
  x.id=x.id||uuid();if(!editing.id)resetView();
  save(items.filter(y=>y.id!==x.id).concat(x));modal.close();notify('Deadline saved');break;
 }
 case 'delete':show('Delete deadline?','<p>'+esc(editing.title)+' will be removed from this device and from your other devices when synced.</p><div class="row">'+btn('remove','Delete','orange')+btn('close','Cancel','dark')+'</div>');break;
 case 'remove':save(items.filter(x=>x.id!==editing.id));modal.close();notify('Deadline deleted');break;
 case 'transfer':show('Transfer deadlines',btn('cloud-open','Rollo Cloud · Sync devices','wide dark')+'<p>Export a private JSON file and move it to your other device. Open it there to review and merge changes. Files are unencrypted, so keep them private.</p>'+btn('backup',icon('file')+'Export Rollo backup','wide dark')+btn('choose',icon('folder')+'Import backup or .ics','wide dark')+'<p>Calendar files include open deadlines only. Import them into your calendar and set alerts there. Future changes require a new export.</p>'+btn('ics',icon('calendar')+'Export calendar (.ics)','wide dark'));break;
 case 'choose':if(native)native.chooseFile();else $('#file').click();break;
 case 'ics':case 'backup':download(k);break;
 }
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b)try{action(b.dataset.do,b.dataset.id)}catch(e){message(e.message)}});
$('#query').addEventListener('input',render);
$('#file').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
  if(file.size>3000000)throw Error('Select a file under 3 MB.');
  window.loadImport(await file.text());
 }catch(e){message('Unable to read the selected file.')}
};
window.loadImport=txt=>{
 try{
  if(txt===null)throw Error('Unable to read this file. Choose a local backup or calendar under 3 MB.');
  const data=txt.trim();raw='';
  if(data.startsWith('{')){if(JSON.parse(data).format==='rollo-release-1')updatePanel(parseRelease(data));else preview(transfer(data),true);}
  else if(/^BEGIN:VCALENDAR/i.test(data))preview(parseICS(data));
  else throw Error('Choose an .ics, Rollo backup or release JSON file.');
 }catch(e){message(e instanceof SyntaxError?'Invalid JSON file.':e.message)}
};
modal.addEventListener('close',()=>{drafts=[];raw='';editing=null;modal.innerHTML=''});
window.receiveShare=s=>{if(s)openImport(s)};
window.exportNotice=ok=>{if(ok){modal.close();notify('File saved')}else message('Could not save this file.')};
render();setInterval(()=>{if(!modal.open)render()},60000);
