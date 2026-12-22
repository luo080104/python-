"""HTML cleaning, paragraph segmentation, date parsing, topic classification, and keyword extraction.

Includes an explicit BeautifulSoup vs Trafilatura comparator for engineering evaluation.
"""

from __future__ import annotations

import hashlib
import re
from collections import Counter
from typing import Any
from urllib.parse import urlparse, urlunparse

import trafilatura
from bs4 import BeautifulSoup

from .config import PARSER_VERSION, VALID_TOPICS
from .models import Article, Passage

# Chinese month names observed in SCUT English News list pages (e.g. "十二月 04, 2026")
CN_MONTHS: dict[str, int] = {
    "一月": 1,
    "二月": 2,
    "三月": 3,
    "四月": 4,
    "五月": 5,
    "六月": 6,
    "七月": 7,
    "八月": 8,
    "九月": 9,
    "十月": 10,
    "十一月": 11,
    "十二月": 12,
}

EN_MONTHS: dict[str, int] = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

BOILERPLATE_PATTERNS = (
    re.compile(r"381\s+Wushan\s+Road", re.I),
    re.compile(r"Higher\s+Education\s+Mega\s+Centre", re.I),
    re.compile(r"777\s+Xingye\s+Avenue", re.I),
    re.compile(r"All\s+Rights\s+Reserved", re.I),
    re.compile(r"粤ICP备", re.I),
    re.compile(r"sieinfo@scut\.edu\.cn", re.I),
    re.compile(r"^\+86-20-\d+"),
    re.compile(r"^(?:Source|Edited|Translated|Reviewed|Photo|Author)\s*:", re.I),
)

# Transparent rule-based primary topic classification (mutually exclusive 1-of-4)
TOPIC_RULES: dict[str, list[tuple[str, float]]] = {
    "科研进展": [
        (r"\bpublished in (?:nature|science|cell|pnas|lancet|joule|advanced materials)\b", 5.0),
        (r"\b(?:research paper|breakthrough|research team|scientific|laboratory|journal)\b", 2.5),
        (r"\b(?:catalyst|battery|aerosol|nitrogen|material|polymer|quantum|photovoltaic|algorithm|robot|sensor|ai model|gene|protein|concrete|carbon|co2|co₂)\b", 2.0),
        (r"\b(?:research achievement|nature index|highly cited|scholars|patent|innovation|academician|award|prize|conference on)\b", 2.2),
        (r"\b(?:professor|researcher|research|study|experiment|technology|engineering)\b", 1.0),
    ],
    "国际合作": [
        (r"\b(?:delegation|rector|ambassador|consul|consulate|embassy|visit(?:s|ed)? scut|leads delegation)\b", 3.5),
        (r"\b(?:international cooperation|global partnership|partner universit|memorandum of understanding|mou|joint institute|joint programme|joint program|confucius institute)\b", 4.0),
        (r"\b(?:united nations|unu|apec|overseas|hong kong|macao|europe|italy|germany|singapore|uk|britain|france|australia|netherlands|poland|brazil|malaysia|japan|korea)\b", 2.2),
        (r"\b(?:global|international|world|exchange|collaboration|cooperation|bilateral|forum)\b", 1.3),
    ],
    "人才培养": [
        (r"\b(?:undergraduate|graduate|student|alumni|enrollment|admission|scholarship|fellowship|mentorship)\b", 2.0),
        (r"\b(?:speech competition|contest|championship|olympiad|hackathon|curriculum|teaching|talent development|elite engineers|education|graduation|commencement|summer school|course)\b", 3.0),
        (r"\b(?:training|faculty|school of|college|doctoral|master['’]s|phd|postdoctoral)\b", 1.2),
    ],
    "校园活动": [
        (r"\b(?:culture festival|choir|concert|performing arts|exhibition|sports|marathon|games|fisu|donate|volunteer|ceremony|celebration|anniversary|campus life|campus)\b", 3.5),
        (r"\b(?:festival|art|music|performance|gala|community|museum|library|symphony|student club)\b", 2.5),
    ],
}

