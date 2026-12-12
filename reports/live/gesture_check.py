"""Verify gesture intent, interruptions, settling and reduced-motion endpoints."""

import argparse

from playwright.sync_api import expect, sync_playwright


def exercise(page, url):
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    page.wait_for_selector(".issue-open")
    cdp = page.context.new_cdp_session(page)

    def drag(dx, dy=0, cancel=False):
        page.locator(".vinyl").evaluate(
            "e=>e.scrollIntoView({block:'center',behavior:'instant'})"
        )
        box = page.locator(".vinyl").bounding_box()
        start = box["x"] + box["width"] * (0.8 if dx < 0 else 0.2)
        y = box["y"] + box["height"] * 0.62
        before = page.evaluate("scrollY")
        for i in range(11):
            cdp.send(
                "Input.dispatchTouchEvent",
                dict(
                    type="touchStart" if not i else "touchMove",
                    touchPoints=[
                        dict(x=start + box["width"] * dx * i / 10, y=y + dy * i / 10)
                    ],
                ),
            )
        cdp.send(
            "Input.dispatchTouchEvent",
            dict(type="touchCancel" if cancel else "touchEnd", touchPoints=[]),
        )
        page.wait_for_timeout(250)
        return page.evaluate("scrollY") - before

    count = page.locator(".page-number")
    assert drag(0, -110) > 30
    expect(count).to_have_text("01 / 04")
    drag(-0.13)
    expect(count).to_have_text("01 / 04")
    drag(-0.53, cancel=True)
    expect(count).to_have_text("01 / 04")
    drag(-0.6)
    expect(count).to_have_text("02 / 04")
    drag(0.56)
    expect(count).to_have_text("01 / 04")
    expect(page.locator(".folding-sheet")).to_be_hidden()
    print(
        "Vertical pan, short pull, cancellation, forward and reverse swipes OK",
        flush=True,
    )
    page.click("[data-view=overview]")
    for month in ("05", "12", "06", "10"):
        page.click(f'.month-leaf[data-month="2026-{month}"]')
        page.wait_for_timeout(65)
    page.wait_for_function(
        "!document.querySelector('.sail').classList.contains('sailing')"
    )
    assert (
        abs(
            page.locator(".sail").evaluate(
                "el=>parseFloat(el.style.getPropertyValue('--dock'))"
            )
            - (21 + 58 * 5.5 / 8)
        )
        < 0.02
    )
    expect(page.locator(".river button").nth(5)).to_have_attribute(
        "aria-pressed", "true"
    )
    expect(page.locator(".timeline li")).to_have_count(6)
    page.click("#jumpStats")
    page.wait_for_timeout(950)
    graph = page.locator("#spectrum")
    y = graph.bounding_box()["y"]
    for idx in (1, 6, 3):
        page.locator(".river button").nth(idx).tap()
        page.wait_for_timeout(200)
        assert abs(graph.bounding_box()["y"] - y) < 2
    print("Spectrum stays in view across timeline changes OK", flush=True)
    page.click("[data-view=data]")
    for i in (2, 3, 1):
        page.locator(".catalog-tabs button").nth(i).click()
    page.wait_for_timeout(1050)
    expect(page.locator(".card-stack [aria-pressed=true] strong")).to_have_text(
        "国际合作"
    )
    expect(page.locator("#catalog h3")).to_contain_text("16 篇")
    print("Rapid month and card changes settle on the final selection OK", flush=True)
    page.click("[data-view=lab]")
    page.click("#traceRanks")
    page.wait_for_selector(".dual-ranks")
    page.wait_for_timeout(1000)
    expect(page.locator(".dual-ranks")).to_be_in_viewport(ratio=0.999)
    page.locator(".trace-pair").tap()
    expect(page.locator(".route-controls span")).to_have_text("4 → 8")
    page.locator(".trace-pair").tap()
    expect(page.locator(".route-controls span")).to_have_text("5 → 1")
    expect(page.locator(".route-light")).to_have_count(0)
    page.check("#motionToggle")
    page.click("[data-view=overview]")
    page.click('[data-month="2026-06"]')
    expect(page.locator(".wake")).to_have_count(0)
    assert page.locator(".sail").evaluate("e=>!e.classList.contains('sailing')")
    page.click("[data-view=search]")
    drag(-0.53)
    expect(count).to_have_text("02 / 04")
    expect(page.locator(".folding-sheet")).to_be_hidden()
    assert not errors, errors
    print("Touch rank trace and reduced-motion endpoints OK", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=args.chromium, args=["--disable-webgl"]
        )
        exercise(
            browser.new_page(
                viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
            ),
            args.url,
        )
        browser.close()
