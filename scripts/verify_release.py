"""Verify the local release against the original Rollo certificate before publication."""
from pathlib import Path
import hashlib, base64, subprocess, json, tempfile

root=Path(__file__).resolve().parents[1]
out=root/'release'
certificate=(root/'src/windows/release.der').read_bytes()
pin='f9936c458ed862f9760a68a4758c21a81469b05b59e4bce44fd551621d48632d'
if hashlib.sha256(certificate).hexdigest()!=pin:
    raise SystemExit('Wrong signing certificate for the existing Rollo update channel')
env=json.loads((out/'stable.json').read_bytes())
payload=base64.b64decode(env['payload'],validate=True)
if payload!=(out/'update.json').read_bytes():
    raise SystemExit('Manifest differs from signed copy')
with tempfile.TemporaryDirectory() as temp:
    pub=Path(temp)/'key.pem'
    sig=Path(temp)/'signature'
    pub.write_bytes(subprocess.check_output(['openssl','x509','-inform','DER','-pubkey','-noout'],input=certificate))
    sig.write_bytes(base64.b64decode(env['signature'],validate=True))
    subprocess.run(['openssl','dgst','-sha256','-verify',str(pub),'-signature',str(sig)],input=payload,check=True)
release=json.loads(payload)
info=json.loads((root/'version.json').read_text())
if release['app']!='com.xerorollover.rollo' or release['channel']!='stable' or any(release[k]!=v for k,v in info.items()):
    raise SystemExit('Release metadata mismatch')
for name in ['Rollo-Android.apk','Rollo-Windows-x64.exe','Rollo.html']:
    data=(out/name).read_bytes()
    if not 0<len(data)<=64*1024*1024 or hashlib.sha256(data).hexdigest()!=release['sha256'][name]:
        raise SystemExit('Invalid package '+name)
    print('Verified',name)
