"""Open the README's deep links as first visits, with no stored application state."""

from html import unescape

from render import prep, sync_playwright

QUOTE = "c640a61176-v1-p1/182/311"
SENTENCE = (
    "The SCUT Choir participated in the showcase, with 43 young singers "
    "performing on one of China's most prestigious artistic stages."
)
ROUTES = {
    "results": ("results", "相关报道"),
    "gzic": ("results", "相关报道"),
    f"verify/{QUOTE}": ("verify", "原文核对"),
    f"read/{QUOTE}": ("read", "SCUT Choir Performs"),
    "atlas": ("atlas", "按主题找"),
    "room": ("room", "书院阅览室"),
    "bridge": ("room", "书院阅览室"),
    "rank": ("rank", "比较排名"),
    "audit": ("audit", "馆藏检查"),
}


def check_link(browser, width, height, fragment):
    page = prep(browser, width, height, reduce=True)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    view, heading = ROUTES[fragment]
    try:
        page.goto(f"https://offline.test/#{fragment}", wait_until="domcontentloaded")
        page.wait_for_selector(f"body[data-view={view}] h1")
        page.evaluate("document.fonts.ready")
        assert heading in page.locator("h1").first.inner_text()
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        if view == "results":
            count = 2 if fragment == "results" else 9
            assert f"{count} 篇" in page.locator("h1").first.inner_text()
            mark = "43 young singers" if count == 2 else "Guangzhou International Campus"
            assert mark in page.locator("mark").all_text_contents()
        elif view in {"read", "verify"}:
            quote = page.locator("mark.selected-quote")
            assert quote.count() == 1 and quote.text_content() == SENTENCE
            if view == "verify":
                assert page.locator(".verified:not(.issue)").is_visible()
                assert SENTENCE in unescape(page.locator(".source-code").text_content())
        elif view == "room":
            place = "bridge" if fragment == "bridge" else "lake"
            assert page.locator(f'[data-place="{place}"][aria-pressed=true]').is_visible()
            assert page.locator(".disc").is_visible()
            assert not page.locator(".sunrise-btn").count()
            for action in ["双篇对读", "校区报道"]:
                assert page.get_by_role("button", name=action, exact=True).first.is_visible()
        assert not errors, errors
        print(f"{width}×{height}  #{fragment}  OK", flush=True)
    finally:
        page.context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(
            executable_path="/usr/bin/chromium", args=["--disable-dev-shm-usage"]
        )
        for size in [(1440, 900), (390, 844)]:
            for anchor in ROUTES:
                check_link(chromium, *size, anchor)
        chromium.close()
