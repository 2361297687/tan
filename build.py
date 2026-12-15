"""Build the self-contained offline game using only the Python standard library."""
from base64 import b64encode
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent
src = ROOT / "src"
assets = src / "assets"

def read(filename):
    return (src / filename).read_text(encoding="utf-8")

html = read("game.html")
for sheet in ("style.css", "touch.css", "campaign.css"):
    html = html.replace(f'<link rel="stylesheet" href="{sheet}">',
                        '<style>\n' + read(sheet) + '</style>')
images = {}
for path in sorted(assets.iterdir()):
    if path.suffix in ('.jpg', '.png', '.webp') and not path.name.startswith(('fir', 'meadow.')):
        mime = 'jpeg' if path.suffix == '.jpg' else path.suffix[1:]
        url = f'data:image/{mime};base64,' + b64encode(path.read_bytes()).decode()
        source = f'src="assets/{path.name}"'
        if source in html:
            html = html.replace(source, f'src="{url}"')
        else:
            images[path.name] = url

for name in ("assets/three.min.js", "scene.js", "campaign.js", "impacts.js", "world.js", "collision.js", "destruction.js", "lighting.js", "game.js", "touch.js", "lobby.js"):
    code = read(name)
    if name == "assets/three.min.js":
        code = '/*\n' + read("assets/three.LICENSE.txt") + '\n*/\n' + code
    if name == "scene.js":
        code = "window.embeddedImages=" + json.dumps(images) + ";\n" + code
    html = html.replace(f'<script src="{name}"></script>', '<script>\n' + code + '\n</script>')

(ROOT / "index.html").write_text(html, encoding="utf-8")
