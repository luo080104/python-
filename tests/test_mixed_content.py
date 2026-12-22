"""Mixed HTML layouts must preserve the text and offsets of imported news."""

import json
from pathlib import Path

import pytest
from bs4 import BeautifulSoup

from scut_insight.cleaner import extract_paragraphs_bs4, parse_article_html
from scut_insight.retrieval import SearchEngine

DATA = Path(__file__).resolve().parents[1] / "data"


@pytest.mark.parametrize("position", ["first", "middle", "last"])
def test_mixed_layout_preserves_frozen_paragraphs(position):
    corpus = json.loads((DATA / "samples/corpus_frozen.json").read_text(encoding="utf-8"))
    for article in corpus["articles"]:
        path = DATA / "raw/articles" / (article["article_id"] + ".html")
        soup = BeautifulSoup(path.read_text(encoding="utf-8"), "lxml")
        # Simulate a paragraph whose wrapper disappeared when the page was saved.
        blocks = [
            p for p in soup.select(".wp_articlecontent p")
            if p.get_text(strip=True) and not p.find(["img", "style"])
        ]
        at = {"first": 0, "middle": len(blocks) // 2, "last": -1}[position]
        blocks[at].unwrap()
        expected = [p["text"] for p in article["passages"]]
        assert extract_paragraphs_bs4(soup) == expected, path.name


def test_unwrapped_choir_lead_keeps_the_original_quote():
    snapshot = DATA / "raw/articles/c640a61176.html"
    html = snapshot.read_text(encoding="utf-8")
    original = parse_article_html(html)
    # Same article text, but the lead is a direct child of the content div.
    soup = BeautifulSoup(html, "lxml")
    lead = next(p for p in soup.select(".wp_articlecontent p") if "43 young singers" in p.text)
    lead.unwrap()
    imported = parse_article_html(str(soup))

    assert imported.passages == original.passages
    assert imported.content_hash == original.content_hash
    engine = SearchEngine([imported])
    for query in ('"43 young singers"', "华工合唱团多少人参演？"):
        quote = engine.search(query)["results"][0]["excerpt"]
        passage = original.passages[0]
        assert quote["passage_id"] == passage.passage_id
        assert "43 young singers" in quote["text"]
        assert passage.text[quote["start"] : quote["end"]] == quote["text"]


def test_nested_blocks_do_not_absorb_adjacent_text_or_duplicate_it():
    article = parse_article_html("""<html><body><article>
        <h1>SCUT researchers present new results</h1>
        <div>The 33<sup>rd</sup> symposium took place at SCUT.
          <blockquote><p>The findings appeared in <em>Nature</em>.</p></blockquote>
          The team discussed<br>future research directions.</div>
        <p>The findings appeared in Nature.</p>
        <p>Source: South China University of Technology</p>
        </article></body></html>""")
    assert [p.text for p in article.passages] == [
        "The 33rd symposium took place at SCUT.",
        "The findings appeared in Nature.",
        "The team discussed future research directions.",
    ]


def test_title_and_metadata_are_not_evidence_in_an_empty_gallery():
    with pytest.raises(ValueError, match="正文为空"):
        parse_article_html("""<html><body><article>
            <h1>SCUT research team launches campus photo exhibition</h1>
            <div class="news_meta">Published on December 4, 2026</div>
            <p><img src="exhibition.jpg"></p>
            </article></body></html>""")

def test_standalone_timestamp_does_not_make_an_empty_gallery_searchable():
    with pytest.raises(ValueError, match="正文为空"):
        parse_article_html("""<article>
          <h1>SCUT researchers present new discoveries</h1>
          <time datetime="2026-12-04">Published on December 4, 2026</time>
          <p><img src="campus.jpg"></p>
        </article>""")


def test_dateline_and_double_breaks_preserve_sentence_boundaries():
    html = """<article>
      <h1>SCUT student choir gives two performances</h1>
      <time datetime="2026-12-04">Published on December 4, 2026</time>
      Students travelled to the concert hall.<br>  <br>
      The concert started<br>shortly before noon.
      <p>The choir performed on <time datetime="2026-12-02">December 2</time> in Guangzhou.</p>
    </article>"""
    article = parse_article_html(html)
    assert article.publication_date == "2026-12-04"
    assert [p.text for p in article.passages] == [
        "Students travelled to the concert hall.",
        "The concert started shortly before noon.",
        "The choir performed on December 2 in Guangzhou.",
    ]
