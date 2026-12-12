"""Start the classroom server from a source ZIP without modifying its frozen DB."""

import argparse
import hashlib
import os
import platform
import shutil
import subprocess
import sys
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOCAL = ROOT / ".scut-local"


def setup():
    runtime = LOCAL / "runtime"
    python = runtime / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    wheelhouse = ROOT / "wheels"
    offline = wheelhouse.is_dir() and os.name == "nt"
    if offline and (
        sys.version_info[:2] != (3, 12)
        or platform.machine().lower() not in ("amd64", "x86_64")
        or sys.maxsize <= 2**32
    ):
        raise SystemExit("This offline pack requires x64 Python 3.12 on Windows.")

    requirements = ROOT / ("windows.lock" if offline else "requirements.txt")
    digest = hashlib.sha256(requirements.read_bytes()).hexdigest()
    stamp = runtime / "installed.sha256"
    if not python.exists() or not stamp.exists() or stamp.read_text().strip() != digest:
        venv.create(runtime, with_pip=True)
        pip = [str(python), "-m", "pip", "--disable-pip-version-check"]
        options = (
            ["--no-index", "--find-links", str(wheelhouse), "--require-hashes"]
            if offline
            else []
        )
        subprocess.run([*pip, "install", *options, "-r", str(requirements)], check=True)
        subprocess.run([*pip, "check"], check=True)
        stamp.write_text(digest, encoding="ascii")
    return python


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument(
        "--check", action="store_true", help="Replay the HTML snapshots and exit"
    )
    args = parser.parse_args()
    if sys.version_info < (3, 10):  # noqa: UP036 - executed before installation
        raise SystemExit("Use Python 3.10 or newer. Python 3.12 is recommended.")
    LOCAL.mkdir(exist_ok=True)
    python = setup()
    env = dict(os.environ, PYTHONPATH=str(ROOT / "src"), PYTHONUTF8="1")
    if args.check:
        command = ["reports/course/demo.py"]
    else:
        db = LOCAL / "classroom.db"
        if not db.exists():
            shutil.copyfile(ROOT / "data/processed/scut_insight.db", db)
        env["SCUT_DB_PATH"] = str(db)
        command = [
            "-m",
            "scut_insight.cli",
            "serve",
            "--host",
            "127.0.0.1",
            "--port",
            str(args.port),
        ]
        print(
            f"Open http://127.0.0.1:{args.port}/ after Uvicorn starts. Press Ctrl+C to stop.",
            flush=True,
        )
    return subprocess.call([str(python), *command], cwd=ROOT, env=env)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
