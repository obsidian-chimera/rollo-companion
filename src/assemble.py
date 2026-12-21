from pathlib import Path
import base64
root=Path(__file__).resolve().parent
w=root/'web'
dst=root/'windows'/'Rollo.html'
image='data:image/webp;base64,'+base64.b64encode((w/'dusk.webp').read_bytes()).decode()
dst.write_text((w/'page.html').read_text().replace('/*STYLES*/',(w/'ui.css').read_text().replace('DUSK',image)).replace('/*DATA*/',(w/'data.js').read_text()).replace('/*APP*/',(w/'main.js').read_text()),encoding='utf-8')
