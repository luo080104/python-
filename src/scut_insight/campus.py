"""Query planning and evidence checks shared by the live and offline readers.

The companion implementation lives in fusion/src/core/query.mjs. Both consume
campus_rules.json. Neither modifies the frozen ranker, articles or benchmarks.
"""

from __future__ import annotations

import json
import math
import re
import unicodedata
from pathlib import Path

from .excerpts import sentence_spans

SPEC = json.loads(Path(__file__).with_name("campus_rules.json").read_text(encoding="utf-8"))
FLAGS = re.I | re.ASCII  # Match JavaScript word boundaries in mixed Chinese/English.
PATTERNS = {k: re.compile(v, FLAGS) for k, v in SPEC.items() if isinstance(v, str)}
PHRASES = [(re.compile(a, FLAGS), re.compile(b, FLAGS), label) for a, b, label in SPEC["campusPhrases"]]
EVENTS = [(re.compile(a, FLAGS), re.compile(b, FLAGS)) for a, b in SPEC["events"]]
ROLES = [
    (key, re.compile(a, FLAGS), re.compile(r"\b\d[\d,]* " + unit + r"\b", FLAGS), label)
    for key, a, unit, label in SPEC["roles"]
]
QUANTITIES = [
    [r"^(?=.*(?:" + SPEC["count"] + r"))(?=.*(?:" + subject + "))", proof, name]
    for subject, proof, name in SPEC["quantities"]
]
NOTICE = ("evidence_notice", "evidence_reason", "evidence_message")


def alternatives(q):
    """Quoted 'or' stays literal. Evaluate each alternative with the same filters."""
    parts, start = [], 0
    for token in PATTERNS["operator"].finditer(q):
        if not token[1]:
            continue
        part = q[start : token.start()].strip()
        if part:
            parts.append(part)
        start = token.end()
    if not parts or not q[start:].strip():
        return [q]
    return list(dict.fromkeys([*parts, q[start:].strip()]))


def normalize(q):
    if re.fullmatch(r'(?:"[^"]*"|“[^”]*”)', q.strip()):
        return q
    q = " ".join(unicodedata.normalize("NFKC", q).split())
    summer = re.search(r"暑期学校|暑校|暑假学校|夏季学校|\bsummer school\b", q, FLAGS)
    audience = re.search(r"\bhow many\b|多少|几人|人数", q, FLAGS)
    replacements = [
        ("留学生", "国际学生"),
        ("外籍教师|外教", "国际教师"),
        ("入学典礼|开学典礼", "开幕" if summer else "开学典礼"),
        ("夏季学校", "暑期学校"),
        ("什么时候|哪一天|几月几[日号]", "哪天"),
        ("收看", "观看"),
        (r"(多少人|几人|几位)(?:在线|在网上|在网上直播平台)?看", r"\1观看"),
        (r"\b(?:watch(?:ed|ing)?|view(?:ed|ing))\b", "观看" if audience else r"\g<0>"),
        (r"\bhow many\b", "多少"),
        (r"\bwhen\b", "何时"),
        (r"\bwhere(?= did .{1,80} stay\b)", "酒店"),
        (r"\bwhere\b", "哪里"),
        (r"\bwomen['’]s doubles\b", "女双"),
        (r"\bmen['’]s doubles\b", "男双"),
        (r"([a-z0-9])['’]s\b", r"\1"),
        (r"\bchoir\b", "choir 合唱团"),
    ]
    for pattern, replacement in replacements:
        q = re.sub(pattern, replacement, q, flags=FLAGS)
    return q


def edition(q):
    words = SPEC["ordinals"]
    if EVENTS[0][0].search(q):
        event = r"cultur(?:e|al) festival"
    elif EVENTS[1][0].search(q):
        event = "summer school"
    else:
        return None
    zh = re.search(
        r"第\s*([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九]|\d{1,3})\s*届", q
    )
    en = re.search(
        r"\b(?:(\d{1,3})(?:st|nd|rd|th)|("
        + "|".join(words)
        + r"))(?= (?:international |global )?"
        + event
        + r"\b)",
        q,
        FLAGS,
    )
    if not (zh or en):
        return None
    token = (zh or en)[1]
    digits = "零一二三四五六七八九"
    if not token:
        n = words.index(en[2].lower()) + 1
    elif token.isdigit():
        n = int(token)
    elif "十" in token:
        tens, units = token.split("十")
        n = 10 * digits.index(tens or "一") + digits.index(units or "零")
    else:
        n = digits.index(token)
    ordinal = str(n) + "(?:st|nd|rd|th)" + ("|" + words[n - 1] if 0 < n <= len(words) else "")
    proof = r"\b(?:" + ordinal + r") (?:year, [\w ]{0,24})?(?:international |global )?" + event + r"\b"
    return re.compile(proof, FLAGS), (zh or en)[0]


