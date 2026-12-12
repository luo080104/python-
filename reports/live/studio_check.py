"""Validate six gallery views and the paired ranking in the product."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def gallery(p, url, size, out):
    p.goto(url + "#A")
    for k in "ABCDEF":
        p.click(f'#switches a[href="#{k}"]')
        p.wait_for_selector("body." + k)
        p.evaluate("document.fonts.ready")
        p.wait_for_timeout(100)
        assert p.evaluate("paper.scrollWidth <= paper.clientWidth + 1"), (k, size)
        if out:
            p.screenshot(path=out / f"{k}{size}.png")
        p.click("#palette")
        assert p.evaluate("paper.scrollWidth <= paper.clientWidth + 1"), (
            k,
            size,
            "unified",
        )
        assert p.evaluate("switches.scrollWidth <= switches.clientWidth + 1")
        if out:
            p.screenshot(path=out / f"unified-{k}{size}.png")
        p.click("#palette")
        if k == "A":
            p.click(".cta")
            expect(p.locator("dialog")).to_contain_text("October")
            p.keyboard.press("Escape")
        if k == "B":
            for i in range(4):
                p.select_option("#experiment", index=i)
                pairs = p.locator(".race g").count()
                assert pairs > 0
                expect(p.locator(".signal p")).to_contain_text(f"重合 {pairs} 篇")
                coords = p.evaluate("""() => [...document.querySelectorAll('.race g')].every(g=>{
                const y=e=>{const r=e.getBoundingClientRect();return r.top+r.height/2};
                const buttons=document.querySelectorAll('.rank[data-id="'+g.dataset.line+'"]');
                return [...g.querySelectorAll('circle')].every((c,j)=>Math.abs(y(c)-y(buttons[j]))<2)
                })""")
                assert coords, (size, i)
        if k == "C":
            covers = set()
            for _ in range(4):
                covers.add(p.inner_text(".poster h2"))
                p.click('[data-move="1"]')
            assert len(covers) == 4
        if k == "D":
            for i, n in enumerate([29, 16, 11, 4]):
                p.click(f'.files [data-tab="{i}"]')
                expect(p.locator(".register button")).to_have_count(n)
                expect(p.locator(f'.deck [data-tab="{i}"]')).to_have_attribute(
                    "aria-pressed", "true"
                )
        if k in "EF":
            for month, n in enumerate([3, 10, 11, 5, 7, 6, 14, 4], 5):
                p.click(f'[data-month="{month}"]')
                expect(p.locator(".entry")).to_have_count(n)
        p.click("[data-find]")
        p.fill("dialog input", "POLIBA")
        p.locator(".matches .entry").first.click()
        expect(p.locator("dialog")).to_contain_text("Bari")
        p.keyboard.press("Escape")
        print(size, k, "OK", flush=True)


def paired(p, url, size, out):
    p.goto(url)
    p.wait_for_selector("#pressDial:enabled")
    p.click(".tabs [data-view=lab]")
    p.click(".rank-compare summary")
    rows = p.locator(".compare-row")
    expect(rows).to_have_count(8)
    if out:
        p.locator(".rank-compare").screenshot(path=out / f"rank-{size}.png")
    p.select_option("#labQ", "marine nitrogen")
    p.select_option("#labQ", "engineering education")
    p.locator(".rank-method button").last.click()
    for key in ("Home", "End", "Home", "Shift+ArrowRight"):
        p.press(".knob", key)
    expect(p.locator(".compare-list [role=status]")).to_contain_text("10%")
    matches = {}
    for method in ["bm25", "tfidf"]:
        r = p.request.get(
            url.rstrip("/") + "/api/search",
            params=dict(
                method=method, q="engineering education", title_weight=0.1, top_k=8
            ),
        )
        for item in r.json()["results"]:
            matches.setdefault(item["article_id"], {})[method] = item["rank"]
    assert len(matches) == rows.count()
    for row in rows.all():
        pair = matches[row.get_attribute("data-id")]
        for label, method in [("BM25", "bm25"), ("TF-IDF", "tfidf")]:
            desc = f"第 {pair[method]} 名" if method in pair else "未入前八"
            expect(row).to_have_attribute("type", "button")
            assert label + " " + desc in row.get_attribute("aria-description")
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    rows.first.click()
    expect(p.locator("#drawer .proof-quote")).to_be_visible()
    p.click("#drawer .close")
    expect(rows.first).to_be_focused()
    p.click(".tabs [data-view=data]")
    p.click(".topic-audit summary")
    expect(p.locator(".topic-audit button")).to_have_count(2)
    p.locator(".topic-audit button").first.click()
    expect(p.locator("#drawer")).to_contain_text("学生竞赛")
    print(size, "Live ranking and topic audit OK", flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8000")
    ap.add_argument("--studio")
    ap.add_argument("--chromium")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=args.chromium, args=["--disable-webgl"])
        for w, height in [(1440, 930), (390, 844), (320, 640), (820, 900)]:
            page = b.new_page(
                viewport=dict(width=w, height=height),
                is_mobile=w < 800,
                has_touch=w < 800,
                reduced_motion="reduce" if args.out or w == 320 else "no-preference",
            )
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.set_default_timeout(5000)
            gallery(page, args.studio or args.url.rstrip("/") + "/studio/", w, args.out)
            paired(page, args.url, w, args.out)
            assert not errors, errors
            page.close()
        b.close()
