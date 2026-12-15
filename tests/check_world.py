"""Run the offline build's collision and streaming checks with Python Playwright."""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright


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
        page.wait_for_function("mode === 'play' && !dirty", timeout=90000)
        result = 0
        for script in ("world.js", "destruction.js", "impacts.js", "visuals.js", "water.js", "detail.js"):
            result += page.evaluate((folder / script).read_text(encoding="utf-8"))
        browser.close()
    if errors:
        raise RuntimeError(errors)
    print(f"{result} checks passed")


if __name__ == "__main__":
    main()
