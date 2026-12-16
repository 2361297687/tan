"""Check the web entry's request boundaries and the offline spawn preview."""
import base64
from pathlib import Path
from shutil import which
import sys
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src"


def check_loading(page):
    requests = set()

    def serve(route):
        path = urlsplit(route.request.url).path.lstrip("/")
        requests.add(path)
        route.fulfill(path=SOURCE / path)

    page.route("http://localhost/**", serve)
    page.context.set_offline(True)
    page.goto("http://localhost/game.html")
    home = {"game.html", "style.css", "campaign.css", "touch.css", "lobby.js",
            "assets/front.jpg", "assets/hero.webp"}
    assert requests == home, requests
    page.click("#start")
    page.wait_for_function("Array.from($('story').querySelectorAll('img')).every(img => img.naturalWidth)")
    story = {"assets/redpeak.webp", *(f"assets/guard{i}.webp" for i in (3, 4, 5))}
    assert requests == home | story, requests
    page.click("#chapter2")
    page.wait_for_function("$('chapterImage').complete && $('chapterImage').naturalWidth")
    story.add("assets/glacier.webp")
    assert requests == home | story, requests
    assert page.evaluate("typeof iceStarts === 'undefined' && typeof THREE === 'undefined'")
    page.click("#chapter3")
    page.wait_for_function("$('chapterImage').complete && $('chapterImage').naturalWidth")
    story.add("assets/titan.webp")
    assert requests == home | story, requests
    assert page.is_visible("#titanIntel") and not page.is_visible(".roster")
    assert page.locator(".chapters [aria-pressed=true]").count() == 1
    assert page.evaluate("typeof titan === 'undefined' && typeof THREE === 'undefined'")
    page.click("#customTab")
    page.wait_for_function("Array.from(document.images).every(img => img.naturalWidth)")
    custom = {"assets/valley.webp", "assets/spawn.png", *(f"assets/model{i}.webp" for i in range(3))}
    assert requests == home | story | custom, requests
    assert page.evaluate("typeof THREE === 'undefined' && typeof renderer === 'undefined'")
    page.click("#enter")
    page.wait_for_function("typeof reliefMap !== 'undefined' && !!reliefMap", timeout=60000)
    assert {"assets/three.min.js", "assets/armor.jpg", "world.js", "scene.js"} <= requests
    assert page.evaluate("!campaign && !summit && !chapterFleet && reserve.length === deployment.count")
    assert {"glacier.js", "titan.js"}.isdisjoint(requests)


def check_preview(page, export):
    # Omit vehicles while comparing the preview with the static obstacles.
    preview = page.evaluate("""() => {
      const roster = units.splice(0);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1000;
      drawTerrainMap(canvas.getContext('2d'));
      const map = canvas.toDataURL('image/webp', .92).split(',')[1];
      const size = 2 * extent + 1;
      const bytes = new Uint8Array(Math.ceil(size / 8) * size);
      for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
          if (vehicleContact(player, x - extent, z - extent, 0))
            bytes[z * Math.ceil(size / 8) + (x >> 3)] |= 128 >> (x & 7);
        }
      }
      units.push(...roster);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return { map, mask: btoa(binary), size };
    }""")
    from PIL import Image
    size = preview["size"]
    path = SOURCE / "assets" / "spawn.png"
    mask = base64.b64decode(preview["mask"])
    if export:
        image = Image.frombytes("L", ((size + 7) // 8, size), mask)
        image.save(path, optimize=True)
        (path.parent / "valley.webp").write_bytes(base64.b64decode(preview["map"]))
    else:
        assert Image.open(path).tobytes() == mask, "Run tests/check_loading.py --export and rebuild"


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"])
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        check_loading(page)
        check_preview(page, "--export" in sys.argv)
        browser.close()
        assert not errors, errors
    print("Deferred web requests and spawn preview passed")
