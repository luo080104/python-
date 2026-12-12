"""Versioned reading labels. Archived corpus records are never mutated."""

import re
from dataclasses import replace

from .models import Article

PROFILE = "reading-v1"
COMPETITION = re.compile(r"\b(?:competitions?|contests?|olympiads?|debates?)\b", re.I)
STUDENT = re.compile(r"\b(?:students?|undergraduates?|postgraduates?)\b", re.I)
RESEARCH = re.compile(r"\b(?:journal|published|study of|research paper)\b", re.I)


def reading_topic(title: str, lead: str, source_topic: str) -> str:
    """Prefer education when the headline is about students competing for awards."""
    if (
        source_topic == "科研进展"
        and COMPETITION.search(title)
        and STUDENT.search(title + " " + lead[:500])
        and not RESEARCH.search(title + " " + lead[:500])
    ):
        return "人才培养"
    return source_topic


def for_reading(article: Article) -> Article:
    lead = article.passages[0].text if article.passages else ""
    label = reading_topic(article.title, lead, article.topic)
    if label == article.topic:
        return article
    return replace(article, topic=label, topic_source="student-competition")
