"""Offline Android callback and native loopback tests. No production accounts."""
import os,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
url=(root/'src/windows/Rollo.html').as_uri()
mock=r"""
let accounts=[];window.deny=false;
window.RolloAndroid={google(n,request){
 const {op,id,url}=JSON.parse(request);
 let result;
 if(op==='list')result=accounts;
 if(op==='add'){
   const num=accounts.length+1;
   if(num>2)result={error:'Sign-in cancelled.'};
   else{result={id:String(num),email:'student'+num+'@example.com'};accounts.push(result)}
 }
 if(op==='remove'){accounts=accounts.filter(a=>a.id!==id);result=true}
 if(op==='page'){
   const u=new URL(url);
   if(u.pathname.endsWith('calendarList'))result={items:[{id:'primary',summary:'Primary',primary:true},{id:'hidden',summary:'Hidden'}]};
   else if(u.pathname.endsWith('/primary/events'))result={items:[{summary:'Lab '+id,start:{dateTime:'2027-07-01T15:00:00Z'}},{summary:'Removed',status:'cancelled',start:{date:'2027-01-01'}}]};
   else if(u.pathname.endsWith('/lists'))result={items:[{id:'abc',title:'Study'}]};
   else if(u.pathname.endsWith('/abc/tasks')){
    if(window.deny&&id==='2')result={error:'Google HTTP 403'};
    else if(!u.searchParams.has('pageToken'))result={nextPageToken:'next',items:[{title:'Report '+id,deadline:{date:{year:2027,month:7,day:1}}}]};
    else result={items:[{title:'Unscheduled '+id},{title:'Finished',status:'completed'}]};
   }else throw Error('Unexpected Google call');
 }
 setTimeout(()=>rolloGoogleReply(n,JSON.stringify(result)),5)
}};
"""
with sync_playwright() as s:
 b=s.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'))
 for w in (378,1250):
  p=b.new_page(viewport={'width':w,'height':830})
  p.set_default_timeout(4000)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.add_init_script(mock)
  p.goto(url)
  def click(op):p.locator('[data-do="'+op+'"]:visible').first.click()
  def wait():p.wait_for_selector('.syncstatus',state='hidden')
  click('agenda');wait()
  click('g-add');wait()
  click('g-add');wait()
  assert p.locator('.grow').count()==6,p.locator('#agenda').inner_text()
  assert p.get_by_text('16:00').count()==2
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.screenshot(path='/tmp/agenda'+str(w)+'.png',full_page=True)
  p.select_option('#accountChoice','1')
  assert p.locator('.grow').count()==3
  p.select_option('#accountChoice','')
  p.evaluate('window.deny=true')
  click('g-sync');wait()
  assert p.get_by_text('Showing previous results.',exact=False).count()==1,p.locator('#agenda').inner_text()
  assert p.locator('.grow').count()==6
  click('g-add');p.get_by_text('Sign-in cancelled.').wait_for()
  click('g-remove');click('g-confirm')
  p.get_by_text('Account removed from this device.').wait_for()
  assert p.locator('.grow').count()==3
  assert 'student1' not in p.locator('#agenda').inner_text()
  assert 'student' not in p.evaluate('JSON.stringify(localStorage)')
  assert not errors,errors
  p.close()
  print('Account tests passed',w)
 with subprocess.Popen([str(root/'build/test-ui'),'-test.run=^TestDesktopUI$'],env={**os.environ,'ROLLO_FIXTURE':'yes'},stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as proc:
  try:
   line=proc.stdout.readline().strip();assert line.startswith('TESTBRIDGE=')
   p=b.new_page()
   p.set_default_timeout(4000)
   p.goto(url+'#'+line.split('=')[1])
   p.locator('nav [data-do=agenda]').click()
   p.locator('[data-do=g-refresh]').click()
   p.get_by_text('Lab meeting').wait_for()
   print('Desktop loopback and cross-origin checks passed')
  finally:proc.stdin.close()
 b.close()
