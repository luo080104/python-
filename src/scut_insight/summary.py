"""Query-independent extractive summaries for the live reader only."""

from __future__ import annotations

import math
import re
from typing import Any

from .excerpts import sentence_spans
from .retrieval import tokenize

_DEPENDENT = re.compile(r"^(?:it|they|this|these|he|she|however|moreover)\b", re.I)


def summarize(title: str, passages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Choose up to two distinct, source-ordered sentences with exact offsets.

    Title overlap favours the central event. A lead bonus and a penalty for
    pronouns encourage self-contained sentences. Never cut a long quotation.
    """
    heading = set(tokenize(title))
    candidates = []
    for index, passage in enumerate(passages):
        text = passage["text"]
        for start, end in sentence_spans(text):
            sentence = text[start:end]
            words = set(tokenize(sentence))
            if (
                len(words) < 4
                or len(sentence) > 480
                or not re.search(r'[.!?]["”’\']*$', sentence)
            ):
                continue
            score = len(heading & words) / math.sqrt(max(1, len(heading)) * len(words))
            score += 0.33 / (index + 1) + 0.13 * (start == 0)
            score -= 0.35 * bool(_DEPENDENT.match(sentence))
            quote = dict(
                passage_id=passage["passage_id"], start=start, end=end, text=sentence
            )
            candidates.append((score, words, index, quote))

    if not candidates:
        return []
    first = max(candidates, key=lambda item: item[0])
    _, known, position, lead = first
    # A second line must add detail and fit a short reading budget.
    options = []
    for score, words, index, quote in candidates:
        shared = len(known & words) / min(len(known), len(words))
        if shared >= 0.75 or len(lead["text"]) + len(quote["text"]) > 560:
            continue
        if not words.intersection(known | heading):
            continue
        value = score - 0.3 * shared + 0.14 * (position != index)
        if value > 0.12:
            options.append((value, index, quote))
    if not options:
        return [lead]
    _, index, detail = max(options, key=lambda item: item[0])
    if (index, detail["start"]) < (position, lead["start"]):
        return [detail, lead]
    return [lead, detail]
