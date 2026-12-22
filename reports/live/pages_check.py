"""Exercise a hosted build at its real base path with all third-party requests blocked."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def test(browser, args, w):
    url = args.url.rstrip("/") + "/"
    p = browser.new_page(
        viewport={"width": w, "height": 844 if w < 500 else 900},
        is_mobile=w < 500,
        has_touch=w < 500,
        service_workers="block",
    )
    p.set_default_timeout(14000)
    errors, requests = [], []

    def guard(route):
        addr = route.request.url
        if not addr.startswith(url):
            errors.append("external " + addr[:100])
            route.abort()
        else:
            requests.append(addr[len(url) :])
            route.continue_()

    p.route("**/*", guard)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "response",
        lambda r: errors.append([r.status, r.url]) if r.status >= 400 else None,
    )
    p.goto(url)
    L = p.locator
    expect(L("#q")).to_be_enabled()
    assert "2.6.4" in p.title()
    print(w, L("#bootline").inner_text(), len(requests), errors, flush=True)
    assert len([r for r in requests if r == "data/corpus.json"]) == 1
    p.screenshot(path=args.out / f"home-{w}.png")
    p.fill("#q", "巴里孔子学院原计划几月揭牌")
    p.press("#q", "Enter")
    expect(L("#list .res").first).to_contain_text(
        "scheduled to be inaugurated in October"
    )
    L(".folio-open").click()
    L(".folio-rail button").nth(1).click()
    expect(L(".target-page blockquote")).to_contain_text("Unveiled in 2026")
    L(".target-page .folio-pin").click()
    L(".folio-close").click()
    p.reload()
    expect(L("#savedCount")).to_have_text("1 条")
    L("#savedEntries button").click()
    expect(L("#drawer .proof")).to_contain_text("Unveiled in 2026")
    L("#drawer .close").click()
    L("[data-view=atlas]").click()
    L(".node.topic[aria-label^=国际合作] .dot").click()
    L(".chip-a:not([inert])").first.wait_for()
    p.wait_for_timeout(850)
    p.screenshot(path=args.out / f"atlas-{w}.png")
    L(".chip-a").first.click()
    expect(L("#drawer")).to_be_visible()
    L("#drawer .close").click()
    L("[data-view=data]").click()
    L(".raw-details summary").click()
    L(".raw-controls button").click()
    L(".raw-pre").wait_for()
    with p.expect_download() as d:
        L('a[download="SCUT-Insight.html"]').click()
    assert d.value.path().stat().st_size > 1_000_000
    assert p.evaluate("document.documentElement.scrollWidth") <= w
    (args.out / f"network-{w}.json").write_text(
        json.dumps(dict(requests=requests, errors=errors), indent=2)
    )
    print(w, "completed", errors, flush=True)
    assert not errors
    p.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("out", type=Path)
    parser.add_argument("--chromium", default="/usr/bin/chromium")
    opts = parser.parse_args()
    opts.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=opts.chromium, args=["--disable-webgl"]
        )
        for width in (390, 1440):
            test(browser, opts, width)
        browser.close()