# Curated normalized English keyword phrases (consistent spelling so Atlas hubs group cleanly!)
CURATED_KEYWORDS: list[tuple[str, str]] = [
    (r"\b(?:artificial intelligence|ai network|ai model|machine learning|deep learning|large language)\b", "artificial intelligence"),
    (r"\b(?:international cooperation|global cooperation|bilateral cooperation|international collaboration)\b", "international cooperation"),
    (r"\b(?:joint programme|joint program|joint institute|joint establishment|jointly establishing)\b", "joint programme"),
    (r"\b(?:student exchange|exchange program|overseas program|visiting student|summer school)\b", "student exchange"),
    (r"\b(?:talent development|elite engineers|engineering education|higher education)\b", "engineering education"),
    (r"\b(?:nature|science|cell)\b.{0,40}\b(?:published|journal|paper)\b|\bpublished in (?:nature|science|cell)\b", "top journal publication"),
    (r"\b(?:materials?|polymer|coating|ceramic|alloy|nanomaterial|semiconductor)\b", "materials science"),
    (r"\b(?:energy|battery|solar|photovoltaic|hydrogen|fuel cell|power|grid|carbon|co2|co₂)\b", "clean energy"),
    (r"\b(?:marine|ocean|aerosol|nitrogen|environment|climate|sustainable|ecology|green)\b", "environment & climate"),
    (r"\b(?:robot|robotics|autonomous|intelligent manufacturing|mechanical engineering|automation)\b", "robotics & manufacturing"),
    (r"\b(?:biomedical|medicine|clinical|health|hospital|drug|cancer|protein|gene|cell)\b", "biomedicine"),
    (r"\b(?:ranking|ranks?\s+\d+|highly cited|global institutions|qs|times higher|esi)\b", "global rankings"),
    (r"\b(?:delegation|rector|president|chancellor|vice president|visited scut|visit to)\b", "university leadership"),
    (r"\b(?:hong kong|macao|greater bay area|gba|guangzhou international campus|gzic)\b", "Greater Bay Area"),
    (r"\b(?:culture festival|choir|art performance|concert|exhibition|heritage|music)\b", "arts & culture"),
    (r"\b(?:competition|contest|championship|gold medal|award|prize|fisu|sports)\b", "student awards"),
    (r"\b(?:conference|symposium|forum|summit|workshop|congress)\b", "academic forum"),
    (r"\b(?:united nations|unu|apec|unesco|world bank|confucius institute)\b", "global organizations"),
    (r"\b(?:architecture|civil engineering|concrete|bridge|urban|building)\b", "civil & architecture"),
    (r"\b(?:computer|digital|cyber|software|data|chip|microelectronics|computing)\b", "computing & digital"),
    (r"\b(?:food|agriculture|chemistry|chemical|catalys)\b", "chemistry & food"),
    (r"\b(?:graduation|commencement|freshmen|opening ceremony|anniversary)\b", "campus milestones"),
]


def normalize_whitespace(text: str) -> str:
    """Collapse internal whitespace while preserving Unicode characters like CO₂ and quotes."""
    text = text.replace("\u00a0", " ").replace("\u200b", "")
    return re.sub(r"\s+", " ", text).strip()


def normalize_for_search(text: str) -> str:
    """Lowercase and normalize chemical subscripts (CO₂ -> CO2) for retrieval indexing."""
    sub_map = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")
    s = normalize_whitespace(text).translate(sub_map)
    return s.lower()


def canonicalize_url(url: str | None) -> str | None:
    if not url:
        return None
    url = url.strip()
    if not url.startswith(("http://", "https://")):
        return None
    p = urlparse(url)
    scheme = "https" if p.hostname == "www.scut.edu.cn" else p.scheme
    path = re.sub(r"/{2,}", "/", p.path)
    return urlunparse((scheme, p.netloc.lower(), path, p.params, p.query, ""))


def make_article_id(canonical_url: str | None, title: str) -> str:
    if canonical_url:
        m = re.search(r"/(c\d+a\d+)/page\.htm", canonical_url)
        if m:
            return m.group(1)
        return "art_" + hashlib.sha1(canonical_url.encode("utf-8")).hexdigest()[:10]
    norm = normalize_for_search(title)
    return "local_" + hashlib.sha1(norm.encode("utf-8")).hexdigest()[:10]


def _valid_iso_date(year: int, month: int, day: int) -> str | None:
    """Validate against the real Gregorian calendar (rejects invalid dates like Feb 31)."""
    from datetime import date

    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return None


