"""Core data models shared across collector, cleaner, storage, retrieval, and API."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class Passage:
    passage_id: str
    ordinal: int
    text: str
    normalized_text: str = ""

    def to_api_dict(self) -> dict[str, Any]:
        return {
            "passage_id": self.passage_id,
            "ordinal": self.ordinal,
            "text": self.text,
        }


@dataclass
class Article:
    article_id: str
    title: str
    publication_date: str | None
    publication_date_raw: str | None
    date_source: str
    source_url: str | None
    canonical_url: str | None
    topic: str
    topic_source: str
    brief: str
    keywords: list[str]
    keyword_source: str
    passages: list[Passage] = field(default_factory=list)
    body_version: int = 1
    content_hash: str = ""
    parser_version: str = ""
    fetched_at: str = ""
    status: str = "indexed"
    raw_html_path: str | None = None

    def to_api_dict(self) -> dict[str, Any]:
        return {
            "article_id": self.article_id,
            "title": self.title,
            "publication_date": self.publication_date,
            "source_url": self.source_url,
            "topic": self.topic,
            "topic_source": self.topic_source,
            "brief": self.brief,
            "keywords": self.keywords,
            "keyword_source": self.keyword_source,
            "body_version": self.body_version,
            "passages": [p.to_api_dict() for p in self.passages],
        }

    def to_full_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ListItemMeta:
    url: str
    title: str
    publication_date_raw: str | None
    list_brief: str | None
    list_page: int
