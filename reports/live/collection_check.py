"""Exercise the integrated R11 pages on a fresh browser profile per viewport."""

import argparse

from playwright.sync_api import expect, sync_playwright


def check(p, url, width):
    p.set_default_timeout(7000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url)
    p.wait_for_selector("#pressDial:enabled")
    covers = set()
    for _ in range(4):
        title = p.inner_text(".issue-story h3")
        assert title not in p.locator("#dispatchList").inner_text()
        covers.add(title)
        p.click(".issue-open")
        expect(p.locator("#roomReader h3")).to_have_text(title)
        p.locator("#related .folio-row").first.click()
        expect(p.locator("#roomReader h3")).not_to_have_text(title)
        assert p.evaluate("room.scrollWidth<=room.clientWidth+1")
        p.keyboard.press("Escape")
        expect(p.locator(".issue-open")).to_be_focused()
        p.click('[aria-label="月刊下一篇"]')
    assert len(covers) == 4
    print(width, "issue, neighbouring stories and return OK", flush=True)
    p.fill("#q", "Confucius Institute in Bari")
    p.press("#q", "Enter")
    p.locator("#list .res").first.click()
    source = "#drawer" if width <= 900 else "#readerPane"
    proof = p.locator(source + " .proof")
    pid = proof.get_attribute("data-pid")
    quote = proof.locator(".proof-quote").inner_text()
    p.click(source + " .enter-room")
    expect(p.locator("#roomReader .proof")).to_have_attribute("data-pid", pid)
    expect(p.locator("#roomReader .proof-quote")).to_have_text(quote)
    p.click("#roomReader .save-quote")
    p.keyboard.press("Escape")
    expect(p.locator(source + " .save-quote")).to_have_attribute("aria-pressed", "true")
    expect(p.locator(source + " .enter-room")).to_be_focused()
    if width <= 900:
        p.click("#drawer .close")
    p.click("[data-view=data]")
    for i, n in enumerate([29, 16, 11, 4]):
        p.locator(".catalog-tabs button").nth(i).click()
        expect(p.locator(".card-stack button").nth(i)).to_have_attribute(
            "aria-pressed", "true"
        )
        p.click("#catalog .text-action")
        expect(p.locator(".catalog-rows button")).to_have_count(n)
        p.click("#catalog .text-action")
    p.locator(".catalog-links button").first.click()
    p.get_by_role("button", name="灯板", exact=True).click()
    expect(p.locator(".light-plate")).to_be_visible()
    p.get_by_role("button", name="史莱姆", exact=True).click()
    expect(p.locator(".gel-film")).to_be_visible()
    p.click("[data-view=overview]")
    expect(p.locator(".gel-film")).to_be_hidden()
    print(width, "source excerpt, bookmark, cabinet, progress materials OK", flush=True)
    for i, n in enumerate([3, 10, 11, 5, 7, 6, 14, 4]):
        p.locator(".river button").nth(i).click()
        expect(p.locator(".month-leaf").nth(i)).to_have_attribute(
            "aria-pressed", "true"
        )
        expect(p.locator(".timeline li")).to_have_count(min(n, 12))
        if n > 12:
            first = p.locator(".timeline .tt").all_text_contents()
            p.locator(".timeline + .archive-pages button").last.click()
            expect(p.locator(".timeline li")).to_have_count(n - 12)
            assert len(set(first + p.locator(".timeline .tt").all_text_contents())) == n
    p.click('.month-leaf[data-month="2026-11"]')
    expect(p.locator(".river button").nth(6)).to_have_attribute("aria-pressed", "true")
    p.click("#ovTopics .hbar:nth-of-type(3)")
    expect(p.locator(".timeline li")).to_have_count(6)
    p.click(".spectrum-return")
    expect(p.locator("#ovList")).to_be_focused()
    p.click("[data-view=lab]")
    p.select_option("#labQ", "international cooperation")
    p.click("#traceRanks")
    expect(p.locator(".wire g")).to_have_count(8)
    assert p.evaluate("""() => [...document.querySelectorAll('.wire g')].every(g=>{
      const mid=e=>{const box=e.getBoundingClientRect();return box.y+box.height/2};
      const buttons=document.querySelectorAll('.dual-ranks button[data-key="'+g.dataset.key+'"]');
      return [...g.querySelectorAll('circle')].every((circle,i)=>Math.abs(mid(circle)-mid(buttons[i]))<2)
    })""")
    item = p.locator(".dual-ranks button").first
    item.click()
    expect(p.locator("#drawer h3")).to_have_text(item.get_attribute("title"))
    p.click("#drawer .close")
    p.click(".rank-switch")
    expect(p.locator(".compare-row")).to_have_count(8)
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print(
        width, "month counts, topic filter, eight rank links and reader OK", flush=True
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
        for w, h in [(1440, 930), (390, 844), (320, 670), (820, 910)]:
            page = browser.new_page(
                viewport={"width": w, "height": h},
                is_mobile=w <= 820,
                has_touch=w <= 820,
                reduced_motion="reduce" if w in (320, 820) else "no-preference",
            )
            check(page, args.url, w)
            page.close()
        browser.close()