def parse_date_string(raw: str | None) -> str | None:
    """Parse Chinese month ('十二月 04, 2026'), Chinese numeric ('2026年12月04日'), English, or ISO dates."""
    if not raw:
        return None
    s = normalize_whitespace(raw)

    # 1. ISO / numeric YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD, or YYYY年MM月DD日
    m = re.search(
        r"(?<!\d)(20\d{2})[-/\.年]\s*(\d{1,2})[-/\.月]\s*(\d{1,2})(?:\s*日)?(?=\D|$)", s
    )
    if m:
        return _valid_iso_date(int(m.group(1)), int(m.group(2)), int(m.group(3)))

    # 2. Chinese month: "十二月 04, 2026"
    for cn_name, mo in sorted(CN_MONTHS.items(), key=lambda x: -len(x[0])):
        m = re.search(rf"{cn_name}\s*(\d{{1,2}})\s*,?\s*(20\d{{2}})(?=\D|$)", s)
        if m:
            return _valid_iso_date(int(m.group(2)), mo, int(m.group(1)))

    # 3. English month: "December 04, 2026" or "04 Dec 2026"
    m = re.search(
        r"\b([A-Za-z]{3,9})\.?\s+(\d{1,2})\s*,?\s*(20\d{2})\b", s
    )
    if m:
        mo = EN_MONTHS.get(m.group(1).lower())
        if mo:
            return _valid_iso_date(int(m.group(3)), mo, int(m.group(2)))

    m = re.search(
        r"\b(\d{1,2})\s+([A-Za-z]{3,9})\.?\s*,?\s*(20\d{2})\b", s
    )
    if m:
        mo = EN_MONTHS.get(m.group(2).lower())
        if mo:
            return _valid_iso_date(int(m.group(3)), mo, int(m.group(1)))

    return None


def extract_url_from_html(html: str, soup: BeautifulSoup) -> str | None:
    """Recover original URL from Chrome/Edge Ctrl+S header or canonical/og:url tags."""
    # Chrome/Edge "Save Page As" comment: <!-- saved from url=(0055)https://... -->
    m = re.search(r"<!--\s*saved from url=\(\d+\)(https?://[^\s>]+)\s*-->", html, re.I)
    if m:
        return canonicalize_url(m.group(1))
    canon = soup.find("link", rel=lambda r: r and "canonical" in r)
    if canon and canon.get("href"):
        return canonicalize_url(canon["href"])
    og = soup.find("meta", property="og:url")
    if og and og.get("content"):
        return canonicalize_url(og["content"])
    return None


def extract_date_from_html(soup: BeautifulSoup) -> tuple[str | None, str | None, str]:
    """Extract publication date from HTML if explicitly present; never fabricate."""
    for sel in (".news_meta", ".arti_update", ".arti-time", ".pubdate", "time"):
        el = soup.select_one(sel)
        if el:
            raw = normalize_whitespace(el.get_text(" ", strip=True))
            parsed = parse_date_string(raw) or parse_date_string(el.get("datetime"))
            if parsed:
                return parsed, raw, "html_element"

    for attr_name, attr_val in (
        ("name", "PubDate"),
        ("name", "publishdate"),
        ("property", "article:published_time"),
        ("name", "date"),
    ):
        tag = soup.find("meta", attrs={attr_name: re.compile(f"^{attr_val}$", re.I)})
        if tag and tag.get("content"):
            raw = tag["content"].strip()
            parsed = parse_date_string(raw)
            if parsed:
                return parsed, raw, "html_meta"

    return None, None, "missing"


def is_boilerplate(text: str) -> bool:
    if len(text) < 20:
        return True
    for pat in BOILERPLATE_PATTERNS:
        if pat.search(text):
            return True
    # Drop lines that are purely non-Latin navigation/punctuation
    if not re.search(r"[A-Za-z]{2,}", text):
        return True
    return False


def extract_title(soup: BeautifulSoup, fallback_title: str | None = None) -> str:
    for sel in (".view-title", ".arti_title", ".article-title", "article h1", "main h1", "h1"):
        el = soup.select_one(sel)
        if el:
            t = normalize_whitespace(el.get_text(" ", strip=True))
            if t and t.lower() not in ("news", "scut", "job description"):
                return t
    if soup.title:
        t = normalize_whitespace(soup.title.get_text(" ", strip=True))
        t = re.sub(r"\s*[-|–]\s*South China University of Technology.*$", "", t, flags=re.I)
        if t and t.lower() != "news":
            return t
    return normalize_whitespace(fallback_title or "")


BLOCK_TAGS = ("p", "div", "li", "blockquote", "section")
PARAGRAPH_BREAK = "\u2029"


