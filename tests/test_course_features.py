"""Check the two assignment examples and sentence provenance on a disposable DB."""

from shutil import copyfile

import pytest
from fastapi.testclient import TestClient

from scut_insight.app import create_app
from scut_insight.config import DEFAULT_DB_PATH
from scut_insight.retrieval import parse_query
from scut_insight.summary import summarize


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    db = tmp_path_factory.mktemp("course") / "snapshot.db"
    copyfile(DEFAULT_DB_PATH, db)
    with TestClient(create_app(db_path=db)) as http:
        yield http


def test_summary_is_verbatim_and_stays_inside_each_article(client):
    articles = client.get("/api/corpus").json()["articles"]
    assert len(articles) == 60
    for article in articles:
        sources = {p["passage_id"]: p for p in article["passages"]}
        summary = article["summary"]
        assert 1 <= len(summary) <= 2
        assert sum(len(s["text"]) for s in summary) <= 560
        positions = []
        for s in summary:
            passage = sources[s["passage_id"]]
            assert passage["text"][s["start"] : s["end"]] == s["text"]
            positions.append((passage["ordinal"], s["start"]))
        assert positions == sorted(set(positions))


def test_summary_handles_repeats_initials_and_missing_content():
    line = "📰 Dr. Kim reported a new finding on solar cells."
    assert summarize(
        "Solar cells", [{"passage_id": "p", "text": f"{line} {line}"}]
    ) == [{"text": line, "passage_id": "p", "start": 0, "end": len(line)}]
    assert summarize("No body", []) == []
    assert summarize("Fragment", [{"passage_id": "p", "text": "Image credit"}]) == []


def test_assignment_questions_and_topic_specific_search(client):
    def top(q, **opts):
        data = client.get("/api/search", params={"q": q, "top_k": 3, **opts}).json()
        return [row["article_id"] for row in data["results"]]

    research = top("What are the latest research achievements at SCUT?")
    assert research == top("最新科研成果") and len(research) == 3
    assert research[:2] == ["c640a61053", "c640a61024"]
    assert not parse_query("latest research awards")["research_overview"]
    assert not parse_query("latest research on marine nitrogen")["research_overview"]
    assert not parse_query("材料研究进展")["research_overview"]
    assert not parse_query("最新材料科研成果")["research_overview"]
    assert not parse_query("research achievements")["research_overview"]
    articles = {
        a["article_id"]: a for a in client.get("/api/corpus").json()["articles"]
    }
    assert all(
        articles[i]["publication_date"].startswith("2026-07")
        for i in top("latest research", month="2026-07")
    )
    international = top("Find news related to international cooperation")
    assert len(international) == 3
    assert all(articles[i]["topic"] == "国际合作" for i in international)


@pytest.mark.parametrize(
    ("q", "notice"),
    [
        ("2026年校园穿梭巴士发车时刻表", "numbers_only"),
        ("Which professor won the Nobel Prize in Chemistry?", "missing_detail"),
        ("What was the annual undergraduate tuition fee?", "missing_detail"),
    ],
)
def test_candidate_list_does_not_imply_answerability(client, q, notice):
    data = client.get("/api/search", params={"q": q}).json()
    assert data["results"] and data["evidence_notice"] == notice
    ask = client.post("/api/ask", json={"q": q, "stub_cited": True}).json()
    assert ask["status"] == "insufficient_evidence"
    assert not ask["claims"] and not ask["evidence"]


def test_reading_topics_keep_frozen_provenance_and_match_filters(client):
    from collections import Counter

    from scut_insight.storage import CorpusStore
    from scut_insight.topics import for_reading

    store = CorpusStore(db_path=DEFAULT_DB_PATH)
    original = store.list_articles()
    data = client.get("/api/corpus").json()
    assert data["topic_profile"] == "reading-v1"
    articles = {a["article_id"]: a for a in data["articles"]}
    assert Counter(a["topic"] for a in articles.values()) == {
        "科研进展": 29,
        "国际合作": 16,
        "人才培养": 11,
        "校园活动": 4,
    }
    for a in original:
        before = a.topic
        projected = for_reading(a)
        assert articles[a.article_id]["source_topic"] == a.topic == before
        assert projected.topic == articles[a.article_id]["topic"]
        assert for_reading(projected) == projected
    adjusted = {i for i, a in articles.items() if a["topic"] != a["source_topic"]}
    assert adjusted == {"c640a61055", "c640a60791"}
    for topic in ["人才培养", "科研进展"]:
        res = client.get("/api/search", params={"q": "competition", "topic": topic})
        ids = {r["article_id"] for r in res.json()["results"]}
        assert adjusted & ids == (adjusted if topic == "人才培养" else set())


def test_reading_topic_requires_student_and_competition_and_no_publication_cues():
    from scut_insight.topics import reading_topic

    title = "Debate competition concludes in Guangzhou"
    lead = "Undergraduates won prizes."
    assert reading_topic(title, lead, "科研进展") == "人才培养"
    assert reading_topic(title, lead, "国际合作") == "国际合作"
    assert reading_topic(title, "Faculty won prizes.", "科研进展") == "科研进展"
    assert reading_topic("A new discovery", lead, "科研进展") == "科研进展"
    assert (
        reading_topic(title, lead + " The study was published.", "科研进展")
        == "科研进展"
    )
