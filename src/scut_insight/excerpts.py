"""Select a continuous, traceable sentence for the live reading interface."""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable
from functools import lru_cache

from .models import Passage

_BOUNDARY = re.compile(r"""[.!?](?:["'”’]+)?(?=\s|$)""")
_ABBREVIATION = re.compile(
    r"(?:\b(?:[A-Za-z]\.){2,}|\b(?:Ph\.D|e\.g|i\.e|Dr|Prof|Mrs|Mr|Ms|Fig|No|vs|St|[A-Z])\.)$",
    re.IGNORECASE,
)
# In "Which ... did X ...?", the words before the auxiliary identify
# the requested object. The rest may describe the source, not the answer.
_OBJECT = re.compile(
    r"^\s*(?:which|what)\s+([^?!.,;]{1,96}?)\s+(?:did|do|does|has|have|had|can|will|would)\b",
    re.I,
)
_QUANTITY = re.compile(
    r"\bhow (?:many|much)|\b(?:percentage|maximum|minimum)\b|多少|百分之", re.I
)
_TITLE = re.compile(r"\b(?:title|titled|entitled)\b|题名|标题", re.I)
_TITLE_IN_TEXT = re.compile(r'\b(?:title|titled|entitled)\b\s*[“"‘\']', re.I)
_TIME = re.compile(r"\bwhen\b|\bwhat date\b|何时|哪天", re.I)
_DATE = re.compile(
    r"\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+\d|\b(?:19|20)\d\d\b",
    re.I,
)


@lru_cache(maxsize=4096)
def sentence_spans(text: str) -> tuple[tuple[int, int], ...]:
    """Return Python string offsets; whitespace and typographic quotes are preserved."""
    spans = []
    start = 0
    for mark in _BOUNDARY.finditer(text):
        if (
            text[mark.start()] == "."
            and mark.end() < len(text)
            and _ABBREVIATION.search(text[: mark.start() + 1])
        ):
            continue
        while start < mark.end() and text[start].isspace():
            start += 1
        spans.append((start, mark.end()))
        start = mark.end()
    while start < len(text) and text[start].isspace():
        start += 1
    end = len(text.rstrip())
    if start < end:
        spans.append((start, end))
    return tuple(spans)


def select_excerpt(
    passages: Iterable[Passage],
    *,
    preferred_pid: str,
    query: str,
    terms: set[str],
    tokenize: Callable[[str], list[str]],
) -> dict | None:
    """Score sentences within retrieved passages only. Article ranking stays independent."""
    numeric = bool(_QUANTITY.search(query))
    dated = bool(_TIME.search(query))
    asks_title = bool(_TITLE.search(query))
    request = _OBJECT.search(query)
    # Qualifiers after a preposition can identify the field rather than
    # the answer (e.g. "what breakthrough in ..."). Keep the head phrase.
    head = re.split(r"\b(?:in|from|of|for|on|with)\b", request[1], maxsplit=1, flags=re.I)[0] if request else ""
    focus = tokenize(head)
    focus_terms = set(focus)
    pairs = set(zip(focus, focus[1:]))
    top = None
    best_key = None
    for passage in passages:
        for start, end in sentence_spans(passage.text):
            text = passage.text[start:end]
            words = tokenize(text)
            matches = terms.intersection(words)
            overlap = len(matches)
            if not overlap:
                continue
            form = int(numeric and bool(re.search(r"\d", text))) + int(
                dated and bool(_DATE.search(text))
            )
            named_title = asks_title and bool(_TITLE_IN_TEXT.search(text))
            # Reward a complete object or a distinctive adjacent phrase.
            # Give surrounding names, dates and publication venues less
            # influence in this construction. Keep keyword queries intact.
            bonus = 0
            if len(focus_terms) >= 2:
                overlap -= int("s" in matches)  # English possessive
                adjacent = any(pair in pairs for pair in zip(words, words[1:]))
                bonus = (
                    len(focus_terms & matches)
                    + 3 * int(adjacent)
                    + 2 * int(focus_terms <= matches)
                )
            key = (
                named_title,
                overlap + 2 * form + bonus,
                overlap,
                passage.passage_id == preferred_pid,
                -passage.ordinal,
                -start,
            )
            if best_key is None or key > best_key:
                best_key = key
                top = {
                    "passage_id": passage.passage_id,
                    "start": start,
                    "end": end,
                    "text": text,
                }
    return top


_FEE_QUERY = re.compile(
    r"\b(?:fees?|tuition|ticket price|admission price)\b|学费|票价|报名费", re.I
)
_FEE_SOURCE = re.compile(
    r"\b(?:fees?|tuition|fare|waived?|free of charge|yuan|dollars?|RMB|CNY|USD)\b|[$¥£€]",
    re.I,
)
_NAMED_AWARD = re.compile(
    r"\b([A-Z][a-zA-Z-]+) (?:Prize|Medal|Cup|Scholarship|Fellowship)\b"
)


def missing_fact_anchor(query: str, texts: Iterable[str]) -> bool:
    """Narrow abstention rules for explicitly named honours or fees in Ask.

    A match only permits showing extracts. It does not certify an answer.
    """
    context = " ".join(texts)
    if _FEE_QUERY.search(query) and not _FEE_SOURCE.search(context):
        return True
    award = _NAMED_AWARD.search(query)
    if award and award[1].lower() not in {"the", "which", "what", "this", "that"}:
        return not re.search(r"\b" + re.escape(award[1]) + r"\b", context, re.I)
    return False
