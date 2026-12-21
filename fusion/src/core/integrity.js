// Validate the loaded snapshot only. No network requests or claims about remote availability.
export function officialSource(a) {
  try {
    const url = new URL(a.source_url);
    return url.protocol === 'https:' && url.hostname === 'www.scut.edu.cn' &&
      !url.username && !url.password && !url.port && url.pathname.startsWith('/en/') &&
      url.pathname.endsWith('/' + a.article_id + '/page.htm');
  } catch { return false; }
}

function validDate(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}

function duplicates(ids) {
  const seen = new Set(), repeated = new Set();
  for (const id of ids) {
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  return repeated;
}

export function inspectCorpus(articles, lookup, version) {
  const repeated = duplicates(articles.map(a => a.article_id));
  const pids = articles.flatMap(a => a.passages.map(p => p.passage_id));
  const shared = duplicates(pids);
  const checks = [
    ['官网地址', officialSource],
    ['发布日期', a => validDate(a.publication_date)],
    ['标题与正文', a => a.title?.trim() && a.passages.length && a.passages.every(p => p.text?.trim())],
    ['原句定位', a => a.article_id && !repeated.has(a.article_id) && a.passages.length &&
      a.passages.every(p => {
        const hit = lookup(p.passage_id);
        return p.passage_id && !shared.has(p.passage_id) && hit?.article.article_id === a.article_id &&
          hit.passage.passage_id === p.passage_id && hit.passage.text === p.text;
      })],
  ];
  const items = checks.map(([name, matches]) => {
    const failed = articles.filter(a => !matches(a)).map(a => a.article_id);
    return {name, passed: articles.length - failed.length, failed};
  });
  return {version, checked_at: new Date().toISOString(), scope: 'local_snapshot',
    articles: articles.length, passages: pids.length, items,
    flagged: [...new Set(items.flatMap(c => c.failed))]};
}
