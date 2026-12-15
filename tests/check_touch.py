"""Offline phone layout and multi-contact input tests for the single-file game."""
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright


def check_phone(page):
    ev = page.evaluate
    cdp = page.context.new_cdp_session(page)

    def touch(kind, *points):
        cdp.send("Input.dispatchTouchEvent", {
            "type": "touch" + kind,
            "touchPoints": [dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points)],
        })

    def center(selector):
        rect = page.locator(selector).bounding_box()
        return rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2

    assert ev("touchDevice && typeof THREE === 'undefined'")
    page.tap("#guideButton")
    assert page.is_visible("#guide .touch-only") and not page.is_visible("#guide .desktop-only")
    page.tap("#closeGuide")
    page.tap("#start")
    page.tap("#customTab")
    page.tap("#minus")
    page.tap(".models button:nth-child(2)")
    assert ev("typeof renderer === 'undefined' && typeof player === 'undefined'")
    page.tap("#enter")
    page.wait_for_function("mode === 'play' && !dirty", timeout=90000)
    assert ev("renderer.getPixelRatio() <= 1.6 && player.variant === 1 && foes.length === 7")
    assert ev("!summit && !chapterFleet && reserve.length === 7 && !fleet[0]")
    assert not page.is_visible("nav")
    page.tap("#world", position={"x": 460, "y": 191})
    assert ev("!active && !trigger && !rounds.length && !document.pointerLockElement")
    page.tap("#scope")
    assert ev("scoped && !trigger && !player.body.visible")
    page.tap("#scope")
    assert ev("!scoped && player.body.visible")
    page.tap("#radar")
    assert page.is_visible("#atlas")
    page.tap("#mapView")
    assert not page.is_visible("#atlas")

    x, y = center("#stick")
    # Hold the left stick through both auto-follow timers, then aim with
    # a second pointer. A stationary right thumb must keep its world bearing.
    def hold_turn():
        assert ev("""() => {
          const heading = yaw, start = player.angle;
          for (let i=0; i<28; i++) { clock += .05; steer(.05); }
          return player.angle < start - .6 && Math.abs(wrap(yaw - heading)) < .0001
            && Math.abs(wrap(player.bearing - heading)) < .025;
        }""")

    touch("Start", (x - 34, y))
    hold_turn()
    touch("Start", (x - 34, y), (475, 148))
    touch("Move", (x - 40, y), (530, 148))
    page.wait_for_function("yaw > .1")
    hold_turn()
    touch("Move", (x - 23, y), (475, 148))
    page.wait_for_function("Math.abs(yaw) < .01")
    touch("Cancel")
    ev("reset(); steer(0)")
    # Three real touch contacts delivered together, including a drag past the stick boundary.
    fire = center("#fire")
    touch("Start", (x, y), (475, 148), fire)
    assert ev("trigger && active && player.wait > 0")
    touch("Move", (x + 38, y - 76), (514, 180), fire)
    page.wait_for_function("pad.turn > 0 && pad.drive > 0.7 && player.speed > 0 && yaw > 0 && pitch > .15")
    assert ev("player.z < deployment.z && player.angle > 0")
    touch("Cancel")
    assert ev("!pad.drive && !pad.turn && !trigger && !$('knob').style.transform")

    touch("Start", (x - 18, y + 16))
    assert ev("-.9 < pad.drive && pad.drive < 0 && pad.turn < 0")
    touch("End")
    assert ev("!pad.turn && !pad.drive")
    # Tap directly like the other touch contacts. Waiting for layout stability
    # across multiple software-rendered frames can exceed the tap timeout.
    page.touchscreen.tap(*center("#pause"))
    assert ev("mode === 'paused'")
    page.tap("#restart")
    assert ev("!active && !document.pointerLockElement")
    ev("applyHit(player, 'left'); armorHud()")
    assert page.is_visible("#fix")
    touch("Start", center("#fix"))
    page.wait_for_function("repairTime > 0")
    touch("End")
    assert ev("!pad.repair && !repairTime")
    touch("Start", (x, y - 25), fire)
    assert ev("pad.drive && trigger")
    ev("window.dispatchEvent(new Event('blur'))")
    assert ev("mode === 'paused' && !pad.drive && !trigger")
    touch("Cancel")
    page.tap("#resume")
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_function("innerHeight > innerWidth")
    assert ev("""['stick','scope','fire','pause','fix','radar'].every(id => {
      const el = $(id), b = el.getBoundingClientRect();
      return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth &&
        el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    })""")
    # Tap directly like the other touch contacts. Waiting for layout stability
    # across multiple software-rendered frames can exceed the tap timeout.
    page.touchscreen.tap(*center("#pause"))
    assert ev("mode === 'paused'")
    page.tap("#leave")
    assert page.is_visible("#home")


def main():
    game = Path(__file__).resolve().parents[1] / "index.html"
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 812, "height": 375},
                                is_mobile=True, has_touch=True, device_scale_factor=2)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        page.route("http://localhost/index.html", lambda route: route.fulfill(path=game))
        page.context.set_offline(True)
        page.goto("http://localhost/index.html")
        check_phone(page)
        browser.close()
    if errors:
        raise RuntimeError(errors)
    print("Phone UI, multi-touch driving, aim, fire, repair and cancellation passed")


if __name__ == "__main__":
    main()
