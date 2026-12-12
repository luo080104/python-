"""Exercise a held glass key and live WebGL loss using a local Chromium build."""

import argparse

from playwright.sync_api import expect, sync_playwright


def check(page, url):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.wait_for_selector(".has-finish")
    page.wait_for_selector("#pressDial:enabled")
    button = page.locator(".tabs [data-view=lab]")
    box = button.bounding_box()
    page.mouse.move(box["x"] + box["width"] * 0.8, box["y"] + box["height"] * 0.46)
    page.mouse.down()
    page.wait_for_timeout(820)
    read = """e => {
      const style = getComputedStyle(e);
      return ['--light','--travel'].map(name => parseFloat(style.getPropertyValue(name)));
    }"""
    light, travel = button.evaluate(read)
    assert light > 0.95 and travel > 2.3
    page.mouse.up()
    expect(button).to_have_attribute("aria-current", "page")
    page.wait_for_timeout(820)
    assert button.evaluate(read) == [0, 0]
    page.locator(".tabs [data-view=search]").press("Enter")
    page.wait_for_selector(".has-finish")
    page.evaluate("""() => {
        const canvas = document.querySelector('.dial-finish');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        window.lose = gl.getExtension('WEBGL_lose_context');
        window.lose.loseContext();
    }""")
    page.wait_for_selector(".dial-model:not(.has-finish)")
    expect(page.locator(".dial-finish")).to_be_hidden()
    page.fill("#q", "zqxxxyzzzuuuabc")
    page.click("#pressDial")
    expect(page.locator(".dial-count")).to_have_text("返回 0 / 60 篇")
    page.click("#skipDial")
    expect(page.locator(".lid-hand")).to_be_visible()
    page.evaluate("window.lose.restoreContext()")
    page.wait_for_selector(".has-finish", state="attached", timeout=6000)
    expect(page.locator(".lid-hand")).to_be_hidden()
    expect(page.locator(".dial-count")).to_have_text("返回 0 / 60 篇")
    assert not errors, errors
    print("Glass key hold, release, WebGL loss, empty result and restoration OK")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--url", default="http://127.0.0.1:8000")
    cli.add_argument("--chromium")
    args = cli.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=args.chromium, args=["--enable-unsafe-swiftshader"]
        )
        check(browser.new_page(viewport={"width": 1440, "height": 900}), args.url)
        browser.close()
