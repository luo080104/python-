"""Package the tested standalone HTML as a reproducible, Windows-friendly ZIP."""
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
RELEASE = ROOT / "release"
BASENAME = "SCUT-Insight-Fusion"
GUIDE = """SCUT Insight · 黄铜检索台 · 2.6.4

完整解压后，用允许本地 HTML 和 JavaScript 的新版 Edge、Chrome 或 Firefox 打开 SCUT-Insight-Fusion.html。
检索、原句核对和收藏均在浏览器内完成。只有访问校方原网页时才需要联网。

1. 保留默认问题，按回车或点黄铜大键。结果有 2 篇，第一篇的英文原句里写着 43 young singers。
2. 点原句旁的左右键切换同篇证据。点「核对原文」可以对照选中的存档片段。点「按主题找」可从主题进入相关报道。
3. 打开书院阅览室会自动日出。切换湖光和长桥会保留日出进度。
4. 如需静止界面，在页尾或手机菜单里开启「减少动效」。
5. 收藏保存在此浏览器中。移动文件、清理数据或换设备前，请在收藏页导出 JSON。

本版收录 117 篇华工英文新闻，文内收录日期截至 2026 年 12 月 4 日。
新闻版权归原作者及发布方所有。课程项目，非校方官方网站。

在线使用 https://luo080104.github.io/python-/fusion/
源码 https://github.com/luo080104/python-/tree/main/fusion
"""


def main() -> None:
    for cmd in ("tools/build.py", "qa/check.py"):
        subprocess.run([sys.executable, cmd], cwd=ROOT, check=True)
    output = RELEASE / f"{BASENAME}.zip"
    contents = {
        f"{BASENAME}.html": (RELEASE / f"{BASENAME}.html").read_bytes(),
        "README.txt": GUIDE.replace("\n", "\r\n").encode("utf-8-sig"),
    }
    with zipfile.ZipFile(output, "w") as z:
        for name, data in contents.items():
            info = zipfile.ZipInfo(f"{BASENAME}/{name}", date_time=(2026, 12, 22, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            z.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=8)
    with zipfile.ZipFile(output) as z:
        assert len(z.namelist()) == 2 and z.testzip() is None
        for name, data in contents.items():
            assert z.read(f"{BASENAME}/{name}") == data
    print(output.name, output.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
