'use strict';
const updater=(()=>{
 const invoke=agenda.checkBuild, android=!!native?.update, footer=$('footer [data-do=updates]');
 const hour=3600000;
 let lastAttempt=0,checked='',state=invoke?'checking':'web',version='',failure='',busy=false,queued=false,awaitingSettings=false;
 function text(){
  const label='v'+version;
  return {checking:'Checking GitHub…',web:'Automatic installs require the Windows or Android app.',
   current:'Up to date · '+label,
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
  html+='<small>Checks public GitHub updates at launch and every six hours while open. Rollo verifies each download before installing. '+(android?'Android may ask you to approve installation.':'Verified builds activate on your next launch.')+'</small>';
  html+=btn('update-check','Check now','wide dark');
  return html+'</section>';
 }
 function refresh(){
  footer.textContent=['ready','permission','error'].includes(state)?
   (state==='error'?'Check updates':'Update · v'+version):'Updates · v'+BUILD.version;
  footer.classList.toggle('link',['ready','permission','error'].includes(state));
  if(modal.open&&$('#releaseStatus'))$('#releaseStatus').outerHTML=panel();
 }
 async function run(op='update-check',value=''){
  if(!invoke||busy)return;
  busy=true;failure='';
  if(op==='update-check'){lastAttempt=Date.now();state='checking'}
  refresh();
  try{
   const res=await invoke(op,value);
   version=res.version||'';state=res.state;
   if(op==='update-check')checked=uk().time;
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
  if(k==='update-install'){
   awaitingSettings=state==='permission';queued=false;
   run('update-install',awaitingSettings?'settings':'');
  }else if(k==='update-check')run();
 }
 function resume(){
  if(document.hidden||busy)return;
  if(awaitingSettings){awaitingSettings=false;run('update-install');return}
  if(queued){installWhenSafe();return}
  if(!modal.open&&Date.now()-lastAttempt>=(state==='error'?15*60000:6*hour))run();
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