def restrict(found, q, texts, intent):
    required = [(proof, name) for trigger, proof, name in PHRASES if trigger.search(q)]
    if not required:
        return
    if specific := edition(q):
        required.append(specific)
    years = re.findall(r"\b(?:19|20)\d\d\b", q, FLAGS)
    if len(years) == 1:
        required.append((re.compile(r"\b" + years[0] + r"\b", FLAGS), years[0] + "（发布日期或原文）"))
    found["parsed"]["required"] = [label for _, label in required]
    rows = [row for row in found["results"] if all(p.search(texts[row["article_id"]]) for p, _ in required)]
    found["results"] = rows
    for number, row in enumerate(rows, 1):
        row["rank"] = number
    if not rows:
        found["status"] = "empty"
        found.pop("evidence_notice", None)
    elif not any(row["best"] for row in rows):
        found["status"] = "no_reliable_evidence"
    elif intent and not found.get("evidence_notice"):
        if not any(intent[1].search((r["excerpt"] or {}).get("text", "")) for r in rows):
            found["evidence_notice"] = "missing_action"


def merge(branches):
    """Relative scores are comparable across alternatives. Keep the best intact row."""
    selected = {}
    result = {
        k: branches[0][k] for k in ("method", "granularity", "title_weight", "corpus_version", "cutoff")
    }
    own = list(dict.fromkeys(t for b in branches for t in b["parsed"]["own"]))
    added = list(dict.fromkeys(t for b in branches for t in b["parsed"]["added"] if t not in own))
    result["parsed"] = {
        "alternatives": [b["query"] for b in branches],
        "own": own,
        "added": added,
        "terms": own + added,
        "recency": any(b["parsed"]["recency"] for b in branches),
        "research_overview": any(b["parsed"]["research_overview"] for b in branches),
    }
    for b in branches:
        for row in b["results"]:
            aid = row["article_id"]
            score = math.floor(row["score"] * 1e6 / (b["results"][0]["score"] or 1) + 0.5) / 1e6
            if aid in selected and selected[aid]["score"] >= score:
                continue
            item = dict(row, score=score, matched_query=b["query"])
            if b["parsed"].get("phrase"):
                item["matched_phrase"] = b["parsed"]["phrase"]
            selected[aid] = item
    rows = sorted(selected.values(), key=lambda r: (-r["score"], r["rank"]))
    for rank, row in enumerate(rows, 1):
        row["rank"] = rank
    result["results"] = rows
    result["status"] = (
        "empty" if not rows else "ok" if any(r["best"] for r in rows) else "no_reliable_evidence"
    )
    if rows:
        result.update({k: rows[0][k] for k in NOTICE if k in rows[0]})
    return result


def attendance_scope(q):
    if not PATTERNS["count"].search(q) or re.search(
        r"几个校区|多少个?校区|几个国家|多少个?国家|\b(?:countries|campuses)\b", q, FLAGS
    ):
        return None
    event = next((b for a, b in EVENTS if a.search(q)), None)
    if not event:
        return None
    combined = re.search(r"师生|老师和学生|教师和学生|\b(?:teachers?|faculty) and students?\b", q, FLAGS)
    role = None if combined else next((r for r in ROLES if r[1].search(q)), None)
    onsite, online = (bool(PATTERNS[key].search(q)) for key in ("person", "remote"))
    mode = None if onsite == online else "onsite" if onsite else "online"
    return (event, role, mode) if role or mode else None