def extract_paragraphs_bs4(soup: BeautifulSoup) -> list[str]:
    """Extract paragraphs in DOM order, keeping inline text and nested block boundaries."""
    work = BeautifulSoup(str(soup), "lxml")
    for tag in work(["script", "style", "noscript", "iframe", "nav", "footer", "header"]):
        tag.decompose()

    container = (
        work.select_one(".wp_articlecontent")
        or work.select_one(".v_news_content")
        or work.select_one("article")
        or work.select_one("main")
        or work.body
    )
    if container is None:
        return []

    # Generic article/body fallbacks may also contain the headline and byline.
    for meta in container.select(
        "h1, .view-title, .arti_title, .article-title, .news_meta, .arti_update, .arti-time, .pubdate"
    ):
        meta.replace_with(PARAGRAPH_BREAK)

    # A publication date in front of the first paragraph is metadata. Dates
    # within a sentence (including <p>On <time>…</time>, …</p>) are evidence.
    def neighbor(siblings):
        return next((item for item in siblings if not isinstance(item, str) or item.strip()), None)

    for stamp in container.find_all("time"):
        raw = normalize_whitespace(stamp.get_text(" ", strip=True))
        if not (parse_date_string(raw) or parse_date_string(stamp.get("datetime"))):
            continue
        before = neighbor(stamp.previous_siblings)
        after = neighbor(stamp.next_siblings)
        isolated = (before is None or getattr(before, "name", None) in BLOCK_TAGS) and (
            after is None or getattr(after, "name", None) in BLOCK_TAGS
        )
        if isolated or re.match(r"^(?:published|posted|updated)\b", raw, re.I):
            stamp.replace_with(PARAGRAPH_BREAK)

    for br in container.find_all("br"):
        following = neighbor(br.next_siblings)
        br.replace_with(PARAGRAPH_BREAK if getattr(following, "name", None) == "br" else " ")

    # Mark both edges so <div>lead<p>middle</p>tail</div> yields three runs.
    # A single text traversal keeps 33<sup>rd</sup> intact without repeating children.
    for block in container.find_all(BLOCK_TAGS):
        block.insert(0, PARAGRAPH_BREAK)
        block.append(PARAGRAPH_BREAK)

    # Deduplicate identical paragraphs while preserving DOM order
    deduped: list[str] = []
    seen: set[str] = set()
    for raw in container.get_text("", strip=False).split(PARAGRAPH_BREAK):
        p = normalize_whitespace(raw)
        if not p or is_boilerplate(p):
            continue
        key = p.lower()
        if key not in seen:
            seen.add(key)
            deduped.append(p)
    return deduped


def classify_topic(title: str, paragraphs: list[str]) -> tuple[str, str]:
    """Assign exactly one primary topic in VALID_TOPICS via transparent rule weights."""
    title_l = title.lower()
    body_l = " ".join(paragraphs).lower()
    scores: dict[str, float] = {t: 0.0 for t in VALID_TOPICS}

    for topic, rules in TOPIC_RULES.items():
        for pattern, weight in rules:
            if re.search(pattern, title_l, re.I):
                scores[topic] += weight * 2.0
            matches = re.findall(pattern, body_l, re.I)
            if matches:
                scores[topic] += weight * min(len(matches), 3)

    best_topic = max(VALID_TOPICS, key=lambda t: (scores[t], -VALID_TOPICS.index(t)))
    if scores[best_topic] <= 0.0:
        return "校园活动", "rule-default"
    return best_topic, "rule"


def extract_keywords(title: str, paragraphs: list[str], max_keywords: int = 3) -> tuple[list[str], str]:
    """Extract 2–4 clean, consistent English keywords for Atlas navigation & metadata."""
    full_text = f"{title}. " + " ".join(paragraphs)
    scored: list[tuple[float, str]] = []

    for pattern, label in CURATED_KEYWORDS:
        in_title = bool(re.search(pattern, title, re.I))
        hits = len(re.findall(pattern, full_text, re.I))
        if hits > 0:
            score = hits + (3.0 if in_title else 0.0)
            scored.append((score, label))

    scored.sort(key=lambda x: (-x[0], x[1]))
    chosen: list[str] = [label for _, label in scored[:max_keywords]]

    if len(chosen) < 2:
        # Fallback: extract salient multi-char title/body content words
        stop = {
            "scut", "south", "china", "university", "technology", "school",
            "held", "with", "from", "that", "this", "their", "have", "been",
            "were", "will", "more", "into", "about", "after", "over", "between",
            "during", "through", "recent", "recently", "november", "december",
            "october", "september", "august", "july", "june", "april", "march",
            "guangzhou", "chinese", "national", "first", "second", "third",
        }
        tokens = re.findall(r"\b[a-z]{4,}\b", full_text.lower())
        counts = Counter(t for t in tokens if t not in stop)
        for word, _ in counts.most_common(10):
            if word not in chosen and not any(word in c.lower() for c in chosen):
                chosen.append(word)
            if len(chosen) >= 2:
                break

    source = "rule" if len(scored) >= 2 else "rule+freq"
    return chosen[:max_keywords], source


