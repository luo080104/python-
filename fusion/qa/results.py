"""Offline result and filter checks. Use --file-url --channel chrome on a Windows desktop."""

import argparse
import json

from render import file, prep, sync_playwright


def run(browser, width, height, *, file_url=False):
    errors = []
    if file_url:
        page = browser.new_page(
            viewport={"width": width, "height": height},
            reduced_motion="reduce",
            has_touch=width <= 760,
            is_mobile=width <= 760,
            offline=True,
        )
    else:
        # Use the same offline fixture as the journey suite, without a network server.
        page = prep(browser, width, height, reduce=True)
        page.context.set_offline(True)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(5500)
    # Capture the copy request without accessing the system clipboard.
    page.add_init_script("""Object.defineProperty(navigator, "clipboard", {
        value: {writeText: async text => {window.copied = text;}}
    })""")
    endpoint = file.resolve().as_uri() if file_url else "https://offline.test/"
    page.goto(endpoint + "#results")
    first = page.locator(".result").first
    step = first.locator('.quote-step[data-step="1"]')
    quote = first.locator(".quote")
    count = page.locator(".match-reading b")
    toggle = page.locator(".filter-toggle")
    topic = page.locator("[data-field=topic]")
    month = page.locator("[data-field=month]")

    def search(query):
        field = page.locator("#query-form input")
        field.fill(query)
        field.press("Enter")

    def check_width():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        assert page.locator(".slip-info").evaluate_all(
            "rows => rows.every(r => r.scrollWidth <= r.clientWidth + 1)"
        )

    assert count.inner_text() == "2"
    assert "43 young singers" in quote.inner_text()
    check_width()
    first.locator(".save").click()
    first.locator(".expand").click()
    step.press("ArrowRight")
    assert "December 2" in quote.inner_text()
    assert first.locator(".expand").get_attribute("aria-expanded") == "true"
    assert first.locator(".save").get_attribute("aria-pressed") == "false"
    if width < 760:
        step.tap()
    else:
        step.click()
    selected = quote.inner_text()
    assert "every three years" in selected
    first.locator(".copy").click()
    assert page.evaluate("window.copied") == selected
    first.locator(".save").click()
    first.locator("[data-action=verify]").click()
    assert page.locator("mark.selected-quote").inner_text() == selected
    page.locator("[data-action=back]").first.click()
    assert quote.inner_text() == selected
    first.locator(".headline").click()
    assert page.locator(".sentence.targeted mark").inner_text() == selected
    page.go_back()
    assert quote.inner_text() == selected
    page.locator(".shelf-link").click()
    with page.expect_download() as download:
        page.locator("[data-action=json]").click()
    notes = json.loads(download.value.path().read_text(encoding="utf-8"))["quotes"]
    assert [q["passage_id"].split("-")[-1] for q in notes] == ["p2", "p1"]
    assert notes[0]["text"] == selected
    page.go_back()
    step.press("Enter")
    assert "43 young singers" in quote.inner_text()
    search('"43 young singers"')
    assert not step.count()
    assert quote.locator("mark").inner_text() == "43 young singers"

    search("新生开学典礼有多少人观看直播？")
    assert "826,000 views" in quote.inner_text()
    assert "观看次数" in page.locator(".result-feed > .caution").inner_text()
    search("华工的毕业典礼有多少人观看")
    assert "over 1.7 million online viewers" in quote.locator("mark").all_inner_texts()
    assert not page.locator(".result-feed > .caution").count()

    search("第二届文化节有多少留学生参加？")
    assert "全校" in page.locator(".result-feed > .caution").inner_text()
    assert "2,500 international students" not in quote.inner_text()
    search("How many people watched the opening ceremony?")
    assert "826,000 views" in quote.inner_text()
    assert "观看次数" in page.locator(".result-feed > .caution").inner_text()
    search("毕业典礼的直播播放次数")
    assert "观众人数" in page.locator(".result-feed > .caution").inner_text()
    page.locator(".rank-mobile:visible,.score-link:visible").first.click()
    assert "观众人数" in page.locator("#rank-detail > .caution").inner_text()
    page.go_back()
    assert "观众人数" in page.locator(".result-feed > .caution").inner_text()

    for question, label in [
        ("开学典礼现场有多少名新生", "现场"),
        ("第四届国际文化节有多少位老师", "教师"),
        ("毕业典礼有多少位家长出席", "家长"),
    ]:
        search(question)
        assert label in page.locator(".result-feed > .caution").inner_text()
        assert not any("," in m or "million" in m for m in quote.locator("mark").all_inner_texts())
        check_width()
    search("开学典礼或毕业典礼")
    assert count.inner_text() == "2"
    assert set(page.locator(".matched-query").all_inner_texts()) == {"匹配 · 开学典礼", "匹配 · 毕业典礼"}
    check_width()
    search("毕业典礼有多少人观看或开学典礼现场有多少人")
    assert not page.locator(".result-feed > .caution").count()
    assert "现场" in page.locator(".result-list .caution").inner_text()
    search("第三届暑期学校有多少位国际教师")
    assert "14 international faculty members" in quote.locator("mark").all_inner_texts()
    assert not any("140" in m for m in quote.locator("mark").all_inner_texts())
    search('“International Cooperation” OR “Summer School”')
    assert page.locator(".matched-query").count() >= 2
    assert quote.locator("mark").count() >= 1
    check_width()

    search("Confucius Institute")
    if toggle.is_visible():
        toggle.press("Enter")
        assert topic.evaluate("s => s === document.activeElement")
    total = int(count.inner_text())
    assert (
        sum(
            int(s.split(" · ")[1].split()[0])
            for s in month.locator("option").all_text_contents()[1:]
        )
        == total
    )
    topic.select_option("国际合作")
    month.select_option("2026-06")
    assert count.inner_text() == "2"
    assert "2 篇" in month.locator("option:checked").inner_text()
    page.locator("[data-method=tfidf]").click()
    if toggle.is_visible():
        topic.press("Escape")
        assert toggle.evaluate("b => b === document.activeElement")
    page.locator('[data-facet="topic"]').click()
    assert page.locator(".facet-chip").inner_text() == "2026.06"
    search("华工合唱团多少人参演？")
    assert count.inner_text() == "0"
    page.locator(".empty [data-action=reset-filters]").click()
    assert count.inner_text() == "2"
    assert page.locator("[data-method=tfidf]").get_attribute("aria-pressed") == "true"
    search("国际合作")
    if toggle.is_visible():
        toggle.press("Enter")
    assert page.locator(".filter-pair select").evaluate_all(
        """fields => fields.every(el => {
            const st=getComputedStyle(el), ctx=document.createElement('canvas').getContext('2d');
            ctx.font=st.fontWeight+' '+st.fontSize+' '+st.fontFamily;
            const available=el.clientWidth-parseFloat(st.paddingLeft)-parseFloat(st.paddingRight);
            return [...el.options].every(o => ctx.measureText(o.text).width <= available + 1);
        })"""
    ), "A filter or count is truncated"
    if toggle.is_visible():
        topic.press("Escape")
    page.locator(".more").press("Enter")
    assert (
        page.locator(".result")
        .nth(6)
        .locator(".headline")
        .evaluate("b => b === document.activeElement")
    )
    check_width()
    assert not errors, errors
    page.close()
    print(f"{width} × {height} passed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    where = parser.add_mutually_exclusive_group()
    where.add_argument("--channel")
    where.add_argument("--executable-path")
    parser.add_argument("--file-url", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as play:
        browser = play.chromium.launch(channel=args.channel, executable_path=args.executable_path)
        for dimensions in [(1440, 900), (810, 1040), (390, 844), (320, 690)]:
            run(browser, *dimensions, file_url=args.file_url)
        browser.close()
