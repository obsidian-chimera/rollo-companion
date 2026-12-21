"""Two independent devices against simulated HTTP endpoints. Never sends email."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
url=(root/'src/windows/Rollo.html').as_uri()
config=json.loads((root/'src/supabase.json').read_text())
state={'data':None,'offline':False,'sessions':0,'race':False}
errors=[]
def serve(route):
 req=route.request
 assert req.url.startswith(config['url']+'/')
 def reply(value,status=200):
  route.fulfill(status=status,json=value,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST,GET,PATCH,OPTIONS'})
 if req.method=='OPTIONS':return reply({})
 if state['offline']:return route.abort()
 assert req.headers.get('apikey')==config['key']
 if '/auth/v1/signup' in req.url:
  assert req.post_data_json['code_challenge_method']=='s256'
  return reply({})
 if '/auth/v1/token' in req.url:
  state['sessions']+=1
  return reply(dict(access_token='test-access',refresh_token='test-refresh',expires_in=3600,user={'id':'user1','email':'demo@example.com'}))
 assert req.headers['authorization']=='Bearer test-access'
 if '/logout' in req.url:return reply({})
 assert '/rest/v1/rollo_deadlines' in req.url
 if req.method=='GET':return reply([state['data']] if state['data'] else [])
 if req.method=='POST':
  if state['data']:return reply({},409)
  revision=1
 else:
  assert req.method=='PATCH'
  if state['race']:
   state['data']['revision']+=1
   state['race']=False
  if not req.url.endswith('revision=eq.'+str(state['data']['revision'])):return reply([])
  revision=state['data']['revision']+1
 assert set(req.post_data_json)=={'items'}
 state['data']={'revision':revision,'items':req.post_data_json['items']}
 reply([state['data']])
def click(p,k):
 p.locator('[data-do="'+k+'"]:visible').first.click()
def signed(p):
 p.wait_for_selector('[data-do=cloud-run]')
 assert 'Synced' in p.locator('#cloudBadge').inner_text()
def auth(p):
 click(p,'cloud-open')
 for k in ['cloud-create','cloud-login']:
  p.fill('#cloudEmail','demo@example.com')
  p.fill('#cloudPassword','only-for-offline-mocks')
  click(p,k)
  if k=='cloud-create':p.get_by_text('Check your email',exact=False).wait_for()
 p.wait_for_selector('[data-do=cloud-enable]')
 assert not p.evaluate('localStorage.getItem("rollo-cloud-v1")')
 click(p,'cloud-enable');signed(p);click(p,'close')
def edit(p,name):
 click(p,'edit');p.fill('[name=title]',name);click(p,'save')
def sync(p):
 click(p,'cloud-open');click(p,'cloud-run');signed(p);click(p,'close')
with sync_playwright() as s:
 b=s.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'))
 def device(w):
  p=b.new_page(viewport={'width':w,'height':830})
  p.route('https://**/*',serve)
  p.on('pageerror',lambda e: errors.append(str(e)))
  p.add_init_script("""window.RolloAndroid={readSession:()=>sessionStorage.test||'',storeSession:x=>{sessionStorage.test=x;return true}};""")
  p.set_default_timeout(5000)
  p.goto(url)
  return p
 a=device(1280)
 click(a,'add');a.fill('[name=title]','Lab quiz');click(a,'save')
 assert state['data']==None
 auth(a)
 assert len(state['data']['items'])==1
 c=device(384);auth(c)
 assert c.locator('#list').get_by_text('Lab quiz',exact=True).count()==1
 click(c,'toggle');c.wait_for_selector('#cloudBadge.connected')
 assert state['data']['items'][0]['done']
 sync(a);click(a,'done');assert a.locator('#list .task').count()==1
 click(c,'done')
 edit(a,'Revision A');sync(a)
 edit(c,'Revision B');click(c,'cloud-open');click(c,'cloud-run')
 c.wait_for_selector('[data-do=cloud-resolve]')
 c.screenshot(path='/tmp/rollo-review.png')
 c.check('input[value=device]');click(c,'cloud-resolve');signed(c);click(c,'close')
 sync(a);assert a.locator('#list').get_by_text('Revision B',exact=True).count()==1
 state['offline']=True
 edit(a,'Offline edit');click(a,'cloud-open');click(a,'cloud-run')
 a.get_by_text('Cannot reach Rollo Cloud',exact=False).wait_for()
 assert state['data']['items'][0]['title']=='Revision B'
 state['offline']=False;state['race']=True;click(a,'cloud-run');signed(a);click(a,'close')
 assert state['data']['items'][0]['title']=='Offline edit'
 a.reload();a.wait_for_selector('#cloudBadge.connected')
 assert state['sessions']==3
 assert 'test-refresh' not in a.evaluate('JSON.stringify(localStorage)')
 assert 'only-for-offline' not in a.evaluate('JSON.stringify(localStorage)')
 click(a,'done');click(a,'edit');click(a,'delete');click(a,'remove')
 sync(a);sync(c);assert c.locator('#list .task').count()==0
 click(c,'cloud-open');click(c,'cloud-out')
 c.wait_for_selector('#cloudPassword')
 assert not c.evaluate('sessionStorage.test')
 assert not errors,errors
 b.close()
 print('PASS two devices, initial opt-in, refresh, conflict UI, offline retry, concurrent write, deletion, sign-out.')
