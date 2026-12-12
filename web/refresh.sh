#!/usr/bin/env bash
# Refresh the public data branch only. Never overwrite the classroom dataset.
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
url='https://github.com/luo080104/python-.git'
git -c credential.helper='!gh auth git-credential' clone -q --depth=1 --single-branch --branch news-data "$url" "$work/feed"
python -m web.archive "$work/feed"
python -m web.archive "$work/feed" --restore "$work/check.db"
python - "$work/feed" <<'PY'
import hashlib, json, sys
from pathlib import Path
from scut_insight.cleaner import make_article_id
p=Path(sys.argv[1])
meta=json.loads((p/'latest.json').read_text())
data=(p/'corpus.json').read_bytes()
archive=json.loads(data)
assert hashlib.sha256(data).hexdigest()==meta['sha256']
assert len(archive['articles'])==meta['count'] and meta['count']>=117
assert archive['corpus_sha256']==meta['digest']
for a in archive['articles']:
    assert a['article_id']==make_article_id(a['source_url'],a['title'])
    assert a['publication_date'] and a['passages']
    for row in a['passages']:
        assert archive['index']['spans'][row['passage_id']]
for a in json.loads((p/'archive.json').read_text()):
    assert json.loads((p/(a['article_id']+'.json')).read_text())['raw_html_excerpt']
print('Checked',meta['count'],'articles and',len(archive['index']['spans']),'passages.')
PY
cd "$work/feed"
git add -- '*.json'
if ! git diff --cached --quiet; then
    git -c user.name='SCUT Insight' -c user.email='312785396+luo080104@users.noreply.github.com' commit -qm 'Update verified SCUT English news'
    git -c credential.helper='!gh auth git-credential' push origin HEAD:refs/heads/news-data
fi
remote="$(git ls-remote origin refs/heads/news-data | cut -f1)"
test "$remote" = "$(git rev-parse HEAD)"
echo "Verified news-data $remote"
