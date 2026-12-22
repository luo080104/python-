"""1A: one-at-a-time downloads. No page parsing or corpus processing here."""

from __future__ import annotations

import math
import re
import time
from urllib.robotparser import RobotFileParser

import requests

from .config import ALLOWED_HOST, SCUT_NEWS_LIST_URL, USER_AGENT

ROBOTS_URL = f"https://{ALLOWED_HOST}/robots.txt"
NEWS_URL = re.compile(
    rf"https://{re.escape(ALLOWED_HOST)}/en/"
    r"(?:Newsw/list[0-9]*\.htm|[0-9]{4}/[0-9]{4}/c[0-9]+a[0-9]+/page\.htm)"
)
CHALLENGE = re.compile(
    r"<title\b[^>]*>[^<]*(?:captcha|access denied|verify you are human|"
    r"just a moment|security check|人机验证|安全验证|访问受限|验证码)"
    r"|<input\b[^>]*(?:name|id)=[\"']captcha|<form\b[^>]*challenge",
    re.I,
)


class StopBatch(RuntimeError):
    """The current run must not issue another request."""


def is_news_html(data: bytes, *, listing: bool) -> bool:
    """Reject error pages, login screens and cached challenges before reuse."""
    try:
        html = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return False
    marker = "post-news" if listing else "wp_articlecontent"
    return marker in html and not CHALLENGE.search(html)


class NewsDownloader:
    def __init__(self, session: requests.Session, delay_seconds: float):
        if not math.isfinite(delay_seconds) or delay_seconds < 0:
            raise ValueError("delay must be finite and non-negative")
        self.session = session
        self.delay = max(1.2, delay_seconds)
        self.policy = RobotFileParser()
        self.events: list[dict] = []
        self.stopped = False

    def _stop(self, reason):
        self.stopped = True
        raise StopBatch(reason)

    def _get(self, url):
        if self.stopped:
            raise StopBatch("Batch already stopped")
        if url != ROBOTS_URL:
            if not NEWS_URL.fullmatch(url):
                self._stop("Outside SCUT English News URL scope")
            if not self.policy.can_fetch(USER_AGENT, url):
                self._stop("Disallowed by robots.txt")
        if self.events:
            time.sleep(self.delay)
        event = {"url": url, "status_code": None}
        self.events.append(event)
        try:
            response = self.session.get(url, timeout=(10, 20), allow_redirects=False)
        except requests.RequestException as exc:
            self._stop(f"Request failed: {type(exc).__name__}")
        code = response.status_code
        event.update(status_code=code, bytes=len(response.content))
        if code in (403, 429):
            retry = response.headers.get("Retry-After")
            if retry:
                event["retry_after"] = retry
            self._stop(
                f"HTTP {code}, stop batch"
                + (f"; Retry-After: {retry}" if retry else "")
            )
        if code != 200:
            self._stop(f"HTTP {code}")
        return response

    def read_policy(self):
        response = self._get(ROBOTS_URL)
        text = response.content.decode("utf-8-sig", errors="replace").strip()
        if (
            not text
            or "<" in text
            or not re.search(r"(?im)^\s*(?:user-agent|allow|disallow)\s*:", text)
        ):
            self._stop("Missing or unrecognized robots.txt")
        lines = text.splitlines()
        # SCUT also serves bare Disallow entries without a User-agent group.
        if not re.search(r"(?im)^\s*user-agent\s*:", text):
            lines.insert(0, "User-agent: *")
        self.policy.parse(lines)
        rate = self.policy.request_rate(USER_AGENT)
        if rate and rate.requests > 0:
            self.delay = max(self.delay, rate.seconds / rate.requests)
        self.delay = max(self.delay, self.policy.crawl_delay(USER_AGENT) or 0)
        return {
            "url": ROBOTS_URL,
            "status_code": 200,
            "disallowed": re.findall(r"(?im)^\s*disallow:[ \t]*([^\r\n#]+)", text),
            "en_news_allowed": self.policy.can_fetch(USER_AGENT, SCUT_NEWS_LIST_URL),
            "delay_seconds": self.delay,
        }

    def download(self, url: str) -> bytes:
        response = self._get(url)
        mime = (
            response.headers.get("Content-Type", "").partition(";")[0].strip().lower()
        )
        if mime and mime not in {"text/html", "application/xhtml+xml"}:
            self._stop(f"Expected HTML, received {mime}")
        if not is_news_html(response.content, listing="/Newsw/" in url):
            self._stop("Challenge or unrecognized SCUT HTML")
        return response.content