def build_brief(paragraphs: list[str], list_brief: str | None = None, max_chars: int = 180) -> str:
    """Create a concise, factual brief directly from the lead sentence (never fabricated)."""
    source = paragraphs[0] if paragraphs else (list_brief or "")
    source = normalize_whitespace(source)
    if not source:
        return ""
    # Take first sentence if reasonable length
    m = re.match(r"^(.+?[.!?])(?:\s+|$)", source)
    if m and 40 <= len(m.group(1)) <= max_chars + 40:
        return m.group(1)
    if len(source) <= max_chars:
        return source
    return source[: max_chars - 1].rsplit(" ", 1)[0] + "…"


def parse_article_html(
    html: str,
    *,
    source_url: str | None = None,
    list_title: str | None = None,
    list_date_raw: str | None = None,
    list_brief: str | None = None,
    fetched_at: str = "",
    raw_html_path: str | None = None,
    body_version: int = 1,
) -> Article:
    """Parse raw HTML into a cleaned, versioned Article with Passage list.

    Raises ValueError with an actionable Chinese reason if title or body is missing.
    """
    if not html or not html.strip():
        raise ValueError("文件内容为空")
    if "<html" not in html.lower() and "<body" not in html.lower() and "<p" not in html.lower():
        raise ValueError("文件不是有效的 HTML 文档")

    soup = BeautifulSoup(html, "lxml")

    title = extract_title(soup, fallback_title=list_title)
    if not title:
        raise ValueError("未提取到有效文章标题")

    paragraphs = extract_paragraphs_bs4(soup)
    if not paragraphs:
        raise ValueError("正文为空（未提取到有效英文段落，可能是图集页或动态脚本页）")

    # Resolve canonical URL
    resolved_url = canonicalize_url(source_url) or extract_url_from_html(html, soup)
    article_id = make_article_id(resolved_url, title)

    # Resolve publication date (list_meta > html element/meta > missing; NEVER fetched_at)
    pub_date: str | None = None
    pub_raw: str | None = None
    date_source = "missing"
    if list_date_raw:
        parsed_list = parse_date_string(list_date_raw)
        if parsed_list:
            pub_date, pub_raw, date_source = parsed_list, list_date_raw, "list_meta"
    if not pub_date:
        pub_date, pub_raw, date_source = extract_date_from_html(soup)

    body_joined = "\n\n".join(paragraphs)
    content_hash = hashlib.sha256(body_joined.encode("utf-8")).hexdigest()[:16]

    passages = [
        Passage(
            passage_id=f"{article_id}-v{body_version}-p{idx}",
            ordinal=idx,
            text=p_text,
            normalized_text=normalize_for_search(p_text),
        )
        for idx, p_text in enumerate(paragraphs, 1)
    ]

    topic, topic_source = classify_topic(title, paragraphs)
    keywords, keyword_source = extract_keywords(title, paragraphs)
    brief = build_brief(paragraphs, list_brief=list_brief)

    return Article(
        article_id=article_id,
        title=title,
        publication_date=pub_date,
        publication_date_raw=pub_raw,
        date_source=date_source,
        source_url=resolved_url,
        canonical_url=resolved_url,
        topic=topic,
        topic_source=topic_source,
        brief=brief,
        keywords=keywords,
        keyword_source=keyword_source,
        passages=passages,
        body_version=body_version,
        content_hash=content_hash,
        parser_version=PARSER_VERSION,
        fetched_at=fetched_at,
        status="indexed",
        raw_html_path=raw_html_path,
    )


def compare_extractors(html: str) -> dict[str, Any]:
    """Compare our BeautifulSoup SCUT cleaner against Trafilatura on the same HTML."""
    soup = BeautifulSoup(html, "lxml")
    bs4_paras = extract_paragraphs_bs4(soup)
    traf_text = trafilatura.extract(html, include_comments=False, include_tables=False) or ""
    traf_lines = [normalize_whitespace(x) for x in traf_text.splitlines() if normalize_whitespace(x)]

    def count_footer_leaks(lines: list[str]) -> int:
        leaks = 0
        for ln in lines:
            if any(p.search(ln) for p in BOILERPLATE_PATTERNS[:7]):
                leaks += 1
        return leaks

    return {
        "bs4": {
            "paragraphs": len(bs4_paras),
            "chars": sum(len(p) for p in bs4_paras),
            "footer_leak_lines": count_footer_leaks(bs4_paras),
        },
        "trafilatura": {
            "lines": len(traf_lines),
            "chars": sum(len(p) for p in traf_lines),
            "footer_leak_lines": count_footer_leaks(traf_lines),
        },
    }
