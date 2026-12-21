'use strict';
const updater=(()=>{
 const invoke=agenda.checkBuild, android=!!native?.update, footer=$('footer [data-do=updates]');
 const link='https://github.com/settings/personal-access-tokens/new?name=Rollo%20updates&target_name=obsidian-chimera&contents=read';
 const hour=3600000;
 let lastAttempt=0,checked='',state=invoke?'checking':'web',version='',failure='',busy=false,queued=false,awaitingSettings=false;
 function text(){
  const label='v'+version;
  return {checking:'Checking GitHub…',web:'Automatic installs require the Windows or Android app.',
   setup:'Connect GitHub for automatic updates',current:'Up to date · '+label,
   ready:android?label+' verified and ready':label+' installed · Reopen Rollo to use it',
   installing:'Installation requested · '+label,permission:'Allow Rollo to install '+label,
   error:'Update check paused'}[state]||'Updates';
 }
 function panel(){
  let html='<section id="releaseStatus" class="panel"><h3 role="status">'+esc(text())+'</h3>';
  if(state==='web')return html+'</section>';
  html+='<p>obsidian-chimera/rollo-companion'+(checked?' · Checked '+esc(checked)+' UK':'')+'</p>';
  if(busy)return html+'</section>';
  if(failure)html+='<p class="warn">'+esc(failure)+'</p>';
  if(android&&['permission','ready','installing'].includes(state))
   html+=btn('update-install',state==='permission'?'Open install settings':'Install verified update','wide orange');
  html+='<small>Checks GitHub at launch and every six hours while open. '+(android?'Android may ask you to approve installation.':'Verified builds activate on your next launch.')+'</small>';
  if(state!=='setup')html+=btn('update-check','Check now','wide dark');
  const configure='<p>Use a fine-grained GitHub token. Select only <b>rollo-companion</b> under obsidian-chimera and grant <b>Contents · Read-only</b>. Save it on this device only.</p>'+
   btn('update-new','Create token on GitHub ↗','link')+
   '<label>Read-only token<input type="password" id="updateKey" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="365" placeholder="github_pat_…"></label>'+
   btn('update-save','Connect and check','wide orange');
  if(state==='setup')html+=configure;
  else html+='<details '+(state==='error'?'open':'')+'><summary>GitHub access</summary>'+configure+btn('update-clear','Forget token on this device','warn')+'</details>';
  return html+'</section>';
 }
 function refresh(){
  footer.textContent=['ready','permission','setup','error'].includes(state)?
   (state==='setup'?'Set up updates':state==='error'?'Check updates':'Update · v'+version):'Updates · v'+BUILD.version;
  footer.classList.toggle('link',['ready','permission','setup','error'].includes(state));
  if(modal.open&&$('#releaseStatus')&&!$('#updateKey')?.value)$('#releaseStatus').outerHTML=panel();
 }
 async function run(op='update-check',value=''){
  if(!invoke||busy)return;
  busy=true;failure='';
  if(op==='update-check'){lastAttempt=Date.now();state='checking'}
  refresh();
  try{
   const res=await invoke(op,value);
   version=res.version||'';state=res.state;
   if(state==='setup')checked='';
   else if(op==='update-check')checked=uk().time;
   if(state==='ready'&&android&&op==='update-check')queued=true;
   if(state==='ready'&&!android)notify('Rollo '+version+' is installed. Reopen to use it.');
   if(state==='permission'&&value!=='settings')notify('Open Updates to allow Android installation.');
  }catch(e){state='error';failure=clean(e.message,240);queued=false;awaitingSettings=false}
  finally{busy=false;refresh()}
  installWhenSafe();
 }
 function installWhenSafe(){
  if(!android||busy||document.hidden||!queued||state!=='ready')return;
  if(modal.open&&!$('#releaseStatus'))return;
  if($('.syncstatus')||$('#cloudBadge').textContent==='Syncing…'||$('#cloudBadge').textContent==='Pending'){
   setTimeout(installWhenSafe,3000);return;
  }
  queued=false;run('update-install');
 }
 function action(k){
  if(k==='update-new'){
   if(android)native.openTokenSettings();else window.open(link,'_blank','noopener,noreferrer');
  }else if(k==='update-save'){
   const key=$('#updateKey').value.trim();
   if(!key)throw Error('Enter your read-only token.');
   $('#updateKey').value='';run('update-check',key);
  }else if(k==='update-install'){
   awaitingSettings=state==='permission';queued=false;
   run('update-install',awaitingSettings?'settings':'');
  }else if(k==='update-clear'){queued=false;awaitingSettings=false;run(k)}
  else run();
 }
 function resume(){
  if(document.hidden||busy)return;
  if(awaitingSettings){awaitingSettings=false;run('update-install');return}
  if(queued){installWhenSafe();return}
  if(!modal.open&&state!=='setup'&&Date.now()-lastAttempt>=(state==='error'?15*60000:6*hour))run();
 }
 if(invoke){
  setInterval(resume,60000);
  document.addEventListener('visibilitychange',resume);
  modal.addEventListener('close',()=>setTimeout(installWhenSafe,100));
  window.addEventListener('online',()=>{if(state==='error'&&!modal.open)run()});
  window.addEventListener('pageshow',e=>{if(e.persisted&&!modal.open)run()});
  run();
 }
 return {panel,action};
})();
