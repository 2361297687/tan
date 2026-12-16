"""Run the offline build's collision and streaming checks with Python Playwright."""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright


def check_lobby(page, folder):
    assert page.is_visible("#home") and not page.is_visible("#hud")
    cold = "typeof THREE === 'undefined' && typeof renderer === 'undefined' && typeof player === 'undefined'"
    assert page.evaluate(cold)
    assert page.evaluate("document.querySelectorAll('img[src]').length === 2")
    page.click("#guideButton")
    assert page.is_visible("#guide")
    page.keyboard.press("Escape")
    page.click("#homeSound")
    assert page.evaluate("muted")
    page.click("#homeSound")
    page.click("#start")
    page.click("#customTab")
    page.click("#back")
    page.click("#start")
    page.click("#customTab")
    assert page.evaluate("deployment") == dict(count=8, variant=0, x=0, z=57)
    page.wait_for_function("Array.from(document.images).every(i => i.naturalWidth > 0)")
    assert page.evaluate(cold)
    # Use the preview conversion for an obstructed point, a corner and a free point.
    page.evaluate("""() => {
        const map = $('spawnMap'), rect = map.getBoundingClientRect();
        const house = { x: -25, z: 69 };
        map.dispatchEvent(new MouseEvent('click', {
            clientX: rect.left + rect.width * (house.x + 1000) / 2000,
            clientY: rect.top + rect.height * (house.z + 1000) / 2000
        }));
    }""")
    assert "已移至" in page.inner_text("#pinHint")
    adjusted = page.evaluate("[deployment.x, deployment.z]")
    page.click("#spawnMap", position={"x": 0, "y": 0})
    assert page.evaluate("deployment.x < -970 && deployment.z < -970")
    corner = page.evaluate("[deployment.x, deployment.z]")
    page.click("#plus")
    page.click("#plus")
    assert page.is_disabled("#plus")
    page.click("#spawnMap", position={"x": 76, "y": 55})
    selected = page.evaluate("[deployment.x, deployment.z]")
    assert selected[0] < -400 and selected[1] < -500
    page.click(".models button:nth-child(3)")
    # Story has its own fixed roster, map and vehicle and must leave these choices intact.
    page.click("#storyTab")
    assert not page.is_visible("#count")
    assert page.evaluate(cold)
    page.click("#launchStory")
    page.wait_for_function("mode === 'play' && !dirty", timeout=90000)
    assert page.evaluate("!reserve.length && !fences.size && !shoreStones.size && !bridgeAsset && !panelAsset")
    assert page.evaluate("typeof iceStarts === 'undefined'")
    checks = page.evaluate((folder / "chapter.js").read_text(encoding="utf-8"))
    page.click("#nextChapter")
    assert page.evaluate("!summit && !blocks.size && !tiles.size && typeof iceStarts === 'undefined'")
    assert page.inner_text(".chapter-text h2") == "冲锋陷阵"
    page.wait_for_function("$('chapterImage').naturalWidth > 0")
    page.click("#launchStory")
    page.wait_for_function("mode === 'play' && !dirty", timeout=90000)
    assert page.evaluate("typeof titan === 'undefined'")
    checks += page.evaluate((folder / "glacier.js").read_text(encoding="utf-8"))
    page.click("#nextChapter")
    assert page.inner_text(".chapter-text h2") == "首脑风暴"
    assert page.evaluate("!fortTargets.length && !snowfield && typeof titan === 'undefined'")
    page.wait_for_function("$('chapterImage').naturalWidth > 0")
    page.click("#launchStory")
    page.wait_for_function("mode === 'play' && !dirty", timeout=90000)
    checks += page.evaluate((folder / "titan.js").read_text(encoding="utf-8"))
    page.click("#leave")
    assert page.evaluate("!titan && $('titanStatus').hidden")
    assert page.evaluate("!fortTargets.length && !snowfield && $('fortStatus').hidden")
    assert page.evaluate("!campaign && !summit && !tiles.size && !blocks.size && !reliefMap && !wrecks.size")
    page.click("#start")
    page.click("#customTab")
    launch(page, "霜狼-03", 10, selected)
    for x, z in (adjusted, corner):
        assert page.evaluate("([x,z]) => !vehicleContact(player, x, z, 0)", [x, z])
    page.keyboard.press("p")
    page.click("#leave")
    page.click("#start")
    page.click("#customTab")
    page.locator("#count").press("Home")
    assert page.is_disabled("#minus")
    page.click("#defaultPin")
    page.click(".models button:nth-child(2)")
    launch(page, "磐石-02", 1, [0, 57])
    page.keyboard.press("p")
    page.click("#leave")
    page.click("#start")
    page.click("#customTab")
    page.locator("#count").press("End")
    page.click("#minus")
    page.click("#minus")
    page.click(".models button:nth-child(1)")
    launch(page, "先锋-01", 8, [0, 57])
    return checks


def launch(page, name, count, coords):
    page.click("#enter")
    assert page.is_visible("#loading") and not page.is_visible("#hud")
    page.wait_for_function("mode === 'play' && !dirty", timeout=90000)
    assert page.is_visible("#hud") and page.evaluate("$('progress').value === 100")
    assert page.inner_text("#vehicleName") == name
    assert int(page.inner_text("#remaining")) == count
    assert page.evaluate("[player.x, player.z]") == coords
    assert page.evaluate("player.variant === deployment.variant && units[0] === player")
    assert page.evaluate("units.length") == 1 + count
    assert page.evaluate("units.every(u => !vehicleContact(u, u.x, u.z))")
    assert page.evaluate("fleet.every(u => u === player || !u.body.visible)")
    assert page.evaluate("reserve.every(u => foes.includes(u) || (!u.body.visible && u.marker.hidden))")


def main():
    folder = Path(__file__).resolve().parent
    game = folder.parent / "index.html"
    errors = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
        )
        page = browser.new_page(viewport={"width": 900, "height": 540})
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        page.route("http://localhost/index.html", lambda route: route.fulfill(path=game))
        page.context.set_offline(True)
        page.goto("http://localhost/index.html")
        result = check_lobby(page, folder)
        for script in ("world.js", "destruction.js", "impacts.js", "visuals.js", "water.js", "detail.js", "driving.js"):
            result += page.evaluate((folder / script).read_text(encoding="utf-8"))
        browser.close()
    if errors:
        raise RuntimeError(errors)
    print(f"Lobby workflow and {result} gameplay checks passed")


if __name__ == "__main__":
    main()
