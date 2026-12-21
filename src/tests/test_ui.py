from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile,json
page=(Path(__file__).resolve().parents[1]/'windows/Rollo.html').as_uri()
tmp=Path(tempfile.mkdtemp())
with sync_playwright() as s:
 b=s.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 for width,height in [(1280,850),(384,820),(320,775)]:
  p=b.new_page(viewport={'width':width,'height':height},timezone_id='America/New_York')
  p.set_default_timeout(2500)
  errors=[]
  p.on('pageerror',lambda e:errors.append(e))
  p.on('console',lambda m:print(m.text[:120]) if m.type=='error' else None)
  p.goto(page)
  def click(k):p.locator('[data-do="'+k+'"]').first.click()
  def snap(k):
   p.screenshot(path='/tmp/r'+str(width)+k+'.png',full_page=True)
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  snap('empty')
  click('import')
  p.fill('#paste','ELEC0009 Lab report – 19 January 2027, 16:00\nProject review – 22/01/2027 12:30')
  click('review')
  snap('review')
  assert p.locator('.pick').count()==2,p.locator('dialog').inner_text()
  click('commit')
  p.reload()
  assert p.locator('.task').count()==2
  click('add')
  p.fill('input[name=title]','Send <img src="a"> & read notes')
  p.fill('input[name=time]','19:55')
  click('save')
  assert p.locator('.task').count()==3
  snap('list')
  click('toggle')
  click('done')
  assert p.locator('.task').count()==1
  click('edit')
  p.fill('input[name=title]','Changed')
  click('save')
  click('transfer')
  for k in ['backup','ics']:
   with p.expect_download() as dl:click(k)
   dl.value.save_as(tmp/k)
  assert len(json.loads((tmp/'backup').read_text())['items'])==3
  assert (tmp/'ics').read_text().count('BEGIN:VEVENT')==2
  click('close')
  click('edit');click('delete');click('remove')
  p.locator('#file').set_input_files(tmp/'backup')
  p.wait_for_selector('.candidate')
  assert p.locator('.pick:checked').count()==1
  click('commit');click('done');assert p.locator('.task').count()==1
  click('active');click('search');p.fill('#query','lab report')
  assert p.locator('.task').count()==1
  p.locator('#file').set_input_files(tmp/'ics')
  p.wait_for_selector('.candidate')
  assert p.locator('.candidate').count()==2
  click('close')
  assert not errors,errors
  print(width,'PASS')
  p.context.close()
 b.close()
