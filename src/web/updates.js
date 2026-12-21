'use strict';
function compareVersions(a,b){
 const parts=s=>{
  if(typeof s!=='string'||!/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(s))throw Error('Invalid release version.');
  return s.split('.').map(Number);
 };
 const x=parts(a),y=parts(b);
 for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);
 return 0;
}
function parseRelease(text){
 const v=JSON.parse(text);
 if(v?.format!=='rollo-release-1'||v.app!=='com.xerorollover.rollo'||v.channel!==BUILD.channel||
    !Number.isSafeInteger(v.androidCode)||v.androidCode<1||typeof v.notes!=='string'||v.notes.length>1500)
  throw Error('Choose a stable Rollo release manifest.');
 const state=compareVersions(v.version,BUILD.version);
 if(Math.sign(v.androidCode-BUILD.androidCode)!==state)throw Error('Android version code conflicts with this version.');
 for(const asset of ['Rollo-Android.apk','Rollo-Windows-x64.exe','Rollo.html']){
  if(!/^[0-9a-f]{64}$/.test(v.sha256?.[asset]||''))throw Error('Missing or invalid release checksums.');
 }
 return {state,version:v.version,notes:v.notes,sha256:v.sha256};
}
function updatePanel(release){
 let html='<p>Installed · '+BUILD.version+' · Stable</p>';
 if(release){
  const msg=release.state>0?'Newer version listed':release.state===0?'Same version as installed':'Older version listed';
  html+='<section class="panel"><h3>'+msg+' · '+esc(release.version)+'</h3><p>'+esc(release.notes)+'</p><details><summary>Expected SHA-256</summary>';
  for(const asset of ['Rollo-Android.apk','Rollo-Windows-x64.exe','Rollo.html'])html+='<p>'+asset+'<br><code>'+esc(release.sha256[asset])+'</code></p>';
  html+='</details></section>';
 }
 html+='<p>Open an update.json file from a trusted Rollo release to compare versions offline. This checks the version only. It cannot authenticate a file or install an update.</p>';
 html+=btn('choose',icon('folder')+'Check release file','wide dark');
 html+='<p>Back up your deadlines before manually installing a newer build.</p>'+btn('transfer','Transfer & backup','link');
 show('Updates',html);
}
