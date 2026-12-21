'use strict';
// Rollo Cloud uses a Supabase Auth session independent of Google account access.
const cloud=(()=>{
 const url=CLOUD.url, table='/rest/v1/rollo_deadlines';
 const linkKey='rollo-cloud-v1';
 let session=null, busy=false, retry, pending=null, problem='', status='',last='';
 let link=null;
 try{link=JSON.parse(localStorage.getItem(linkKey)||'null');if(link)link.base=collection(link.base)}
 catch{problem='Cannot read sync history. Export a backup before resetting storage.';link=null;loadError=true}
 const vault=native?.storeSession?async value=>{
  if(value===undefined)return native.readSession();
  if(!native.storeSession(value))throw Error('Cannot update the Android session.');
 }:agenda.desktopVault;
 let restoring=!!(link&&vault);
 const linked=()=>session&&link?.id===session.user.id;
 const panel=()=>modal.open&&!!$('#cloudDialog');
 const title=()=>busy?'Syncing…':problem?'Check sync':pending?'Review changes':linked()?(last?'Synced · '+last:'Pending'):link?'Sign in':'Set up sync';
 function paint(){
  $('#cloudBadge').textContent=title();
  $('#cloudBadge').classList.toggle('attention',!!problem||!!pending);
  $('#cloudBadge').classList.toggle('connected',!!last&&!busy&&!!linked()&&!problem&&!pending);
 }
 function display(){
  let html='<div id="cloudDialog">';
  if(busy)html+='<p role="status">'+esc(status||'Checking for changes…')+'</p>';
  else if(!session){
   html+='<p>Keep deadlines and completion status in sync across Windows and Android. Google events, Google accounts and raw Moodle text stay on this device.</p>'+
    '<label>Rollo email<input id="cloudEmail" type="email" autocomplete="username" maxlength="254" placeholder="Your Supabase team email"></label>'+
    '<label>Rollo password<input id="cloudPassword" type="password" autocomplete="current-password" maxlength="256" placeholder="Use a separate password"></label>'+
    '<div class="row">'+btn('cloud-login','Sign in','orange')+btn('cloud-create','Create account','dark')+'</div>'+
    '<p class="hint">For first use, create a Rollo account with your Supabase organisation email and a new password of at least 12 characters. Confirm the email, then sign in here on each device.</p>';
   if(!vault)html+='<small>This browser keeps you signed in only until reload.</small>';
  }else{
   html+='<p class="cloudEmail">'+esc(session.user.email)+'</p>';
   if(!linked()){
    html+='<p>Merge the '+items.length+' deadlines on this device, including completed items, with your private list in London. Changes and deletions will sync automatically while Rollo is open.</p>'+
     '<p>Anyone using this device profile can see the local copy. Export a backup before linking.</p>'+btn('cloud-enable','Merge and enable sync','orange');
   }else if(pending){
    html+='<p>These deadlines changed on both devices. Select which version to keep for each one.</p>';
    const describe=x=>x?esc([x.title,x.course,x.date,x.time,x.done?'Completed':'Open'].filter(Boolean).join(' · ')):'Deleted';
    pending.conflicts.forEach((c,i)=>{
     html+='<fieldset><legend>Change '+(i+1)+'</legend>';
     for(const [v,label,x] of [['device','This device',c.local],['cloud','Cloud',c.remote]])
      html+='<label class="cloudChoice"><input type="radio" name="conflict'+i+'" value="'+v+'"><span><strong>'+label+'</strong><br>'+describe(x)+'</span></label>';
     html+='</fieldset>';
    });
    html+=btn('cloud-resolve','Save choices and sync','orange');
   }else{
    html+='<p>'+items.length+' deadlines · '+(last?'Last synced at '+last+' UK':'Waiting for first sync')+'</p>'+
     '<p>Edits, completions and deletions sync while the app is open. Google account links and events stay on this device.</p>'+btn('cloud-run','Sync now','orange');
   }
   html+='<p>Signing out stops sync and leaves your local deadlines here.</p>'+btn('cloud-out','Sign out on this device','dark');
  }
  html+='<p role="status" class="'+(problem?'warn':'duplicates')+'">'+esc(problem||(!busy&&status)||'')+'</p></div>';
  show('Rollo Cloud',html);
 }
 async function request(path,method='GET',body,auth=false){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
  const headers={apikey:CLOUD.key};
  if(auth)headers.Authorization='Bearer '+session.access_token;
  if(body)headers['Content-Type']='application/json';
  if(path.startsWith(table)&&body)headers.Prefer='return=representation';
  try{
   const res=await fetch(url+path,{method,headers,body:body?JSON.stringify(body):undefined,signal:ctl.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
   const txt=await res.text();
   if(!res.ok){
    const failure=Error(res.status===429?'Too many attempts. Wait and try later.':
     res.status===409?'The list changed on another device. Sync again.':
     path.includes('signup')?'Registration failed. Use your Supabase team email and a new strong password.':
     path.includes('/token')?'Sign in again. Check your email confirmation and Rollo password.':
     res.status===401?'Session expired. Sign in again.':'Cloud request failed ('+res.status+'). Your local changes are safe.');
    failure.code=res.status;throw failure;
   }
   return txt?JSON.parse(txt):null;
  }catch(e){
   if(e.code&&e.name==='Error')throw e;
   throw Error('Cannot reach Rollo Cloud. Local changes are saved. Retry when online.');
  }finally{clearTimeout(timer)}
 }
 async function run(work,manual=true){
  if(busy)return;
  busy=true;problem='';status='';paint();
  if(panel())display();
  try{await work()}catch(e){problem=clean(e.message,250);if(manual&&!panel())notify(problem)}
  finally{busy=false;paint();if(panel())display()}
 }
 async function accept(data){
  if(!data?.access_token||!data?.refresh_token||!data.user?.id)throw Error('Sign in again to continue.');
  if(link&&link.id!==data.user.id)throw Error('This device is linked to another Rollo account. Sign in with the original account to protect your local copy.');
  restoring=false;
  session={...data,until:Date.now()+(data.expires_in||3600)*1000};
  if(linked()&&vault)await vault(data.refresh_token);
 }
 async function refresh(token){
  try{
   const data=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:token});
   await accept(data);
  }catch(e){
   if([400,401,403].includes(e.code)){session=null;restoring=false;if(vault)await vault('')}
   throw e;
  }
 }
 function schedule(delay=1200){
  if(!link)return;
  clearTimeout(retry);
  retry=setTimeout(()=>{if(busy||modal.open){schedule(2000);return}background()},delay);
 }
 function background(){
  if(!link||busy||pending||modal.open||document.hidden||loadError)return;
  run(async()=>{
   if(!session&&restoring){
    const token=await vault();
    if(!token){restoring=false;return}
    await refresh(token);
   }
   if(linked())await sync();
  },false);
 }
 function changed(){pending=null;last='';paint();if(linked())schedule()}
 const snapshot=()=>JSON.stringify(items);
 const current=()=>JSON.stringify(JSON.parse(localStorage.getItem(storageKey)||'[]').map(record))===snapshot();
 async function sync(resolve){
  if(loadError||!linked())throw Error('Connect a Rollo account before syncing.');
  if(!current())throw Error('Another window edited this list. Reopen Rollo to sync.');
  if(session.until<Date.now()+90000)await refresh(session.refresh_token);
  for(let attempt=0;attempt<3;attempt++){
   const local=snapshot(),localItems=JSON.parse(local);
   // An unchanged active device only needs a small revision check.
   if(!resolve&&link.revision&&sameRow(localItems,link.base)){
    const [head]=await request(table+'?select=revision&limit=1','GET',null,true);
    if(head?.revision===link.revision&&snapshot()===local&&current()){
     last=uk().time;status='Up to date';return;
    }
   }
   const [cloudRow]=await request(table+'?select=revision,items&limit=1','GET',null,true);
   const revision=cloudRow?.revision||0;
   if(revision<link.revision)throw Error('The latest cloud version is missing. Automatic sync has paused.');
   if(local!==snapshot())continue;
   if(!current())throw Error('Local changes detected in another window. Reopen Rollo.');
   const remote=collection(cloudRow?.items||[]);
   const choices=resolve&&resolve.revision===revision&&resolve.local===local?resolve.decisions:{};
   const {merged,conflicts}=reconcile(link.base,localItems,remote,choices);
   if(conflicts.length){
    pending={revision,local,conflicts};
    if(!panel())notify('Sync needs review. Open Rollo Cloud.');
    return;
   }
   pending=null;
   if(modal.open&&!panel()){schedule();return}
   let saved=cloudRow;
   if(!revision||!sameRow(merged,remote)){
    try{
     const path=table+(revision?'?revision=eq.'+revision:'');
     [saved]=await request(path,revision?'PATCH':'POST',{items:merged},true);
     if(!saved)continue;
    }catch(e){if(e.code===409)continue;throw e}
   }
   if(local!==snapshot()||!current()||(modal.open&&!panel())){schedule();return}
   const updated={id:link.id,base:collection(saved.items),revision:saved.revision};
   if(!sameRow(merged,updated.base))throw Error('Cloud response changed. Please sync again.');
   if(!sameRow(items,merged)){
    localStorage.setItem(storageKey,JSON.stringify(merged));items=merged;render();agenda.draw();
   }
   localStorage.setItem(linkKey,JSON.stringify(updated));link=updated;
   last=uk().time;status='Up to date';return;
  }
  throw Error('Your list changed during sync. Retry in a moment.');
 }
 function action(op){
  if(op==='cloud-open'){display();return}
  if(busy)return;
  if(op==='cloud-login'||op==='cloud-create'){
   const email=$('#cloudEmail').value.trim(),password=$('#cloudPassword').value;
   if(!email||!$('#cloudEmail').checkValidity()||!password)throw Error('Enter your Rollo email and password.');
   if(op==='cloud-create'&&password.length<12)throw Error('Use at least 12 characters for a new password.');
   run(async()=>{
    if(op==='cloud-create'){
     // Confirmation does not need to deliver a session to the browser redirect.
     const digest=await crypto.subtle.digest('SHA-256',crypto.getRandomValues(new Uint8Array(32)));
     const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
     await request('/auth/v1/signup','POST',{email,password,code_challenge:challenge,code_challenge_method:'s256'});
     status='Check your email for the confirmation link. Return here and sign in after confirming, even if the redirect page does not open.';return;
    }
    await accept(await request('/auth/v1/token?grant_type=password','POST',{email,password}));
    if(linked())await sync();
   });
  }else if(op==='cloud-enable')run(async()=>{
   if(loadError)throw Error('Cannot link while local storage is unavailable.');
   const initial={id:session.user.id,base:[],revision:0};
   localStorage.setItem(linkKey,JSON.stringify(initial));link=initial;
   if(vault)await vault(session.refresh_token);
   await sync();
  });
  else if(op==='cloud-out')run(async()=>{
   if(vault)await vault('');
   try{await request('/auth/v1/logout?scope=local','POST',null,true);status='Signed out.'}
   catch{status='Signed out locally. The server could not confirm revocation.'}
   session=null;restoring=false;pending=null;last='';clearTimeout(retry);
  });
  else if(op==='cloud-run')run(()=>sync());
  else if(op==='cloud-resolve'){
   const decisions=Object.create(null);
   pending.conflicts.forEach((c,i)=>{
    const choice=$('input[name=conflict'+i+']:checked');
    if(!choice)throw Error('Select a version for each change.');
    decisions[c.id]=choice.value;
   });
   run(()=>sync({...pending,decisions}));
  }
 }
 paint();
 if(link)background();
 setInterval(()=>{if(linked()||restoring)background()},60000);
 window.addEventListener('online',()=>{if(linked()||restoring)schedule(100)});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(linked()||restoring))schedule(200)});
 return {action,changed,enabled:()=>!!link};
})();
