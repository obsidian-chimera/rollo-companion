"""Offline renderer tests. No credential or GitHub requests leave the test."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
uri=(root/'release/Rollo.html').as_uri()
mock=r"""
window.checks=0;window.installs=0;window.mode='current';window.sentValue=false;
window.RolloAndroid={google(n){setTimeout(()=>rolloGoogleReply(n,"[]"),5)},update(n,body){
 const {op,url}=JSON.parse(body);
 let state=window.mode;
 if(op==='update-check'){
   checks++;
   if(url)window.sentValue=true;
 }
 if(op==='update-clear')state=window.mode='current';window.sentValue=false;
 if(op==='update-install'){installs++;state='installing'}
 const reply=state==='error'?{error:'No network'}:{state,version:state==='current'?'0.5.1':'0.6.0'};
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
  click('updates')
  p.get_by_text('Up to date · v0.5.1').wait_for()
  assert p.evaluate('checks')==1
  assert not p.evaluate('sentValue')
  p.screenshot(path='/tmp/update-'+str(width)+'.png')
  assert p.evaluate('document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth')
  assert not p.locator('#releaseStatus input').count()
  assert 'token' not in p.locator('#releaseStatus').inner_text().lower()
  click('update-check')
  p.get_by_text('Up to date · v0.5.1').wait_for()
  assert p.evaluate('checks')==2
  p.evaluate("mode='error'");click('update-check');p.get_by_text('No network').wait_for()
  click('close')
  p.evaluate("mode='permission';window.dispatchEvent(new Event('online'))")
  p.get_by_text('Update · v0.6.0').wait_for();click('updates')
  p.get_by_text('Open install settings').wait_for()
  assert p.evaluate('installs')==0
  p.evaluate("mode='ready'");click('update-check')
  p.get_by_text('Installation requested',exact=False).wait_for()
  assert p.evaluate('installs')==1
  assert not p.evaluate('sentValue')
  assert not errors,errors
  p.close()
  print('PASS anonymous startup, manual checks, reconnect, permissions and installation',width)
 b.close()
