from pathlib import Path
import base64, json, re

root = Path(__file__).resolve().parent
web = root/'web'
out = root/'windows'/'Rollo.html'
info = json.loads((root.parent/'version.json').read_text(encoding='utf-8'))
version = info['version']
assert re.fullmatch(r'(0|[1-9]\d{0,5})(?:\.(0|[1-9]\d{0,5})){2}',version)
assert isinstance(info['androidCode'],int) and 0 < info['androidCode'] <= 2100000000
assert info['channel']=='stable'
build = root.parent/'build'
build.mkdir(exist_ok=True)
(root.parent/'release').mkdir(exist_ok=True)
manifest = (root/'android'/'AndroidManifest.xml').read_text(encoding='utf-8')
(build/'AndroidManifest.xml').write_text(manifest.replace('{{VERSION}}',version).replace('{{CODE}}',str(info['androidCode'])),encoding='utf-8')
image = 'data:image/webp;base64,'+base64.b64encode((web/'dusk.webp').read_bytes()).decode()
def read(name):
    return (web/name).read_text(encoding='utf-8')
scripts = 'const BUILD='+json.dumps(info).replace('<',r'\u003c')+';\n'
scripts += '\n'.join(read(name+'.js') for name in ['data','timeline','updates'])
page = read('page.html').replace('{{VERSION}}',version).replace('/*STYLES*/',read('ui.css').replace('DUSK',image))
out.write_text(page.replace('/*DATA*/',scripts).replace('/*APP*/',read('main.js')),encoding='utf-8')
