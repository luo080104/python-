"""The live extractor must quote the exact sentence the reader can reopen."""

from fastapi.testclient import TestClient

from scut_insight.excerpts import missing_fact_anchor, select_excerpt, sentence_spans
from scut_insight.models import Passage
from scut_insight.retrieval import tokenize


def test_abbreviations_and_unicode_offsets():
    text = "📰 Dr. J. Lee discussed U.S. results. “Funding rose by 3.5%.”"
    assert [text[a:b] for a, b in sentence_spans(text)] == [
        "📰 Dr. J. Lee discussed U.S. results.",
        "“Funding rose by 3.5%.”",
    ]


def test_selects_later_sentence_without_rewriting_it():
    text = "The programme introduced several awards. It funded 24 awards for students."
    p = Passage(passage_id="a-v1-p1", ordinal=1, text=text)
    query = "How many awards were funded?"
    selected = select_excerpt(
        [p],
        preferred_pid=p.passage_id,
        query=query,
        terms=set(tokenize(query)),
        tokenize=tokenize,
    )
    assert selected["text"] == "It funded 24 awards for students."
    assert text[selected["start"] : selected["end"]] == selected["text"]


def test_numeric_only_match_cannot_supply_an_ask_claim(tmp_path):
    from shutil import copyfile

    from scut_insight.app import create_app
    from scut_insight.config import DEFAULT_DB_PATH

    db = tmp_path / "copy.db"
    copyfile(DEFAULT_DB_PATH, db)
    with TestClient(create_app(db_path=db)) as client:
        query = "2026年校园班车的发车时间是什么？"
        assert client.get("/api/search", params={"q": query}).json()["results"]
        response = client.post("/api/ask", json={"q": query, "stub_cited": True}).json()
        assert response["status"] == "insufficient_evidence"
        assert response["claims"] == [] and response["evidence"] == []


def test_named_award_and_fee_require_specific_evidence():
    assert missing_fact_anchor(
        "Who received the Franklin Medal?", ["A scientist received a national medal."]
    )
    assert not missing_fact_anchor(
        "Who received the Franklin Medal?", ["The Franklin Medal went to Lee."]
    )
    assert missing_fact_anchor(
        "What is the application fee?", ["Applications open in June."]
    )
    assert not missing_fact_anchor(
        "What is the application fee?", ["The application fee is waived."]
    )


def test_question_object_beats_trip_details_with_more_word_matches():
    question = "Which island university director did the delegation visit during the trip?"
    origin = Passage(
        passage_id="a-v1-p1", ordinal=1,
        text="During the trip the delegation met the island museum director.",
    )
    answer = Passage(
        passage_id="a-v1-p2", ordinal=2,
        text="The visitors met Pat Lee, director of the Island University.",
    )
    chosen = select_excerpt(
        [origin, answer], preferred_pid=origin.passage_id, query=question,
        terms=set(tokenize(question)), tokenize=tokenize,
    )
    assert chosen["passage_id"] == answer.passage_id
    assert chosen["text"] == answer.text


def test_method_phrase_beats_a_repeated_team_name():
    query = "What image alignment method did Professor Chen's team develop?"
    p = Passage(
        passage_id="a-v1-p1", ordinal=1,
        text="Professor Chen's team proposed a new image method. "
        "They develop a robust image alignment procedure.",
    )
    chosen = select_excerpt(
        [p], preferred_pid=p.passage_id, query=query,
        terms=set(tokenize(query)), tokenize=tokenize,
    )
    assert chosen["text"] == "They develop a robust image alignment procedure."
    assert p.text[chosen["start"]:chosen["end"]] == chosen["text"]
