"""Non-destructive Chromium journey on a running frozen SCUT service."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BARI = "c640a60310"
URL = "https://www.scut.edu.cn/en/2026/0709/c640a60310/page.htm"
TOPIC = '.node.topic[aria-label^="国际合作"]'


def exercise(page, width, base, out):
    mobile = width <= 900
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def activate(selector):
        element = page.locator(selector).first
        if mobile:
            element.tap()
        else:
            element.click()

    def screenshot(name):
        if out:
            page.screenshot(path=out / f"{width}-{name}.png")

    page.goto(base)
    page.fill("#q", "Confucius Institute in Bari")
    expect(page.locator("#bootline")).to_contain_text("60")
    activate("#pressDial")
    expect(page.locator("#list .res")).to_have_count(8)
    expect(page.locator(".dial-number")).to_have_text("8")
    expect(page.locator("#skipDial")).to_be_hidden()
    page.wait_for_timeout(650)
    screenshot("search")
    activate("#list .res")
    host = "#drawer " if mobile else "#readerPane "
    proof = page.locator(host + ".proof")
    expect(proof).to_have_attribute("data-pid", BARI + "-v1-p4")
    quote = page.inner_text(host + ".proof-quote")
    assert page.get_attribute(host + ".go", "href") == URL
    page.wait_for_timeout(550)
    proof.scroll_into_view_if_needed()
    y = proof.bounding_box()["y"]
    activate(host + ".proof")
    expect(proof).to_have_attribute("aria-expanded", "true")
    page.wait_for_timeout(350)
    drift = abs(proof.bounding_box()["y"] - y)
    assert drift <= 2, (width, drift)
    activate(host + ".save-quote")
    page.reload()
    activate("#savedEntries button")
    expect(page.locator("#drawer .proof-quote")).to_have_text(quote)
    expect(page.locator("#drawer .proof")).to_have_attribute(
        "data-pid", BARI + "-v1-p4"
    )
    activate("#drawer .close")
    activate(".tabs [data-view=data]")
    activate(".raw-details summary")
    expect(page.locator(".raw-select option")).to_have_count(60)
    page.select_option(".raw-select", BARI)
    expect(page.locator(".raw-paras li")).to_have_count(4)
    expect(page.locator(".raw-pre")).to_contain_text("On June 17")
    page.wait_for_timeout(750)
    screenshot("clean")
    activate(".raw-pid")
    expect(page.locator("#drawer .proof")).to_have_attribute(
        "data-pid", BARI + "-v1-p1"
    )
    activate("#drawer .close")
    activate(".tabs [data-view=atlas]")
    page.wait_for_selector(TOPIC)
    page.wait_for_timeout(450)
    screenshot("atlas")
    if width in (390, 1440):
        # Issue both activations in a single task during the ignition hold.
        page.evaluate("""() => {
          for (const label of ['科研进展','国际合作']) {
            document.querySelector('.node.topic[aria-label^="'+label+'"]').dispatchEvent(
              new MouseEvent('click',{bubbles:true}))
          }
        }""")
        expect(page.locator(".node.sel")).to_have_attribute(
            "aria-label",
            "国际合作 Partnerships · 16 篇报道"
            if width >= 760
            else "国际合作 16 篇报道",
        )
        page.keyboard.press("Escape")
        expect(page.locator(TOPIC)).to_be_focused()
    activate(TOPIC + " .dot")
    expect(page.locator(".fan-pager")).to_be_visible()
    page.wait_for_timeout(650)
    screenshot("fan")
    ids = []
    while True:
        expect(page.locator(".fan-pager")).to_be_visible()
        ids.extend(page.locator(".chip-a").evaluate_all("a=>a.map(e=>e.dataset.id)"))
        gaps = page.evaluate("""()=>{
          const cards=[...document.querySelectorAll('.chip-a')];
          return [...document.querySelectorAll('.fanpath')].slice(-cards.length).map((path,i)=>{
            const dot=path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM());
            const c=cards[i].getBoundingClientRect();
            return Math.hypot(c.left-2-dot.x,c.top+c.height/2-dot.y);
          })
        }""")
        assert max(gaps) <= 1, (width, gaps)
        if page.locator(".fan-pager button").last.is_disabled():
            break
        activate(".fan-pager button:last-child")
    assert len(ids) == len(set(ids)) == 16 and BARI in ids
    target = page.locator(".chip-a").first
    article = target.get_attribute("data-id")
    activate(".chip-a")
    expect(page.locator("#drawer .proof")).to_be_visible()
    page.wait_for_timeout(600)
    if width > 900:
        expect(page.locator("#link path")).to_have_count(1)
    activate("#drawer .ticks button:nth-child(2)")
    pid = page.locator("#drawer .proof").get_attribute("data-pid")
    assert pid.startswith(article + "-") and pid.endswith("-p2")
    activate("#drawer .close")
    expect(target).to_be_focused()
    activate(".chip-a")
    expect(page.locator("#drawer .proof")).to_have_attribute("data-pid", pid)
    page.set_viewport_size({"width": 1440 if mobile else 390, "height": 844})
    selected = page.locator(f'.chip-a[data-id="{article}"][aria-pressed=true]')
    page.wait_for_timeout(650)
    expect(selected).to_be_visible()
    expect(page.locator("#drawer .proof")).to_have_attribute("data-pid", pid)
    page.keyboard.press("Escape")
    expect(page.locator(f'.chip-a[data-id="{article}"]')).to_be_focused()
    page.keyboard.press("Escape")
    expect(page.locator(TOPIC)).to_be_focused()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors, errors
    print(
        f"{width} px | 8 search hits | anchor drift {drift:.2f}px | 16 unique IDs | restored {pid}",
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--chromium")
    parser.add_argument("--screens", type=Path)
    args = parser.parse_args()
    if args.screens:
        args.screens.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=args.chromium, args=["--disable-webgl"]
        )
        for w, h in [(1440, 900), (390, 844), (820, 850), (320, 680)]:
            page = browser.new_page(
                viewport={"width": w, "height": h},
                has_touch=w <= 900,
                is_mobile=w <= 900,
                reduced_motion="reduce" if w in (320, 820) else "no-preference",
            )
            exercise(page, w, args.url, args.screens)
            page.close()
        browser.close()