def supports(text, role, mode):
    if PATTERNS["institution"].search(text) or not PATTERNS["attendance"].search(text):
        return False
    unit = (
        role[2]
        if role
        else re.compile(r"\b\d[\d,]* (?:people|participants?|attendees?|students?|freshmen|guests?)\b", FLAGS)
    )
    for hit in unit.finditer(text):
        end = hit.end()
        if re.match(r"(?:19|20)\d\d ", hit[0]) and re.search(
            r"\b(?:opening|ceremony|class|cohort)\b", text[end : end + 24], FLAGS
        ):
            continue
        if PATTERNS["joint"].match(text[end:]):
            continue
        if not mode:
            return True
        tail = re.split(r"\b\d[\d,]*\b|[,;]|\band\b(?=\s+\d)", text[end:], maxsplit=1, flags=FLAGS)[0]
        before = re.split(r"[,;]|\band\b", text[: hit.start()], flags=FLAGS)[-1]
        here, remote = (bool(PATTERNS[k].search(before + " " + tail)) for k in ("person", "remote"))
        if here != remote and here == (mode == "onsite"):
            return True
    return False


def warn(row, reason, label=""):
    row["evidence_notice"] = (
        reason if reason in {"views_not_people", "people_not_views"} else "missing_action"
    )
    row["evidence_reason"] = reason
    row["evidence_message"] = SPEC["notices"][reason].replace("{role}", label)


def update_quote(row, quote, article):
    if quote:
        row["excerpt"] = quote
        row["best"] = quote["passage_id"]
        evidence = {*row["evidence"], row["best"]}
        row["evidence"] = [p.passage_id for p in article.passages if p.passage_id in evidence]


def check_attendance(row, article, scope):
    event, role, mode = scope
    pool = [
        {"passage_id": p.passage_id, "start": start, "end": end, "text": p.text[start:end]}
        for p in article.passages
        for start, end in sentence_spans(p.text)
    ]
    related = [
        s
        for s in pool
        if event.search(article.title) or event.search(s["text"]) or s["passage_id"] in row["evidence"]
    ]
    for sentence in related:
        if supports(sentence["text"], role, mode):
            update_quote(row, sentence, article)
            return True
    institutional = (
        role
        and role[0] == "international_students"
        and any(PATTERNS["institution"].search(s["text"]) and role[2].search(s["text"]) for s in pool)
    )
    warn(row, "event_subgroup" if institutional else mode or "subgroup", role[3] if role else "")
    relevant = [s for s in related if not PATTERNS["institution"].search(s["text"])]
    anchor = [s for s in relevant if event.search(s["text"])]
    totals = re.compile(
        r"\d[\d,]* (?:students?|teachers?|guests?|freshmen |undergraduate|participants?)\b", FLAGS
    )
    if relevant:
        context = next((s for s in anchor if not totals.search(s["text"])), (anchor or relevant)[0])
        update_quote(row, context, article)
    return False


def check_counts(found, original, normalized, by_id):
    q = unicodedata.normalize("NFKC", original)
    scope = attendance_scope(normalized)
    for row in found["results"]:
        supported = False
        if found.get("intent") == "直播观看量":
            text = (row["excerpt"] or {}).get("text", "")
            plays, people = (PATTERNS[k].search(q) for k in ("audiencePlays", "audiencePeople"))
            views, viewers = (PATTERNS[k].search(text) for k in ("view", "viewer"))
            if views and not viewers and (people or (not plays and re.search(r"\bhow many\b", q, FLAGS))):
                warn(row, "views_not_people")
            elif viewers and not views and plays and not people:
                warn(row, "people_not_views")
            elif not viewers and not views:
                row["evidence_notice"] = "missing_action"
            else:
                subject = re.sub(r"新生开学典礼|\bfreshm[ae]n opening ceremony\b", "", normalized, flags=FLAGS)
                role = next((r for r in ROLES if r[1].search(subject)), None)
                if role and not role[2].search(text):
                    warn(row, "subgroup", role[3])
        elif scope:
            supported = check_attendance(row, by_id[row["article_id"]], scope)
        if row["rank"] == 1:
            if supported and found.get("evidence_notice") == "missing_action":
                del found["evidence_notice"]
            if row.get("evidence_notice"):
                found.update({k: row[k] for k in NOTICE if k in row})
            elif found.get("evidence_notice"):
                row.update({k: found[k] for k in NOTICE if k in found})
