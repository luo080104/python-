"""Interaction checks of the motion controls against a running, unmodified classroom DB."""

import argparse

from playwright.sync_api import expect, sync_playwright


def check(page, root, width):
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))

    def tap(selector):
        locator = page.locator(selector).first
        if width < 900:
            locator.tap()
        else:
            locator.click()

    def tab(view):
        tap(f".tabs [data-view={view}]")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            width,
            view,
        )

    page.goto(root.rstrip("/") + "/?slow=1")
    expect(page.locator(".load-count")).to_be_visible()
    expect(page.locator("#pressDial")).to_be_enabled(timeout=10000)
    expect(page.locator(".load-count")).to_have_count(0)
    page.fill("#q", "Confucius Institute in Bari")
    tap("#pressDial")
    expect(page.locator("#list .res")).to_have_count(8)
    expect(page.locator(".dial-count")).to_have_text("返回 8 / 60 篇")
    tap("#skipDial")
    tap("#list .res")
    host = "#drawer" if width < 900 else "#readerPane"
    tap(host + " .save-quote")
    if width < 900:
        tap("#drawer .close")
    tap("#shelfTie")
    expect(page.locator("#savedEntries")).to_have_attribute("inert", "")
    page.wait_for_timeout(380)
    tap("#shelfTie")
    expect(page.locator("#shelfTie")).to_have_attribute("aria-expanded", "true")
    page.wait_for_timeout(800)
    assert not page.locator("#savedEntries").evaluate("e=>e.inert")
    tap("#savedEntries button")
    expect(page.locator(host + " .proof")).to_have_attribute(
        "data-pid", "c640a60310-v1-p4"
    )
    if width < 900:
        tap("#drawer .close")
    tab("overview")
    for m in ("06", "09", "07"):
        tap(f'.month-leaf[data-month="2026-{m}"]')
    expect(page.locator(".ovhead")).to_contain_text("2026-07")
    assert all(
        d.startswith("2026-07")
        for d in page.locator(".timeline .dt").all_text_contents()
    )
    tap("#ovTopics .hbar:nth-of-type(3)")
    page.wait_for_timeout(550)
    assert (
        sum(int(x or 0) for x in page.locator(".chart .val").all_text_contents()) == 16
    )
    tab("lab")
    expect(page.locator(".rank tbody tr")).to_have_count(8)
    knob = page.locator(".knob")
    knob.focus()
    for key in ["End", "Home", "Shift+ArrowUp", "End"]:
        knob.press(key)
    expect(knob).to_have_attribute("aria-valuenow", "100")
    expect(page.locator(".summary")).to_contain_text("1.00")
    assert page.locator(".rank .tt").last.bounding_box()["width"] >= 100
    tab("data")
    tap(".flow-lights")
    expect(page.locator(".light-plate")).to_be_visible()
    seek = page.locator(".flow-scrub input")
    seek.fill("7.02")
    expect(page.locator(".flow-pause")).to_have_text("继续")
    page.wait_for_timeout(120)
    expect(seek).to_have_value("7.02")
    tap(".flow-pause")
    expect(page.locator(".flow-pause")).to_have_text("暂停")
    tap(".flow-speed")
    tap(".flow-preview-toggle")
    expect(page.locator(".light-plate")).to_be_hidden()
    expect(page.locator(".gel-preview")).to_be_visible()
    assert page.locator(".gel-preview").evaluate("e=>e.playbackRate < 1")
    expect(seek).to_be_enabled()
    seek.fill("4")
    page.wait_for_function(
        """() => {
          const v = document.querySelector('.gel-preview');
          return v.paused && !v.seeking && Math.abs(v.currentTime - 6.24) < .03;
        }"""
    )
    tap(".flow-pause")
    tab("search")
    assert page.locator(".gel-preview").evaluate("e=>e.paused && e.hidden")
    expect(seek).to_be_hidden()
    page.check("#motionToggle")
    tab("atlas")
    tap(".node.topic[aria-label^=国际合作] .dot")
    expect(page.locator(".fan-pager")).to_be_visible()
    assert page.locator(".chip-a").evaluate_all(
        "es=>es.every(e=>!e.inert && !e.getAnimations().length)"
    )
    assert not errors, errors
    print(
        width,
        "slow boot, skip, knot reversal, saved passage, month, weight, media, reduced motion OK",
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=args.chromium, args=["--disable-webgl"]
        )
        for w, h in [(1440, 900), (390, 844), (320, 680), (768, 1024)]:
            page = browser.new_page(
                viewport={"width": w, "height": h}, has_touch=w < 900, is_mobile=w < 900
            )
            page.set_default_timeout(6000)
            check(page, args.url, w)
            page.close()
        browser.close()
