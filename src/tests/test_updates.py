"""Offline renderer tests. No credential or GitHub requests leave the test."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
uri=(root/'release/Rollo.html').as_uri()
mock=r"""
window.checks=0;window.installs=0;window.mode='setup';
window.RolloAndroid={google(n){setTimeout(()=>rolloGoogleReply(n,"[]"),5)},update(n,body){
 const {op,url}=JSON.parse(body);
 let state=window.mode;
 if(op==='update-check'){
   checks++;
   if(url)state=window.mode='current';
 }
 if(op==='update-clear')state=window.mode='setup';
 if(op==='update-install'){installs++;state='installing'}
 const reply=state==='error'?{error:'No network'}:{state,version:state==='current'?'0.5.0':'0.6.0'};
 setTimeout(()=>rolloGoogleReply(n,JSON.stringify(reply)),15)
}};
"""
with sync_playwright() as s:
 b=s.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'))
 for width in [360,1280]:
  p=b.new_page(viewport={'width':width,'height':810})
  p.set_default_timeout(4500)
  errors=[]
  p.on('pageerror',lambda err:errors.append(str(err)))
  p.add_init_script(mock)
  p.goto(uri)
  def click(op): p.locator('[data-do="'+op+'"]:visible').first.click()
  p.get_by_text('Set up updates').wait_for()
  assert p.evaluate('checks')==1
  click('updates')
  p.screenshot(path='/tmp/update-'+str(width)+'.png')
  assert p.evaluate('document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth')
  p.fill('#updateKey','mock-value');click('update-save')
  p.get_by_text('Up to date',exact=False).wait_for()
  assert 'mock-value' not in p.evaluate('JSON.stringify(localStorage)+JSON.stringify(sessionStorage)+document.body.innerText')
  p.evaluate("mode='error'");click('update-check');p.get_by_text('No network').wait_for()
  click('close')
  p.evaluate("mode='permission';window.dispatchEvent(new Event('online'))")
  p.get_by_text('Update · v0.6.0').wait_for();click('updates')
  p.get_by_text('Open install settings').wait_for()
  assert p.evaluate('installs')==0
  p.evaluate("mode='ready'");click('update-check')
  p.get_by_text('Installation requested',exact=False).wait_for()
  assert p.evaluate('installs')==1
  p.locator('#releaseStatus summary').click()
  click('update-clear');p.get_by_text('Connect GitHub for automatic updates').wait_for()
  assert not errors,errors
  p.close()
  print('PASS automatic checks, reconnect, permission handling, installation and forgetting token',width)
 b.close()
