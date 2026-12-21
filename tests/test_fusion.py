"""Rebuild the public static reader from a clean base without mutating the checkout."""

import shutil
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

import pytest


@pytest.mark.skipif(shutil.which("node") is None, reason="Fusion builds use node --check")
def test_fusion_static_and_offline_match(tmp_path: Path) -> None:
    source = Path(__file__).resolve().parents[1] / "fusion"
    for folder in ("src", "tools"):
        shutil.copytree(source / folder, tmp_path / folder)
    (tmp_path / "qa").mkdir()
    for name in ("check.py", "reference-hashes.json"):
        shutil.copy2(source / "qa" / name, tmp_path / "qa" / name)
    subprocess.run([sys.executable, "tools/offline.py"], check=True, cwd=tmp_path, timeout=60)
    with ZipFile(tmp_path / "release/SCUT-Insight-Fusion.zip") as archive:
        data = archive.read("SCUT-Insight-Fusion/SCUT-Insight-Fusion.html")
        assert data == (tmp_path / "release/SCUT-Insight-Fusion.html").read_bytes()
    html = (tmp_path / "build/site/index.html").read_text(encoding="utf-8")
    assert "daybreak" in html and "switchCampusView" in html
    assert "双篇对读" in html and "校区报道" in html
    assert "sunrise-btn" not in html
