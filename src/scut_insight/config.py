"""Path and runtime configuration (cross-platform Linux & Windows safe)."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# Resolve project root relative to this file: src/scut_insight/config.py -> repo root
PROJECT_ROOT: Path = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env", override=False)

DATA_DIR: Path = PROJECT_ROOT / "data"
RAW_DIR: Path = DATA_DIR / "raw"
SAMPLES_DIR: Path = DATA_DIR / "samples"
PROCESSED_DIR: Path = DATA_DIR / "processed"
FRONTEND_DIR: Path = PROJECT_ROOT / "frontend"
BENCHMARKS_DIR: Path = PROJECT_ROOT / "benchmarks"
REPORTS_DIR: Path = PROJECT_ROOT / "reports"

DEFAULT_DB_PATH: Path = Path(
    os.getenv("SCUT_DB_PATH") or (PROCESSED_DIR / "scut_insight.db")
)

SCUT_NEWS_BASE_URL = "https://www.scut.edu.cn/en/Newsw/"
SCUT_NEWS_LIST_URL = "https://www.scut.edu.cn/en/Newsw/list.htm"
ALLOWED_HOST = "www.scut.edu.cn"

USER_AGENT = (
    "SCUT-Insight-CourseProject/0.1 "
    "(Academic Information Processing course; polite low-rate fetch)"
)

DEEPSEEK_API_KEY: str = os.getenv("DEEPSEEK_API_KEY", "").strip()
DEEPSEEK_BASE_URL: str = os.getenv(
    "DEEPSEEK_BASE_URL", "https://api.deepseek.com/v1"
).strip()
DEEPSEEK_MODEL: str = os.getenv("DEEPSEEK_MODEL", "deepseek-chat").strip()

PARSER_VERSION = "bs4-scut-v1.1"

VALID_TOPICS = ("科研进展", "国际合作", "人才培养", "校园活动")
