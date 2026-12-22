"""Action-sensitive ranking on synthetic public-style sentences."""

from scut_insight.cleaner import parse_article_html
from scut_insight.retrieval import SearchEngine


def article(i, title, text):
    return parse_article_html(
        f'<html><body><div class="wp_articlecontent"><p>{text}</p></div></body></html>',
        source_url=f"https://www.scut.edu.cn/en/2026/0101/c640a{i}/page.htm",
        list_title=title,
    )


def test_plan_and_confirmation_keep_distinct_evidence():
    engine = SearchEngine(
        [
            article(
                1,
                "Bari plans inauguration",
                "The Bari Confucius Institute is scheduled to open in May.",
            ),
            article(
                2,
                "A new chapter",
                "The Confucius Institute of Bari was unveiled in 2026.",
            ),
        ]
    )
    for q, key in [
        ("巴里孔院原计划何时揭牌", "scheduled"),
        ("巴里孔院揭牌了吗", "unveiled"),
    ]:
        row = engine.search(q, top_k=1)["results"][0]
        assert key in row["excerpt"]["text"]
    assert "intent" not in engine.search('"scheduled"')
    assert engine.search("巴里孔院揭牌的具体日期")["evidence_notice"] == "missing_day"
    assert (
        SearchEngine(engine.articles[:1]).search("巴里孔院揭牌了吗")["evidence_notice"]
        == "missing_action"
    )


def test_sports_category_beats_general_summary():
    engine = SearchEngine(
        [
            article(
                3,
                "Badminton final",
                "The delegation competed in women's doubles and mixed doubles. "
                "A and B teamed up to win the mixed doubles final. "
                "C and D won the women's doubles title.",
            )
        ]
    )
    for q, team in [("羽毛球混双冠军", "A and B"), ("羽毛球女双冠军", "C and D")]:
        row = engine.search(q)["results"][0]
        assert row["excerpt"]["text"].startswith(team)


def test_future_unveiling_does_not_confirm_an_actual_day():
    announcement = article(
        4, "Bari", "The Confucius Institute in Bari will be unveiled next month."
    )
    actual = article(
        5, "Bari", "The Confucius Institute in Bari was unveiled on April 12."
    )
    q = "巴里孔院哪天揭牌"
    assert SearchEngine([announcement]).search(q)["evidence_notice"] == "missing_action"
    for question in (q, "On what date was the Confucius Institute of Bari unveiled?"):
        res = SearchEngine([announcement, actual]).search(question)
        assert "April 12" in res["results"][0]["excerpt"]["text"]
        assert "evidence_notice" not in res


def test_numbered_evidence_ignores_the_event_date_and_uses_the_unit():
    engine = SearchEngine(
        [
            article(
                6,
                "Choir performs at a festival",
                "On July 20, the choir gave a concert. The choir featured 17 young singers.",
            ),
            article(
                7,
                "Guangdong Science and Technology Awards",
                "On July 30, the festival ended. The university earned 12 awards in Guangdong.",
            ),
            article(
                8,
                "International Culture Festival",
                "The International Culture Festival opened on May 2. The festival was held at North Square.",
            ),
        ]
    )
    for q, answer in [
        ("合唱团有多少人", "17 young singers"),
        ("广东省科技奖有几项", "12 awards"),
        ("文化节在哪里举办", "North Square"),
    ]:
        result = engine.search(q)
        assert answer in result["results"][0]["excerpt"]["text"]
        assert "evidence_notice" not in result


def test_grade_specific_prizes_and_missing_details():
    awards = article(
        30,
        "2025 Guangdong Science and Technology Awards",
        "The team received 24 awards. The awards included 6 first prizes and 11 second prizes.",
    )
    awards.publication_date = "2026-02-01"
    engine = SearchEngine([awards])
    for term in ("一等奖", "二等奖"):
        res = engine.search("广东省科学技术奖拿了多少项" + term)
        assert "6 first prizes" in res["results"][0]["excerpt"]["text"]
        assert "evidence_notice" not in res
    assert (
        engine.search("广东省科技奖今年多少项一等奖")["evidence_notice"]
        == "missing_year"
    )
    assert (
        engine.search("广东省科技奖拿了几项三等奖")["evidence_notice"]
        == "missing_action"
    )
    assert (
        engine.search("广东省科技奖评委住在哪家酒店")["evidence_notice"]
        == "missing_action"
    )


def test_spoken_questions_anchor_to_edition_and_people():
    engine = SearchEngine(
        [
            article(
                31, "The SCUT Choir", "The choir sent 11 young singers to Beijing."
            ),
            article(
                32, "2nd Culture Festival", "The festival was held at North Square."
            ),
            article(
                33, "4th Culture Festival", "The festival was held at East Square."
            ),
        ]
    )
    for q, evidence in [
        ("合唱队一共去了几个人", "11 young singers"),
        ("第四次办的文化节在哪个广场", "East Square"),
        ("第2届文化节在哪个广场", "North Square"),
    ]:
        res = engine.search(q)
        assert evidence in res["results"][0]["excerpt"]["text"]
        assert "evidence_notice" not in res
