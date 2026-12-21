"""Bundle release metadata only after both platform builds complete."""
from pathlib import Path
import json, hashlib, zipfile, subprocess
root = Path(__file__).resolve().parent.parent
out = root/'release'
info = json.loads((root/'version.json').read_text(encoding='utf-8'))
page = (root/'src/windows/Rollo.html').read_bytes()
if page not in (out/'Rollo-Windows-x64.exe').read_bytes():
    raise SystemExit('Rebuild Windows first')
with zipfile.ZipFile(out/'Rollo-Android.apk') as z:
    if z.read('assets/Rollo.html') != page:
        raise SystemExit('Rebuild Android first')
if ('const BUILD='+json.dumps(info).replace('<',r'\u003c')+';').encode() not in page:
    raise SystemExit('Version metadata changed. Rebuild first.')
(out/'Rollo.html').write_bytes(page)
assets=['Rollo-Windows-x64.exe','Rollo-Android.apk','Rollo.html']
checks={name:hashlib.sha256((out/name).read_bytes()).hexdigest() for name in assets}
meta=dict(format='rollo-release-1',app='com.xerorollover.rollo',**info,sha256=checks)
(out/'update.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf-8')

subprocess.run(['java','scripts/SignRelease.java'],cwd=root,check=True)
