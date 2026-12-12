"""Check star hit testing and exhaust the frozen topic and keyword card sets."""

import argparse
import json
from collections import defaultdict
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

SIZES = [
    (1440, 900),
    (1280, 720),
    (1024, 768),
    (820, 850),
    (768, 1024),
    (700, 780),
    (540, 720),
    (430, 932),
    (390, 844),
    (375, 667),
    (360, 740),
    (320, 680),
    (844, 390),
]
CORPUS = Path(__file__).resolve().parents[2] / "data/samples/corpus_frozen.json"


def groups():
    result = defaultdict(set)
    for article in json.loads(CORPUS.read_text(encoding="utf-8"))["articles"]:
        # Two reviewed student competitions are filed under education in reading-v1.
        topic = (
            "人才培养"
            if article["article_id"] in {"c640a61055", "c640a60791"}
            else article["topic"]
        )
        for key in [topic, *article["keywords"]]:
            result[key].add(article["article_id"])
    return result


def check(page, root, w, h, expected):
    page.goto(root.rstrip("/") + "/#atlas")
    nodes = page.locator("#atlas .node")
    expect(nodes).to_have_count(len(expected))
    page.evaluate("document.fonts.ready")
    page.locator("#atlas").evaluate(
        "e=>e.scrollIntoView({block:'center',behavior:'instant'})"
    )
    centers = nodes.evaluate_all("""nodes => nodes.map(n => {
        const r = n.querySelector('.dot').getBoundingClientRect();
        const x = r.x+r.width/2, y = r.y+r.height/2;
        return {label:n.querySelector('.lbl').textContent, x, y,
                hit:document.elementFromPoint(x,y)?.closest('.node')===n};
    })""")
    assert {c["label"] for c in centers} == set(expected)
    for i, c in enumerate(centers):
        if not c["hit"] and h < 500:
            # Only part of the map fits in landscape. Bring this bead into view.
            c["hit"] = nodes.nth(i).evaluate("""n => {
                const dot=n.querySelector('.dot');
                dot.scrollIntoView({block:'center',behavior:'instant'});
                const r=dot.getBoundingClientRect();
                return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.node')===n;
            }""")
        assert c["hit"], (w, h, c)
    print(f"{w}x{h} | {len(centers)} centers OK", flush=True)
    if w not in (1440, 390):
        return
    for i, c in enumerate(centers):
        dot = nodes.nth(i).locator(".dot")
        if w == 390:
            dot.tap()
        else:
            dot.click()
        expect(page.locator(".node.sel .lbl")).to_have_text(c["label"])
        cards = page.locator(".chip-a.in")
        found = []
        for _ in range(1 + len(expected[c["label"]])):
            expect(cards.first).to_be_visible()
            found.extend(cards.evaluate_all("els=>els.map(c=>c.dataset.id)"))
            more = page.locator(".fan-pager button").last
            if not more.count() or more.is_disabled():
                break
            more.click()
        assert len(found) == len(set(found)) and set(found) == expected[c["label"]], (
            w,
            c,
            found,
        )
        page.keyboard.press("Escape")
        expect(nodes.nth(i)).to_be_focused()
    print(
        f"{w}x{h} | {len(centers)} selections, all {sum(map(len, expected.values()))} card memberships OK",
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--chromium")
    args = parser.parse_args()
    expected = groups()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=args.chromium, args=["--disable-webgl"]
        )
        for w, h in SIZES:
            page = browser.new_page(
                viewport={"width": w, "height": h},
                is_mobile=w <= 900,
                has_touch=w <= 900,
                reduced_motion="reduce",
            )
            check(page, args.url, w, h, expected)
            page.close()
        browser.close()
