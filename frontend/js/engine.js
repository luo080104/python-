// 演示模式检索引擎：在浏览器内对演示语料跑 BM25，返回与正式接口相同结构的结果。
// 适用条件：仅用于演示数据、几十篇规模。正式系统的排序以 Python 后端 /api/search 为准，
// 前端不重复实现排序；接入真实后端后，本文件只在 ?demo=1 时使用。

const STOP = new Set('a an the of to in on for and or with by at from as is are was were be been this that these those it its into about after before than then over under what which who how do does did can will would should could has have had our their his her they we you i me my news scut find show tell please related'.split(' '));
const RECENCY = /\b(latest|recent|recently|newest|new)\b|最近|最新|近期/gi;

// 中文主题词与常见英文说法 → 语料里的英文检索词。扩展结果会显示给用户，不偷偷替换。
const EXPAND = {
  '国际合作': ['international', 'cooperation', 'partner', 'joint', 'collaboration'],
  'international cooperation': ['partner', 'joint', 'collaboration'],
  'collaboration': ['cooperation', 'joint', 'partner'],
  'cooperation': ['collaboration', 'joint', 'partner'],
  '科研': ['research', 'researchers', 'study'],
  '科研成果': ['research', 'researchers', 'study'],
  'achievement': ['research', 'prize', 'award'],
  '学生交流': ['exchange', 'visiting', 'summer', 'school'],
  '交流': ['exchange', 'visiting'],
  '人才培养': ['course', 'students', 'workshop', 'teaching'],
  '校园活动': ['campus', 'festival', 'students', 'event'],
  '人工智能': ['artificial', 'intelligence', 'ai', 'model'],
  '能源': ['energy', 'storage', 'battery'],
  '储能': ['energy', 'storage', 'battery'],
  '电池': ['battery', 'sodium'],
  '机器人': ['robot', 'robotic', 'robotics'],
  '材料': ['material', 'materials', 'coating'],
  '环境': ['environmental', 'water', 'monitoring'],
};

/**
 * 英文分词：小写、去停用词、去掉词尾复数 s（长度>3 且非 ss 结尾）。
 * @param {string} s 文本
 * @returns {string[]} 词项序列
 */
export function tokenize(s) {
  return (s.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [])
    .flatMap(w => w.split('-'))
    .filter(w => w && !STOP.has(w))
    .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

/**
 * 解析查询：识别新近意图、按词表扩展，返回检索词与对用户可见的解释。
 * @param {string} q 原始查询
 * @returns {{terms:string[], own:string[], added:string[], recency:boolean}}
 *   terms 全部检索词；own 来自原句的词；added 词表扩展出的词；recency 是否有新近意图
 */
export function parseQuery(q) {
  const recency = RECENCY.test(q);
  RECENCY.lastIndex = 0;
  const bare = q.replace(RECENCY, ' ');
  const own = tokenize(bare);
  const lower = bare.toLowerCase();
  const added = [];
  for (const [k, v] of Object.entries(EXPAND)) {
    if (lower.includes(k)) added.push(...tokenize(v.join(' ')));
  }
  const ownSet = new Set(own);
  const extra = [...new Set(added)].filter(t => !ownSet.has(t));
  return { terms: [...ownSet, ...extra], own: [...ownSet], added: extra, recency };
}

/**
 * 为一组文档建立 BM25 统计。
 * @param {string[][]} docs 每篇的词项序列
 * @returns {{tf:Map<string,number>[], df:Map<string,number>, len:number[], avg:number, n:number}}
 */
function bm25Index(docs) {
  const df = new Map();
  const tf = docs.map(toks => {
    const m = new Map();
    for (const t of toks) m.set(t, (m.get(t) || 0) + 1);
    for (const t of m.keys()) df.set(t, (df.get(t) || 0) + 1);
    return m;
  });
  const len = docs.map(d => d.length);
  return { tf, df, len, avg: len.reduce((a, b) => a + b, 0) / Math.max(1, len.length), n: docs.length };
}

/**
 * 计算第 i 篇文档对检索词的 BM25 分数（k1=1.2，b=0.75）。
 * @param {ReturnType<typeof bm25Index>} ix 索引
 * @param {number} i 文档下标
 * @param {string[]} terms 检索词
 * @returns {{score:number, hit:string[]}} 分数与命中的词
 */
function bm25(ix, i, terms) {
  let score = 0;
  const hit = [];
  for (const t of terms) {
    const f = ix.tf[i].get(t);
    if (!f) continue;
    const df = ix.df.get(t);
    const idf = Math.log(1 + (ix.n - df + .5) / (df + .5));
    score += idf * (f * 2.2) / (f + 1.2 * (1 - .75 + .75 * ix.len[i] / ix.avg));
    hit.push(t);
  }
  return { score, hit };
}

export class DemoEngine {
  /** @param {object[]} articles 契约中的文章数组 */
  constructor(articles) {
    this.articles = [];
    this.build(articles);
  }

  /**
   * 重建索引（导入新文章后调用）。
   * @param {object[]} articles 全量文章
   */
  build(articles) {
    this.articles = articles;
    this.passages = articles.flatMap(a => a.passages.map(p => ({ a, p })));
    this.pIx = bm25Index(this.passages.map(({ p }) => tokenize(p.text)));
    this.tIx = bm25Index(articles.map(a => tokenize(a.title)));
  }

  /**
   * 检索：先按显式条件（主题、月份）约束集合，再按 (1-w)·正文 + w·标题 的归一化分数排序。
   * @param {{q:string, topic?:string|null, month?:string|null, title_weight?:number}} req
   *   q 查询；topic 主类别；month 形如 2026-04；title_weight 标题权重 0–1，默认 0.3
   * @returns {{status:'ok'|'empty'|'blank', query:string, parsed:ReturnType<typeof parseQuery>,
   *   cutoff:string, results:{article_id:string, rank:number, score:number, title_score:number,
   *   body_score:number, evidence:string[], best:string|null, hit:string[]}[]}}
   *   evidence 为按原文顺序排列的支持段落 id；best 为得分最高的段落
   */
  search({ q, topic = null, month = null, title_weight = .3 }) {
    const parsed = parseQuery(q || '');
    const cutoff = this.articles.map(a => a.publication_date).filter(Boolean).sort().at(-1) || '';
    const base = { query: q, parsed, cutoff };
    if (!parsed.terms.length) return { ...base, status: 'blank', results: [] };

    // 第一步：显式条件先约束候选集合
    const allowed = new Set(this.articles
      .filter(a => (!topic || a.topic === topic) && (!month || (a.publication_date || '').startsWith(month)))
      .map(a => a.article_id));

    // 第二步：段落级 BM25，聚合到文章取最高分段落（避免长文因段落多而占优）
    const per = new Map();
    this.passages.forEach(({ a, p }, i) => {
      if (!allowed.has(a.article_id)) return;
      const { score, hit } = bm25(this.pIx, i, parsed.terms);
      if (!score) return;
      const r = per.get(a.article_id) || { body: 0, ev: [], hit: new Set(), best: null };
      if (score > r.body) { r.body = score; r.best = p.passage_id; }
      r.ev.push(p);
      hit.forEach(t => r.hit.add(t));
      per.set(a.article_id, r);
    });

    // 第三步：标题 BM25
    const titles = new Map();
    this.articles.forEach((a, i) => {
      if (!allowed.has(a.article_id)) return;
      const { score, hit } = bm25(this.tIx, i, parsed.terms);
      if (score) titles.set(a.article_id, { score, hit });
    });

    const ids = new Set([...per.keys(), ...titles.keys()]);
    const maxB = Math.max(1e-9, ...[...per.values()].map(r => r.body));
    const maxT = Math.max(1e-9, ...[...titles.values()].map(r => r.score));
    const w = Math.min(1, Math.max(0, title_weight));
    const dates = this.articles.map(a => a.publication_date).filter(Boolean).sort();

    const rows = [...ids].map(id => {
      const a = this.articles.find(x => x.article_id === id);
      const b = per.get(id);
      const t = titles.get(id);
      const body = b ? b.body / maxB : 0;
      const title = t ? t.score / maxT : 0;
      let score = (1 - w) * body + w * title;
      // 新近意图只在已命中的集合内微调，不让无关新文章排到前面
      if (parsed.recency && a.publication_date) score = score * .8 + .2 * (dates.indexOf(a.publication_date) + 1) / dates.length;
      const hit = new Set([...(b ? b.hit : []), ...(t ? t.hit : [])]);
      return {
        article_id: id, score, title_score: title, body_score: body,
        evidence: b ? b.ev.sort((x, y) => x.ordinal - y.ordinal).map(p => p.passage_id) : [],
        best: b ? b.best : null, hit: [...hit],
      };
    });
    // 同分按发布日期新→旧，再按 id，保证排序稳定
    rows.sort((x, y) => y.score - x.score || String(this.byId(y.article_id).publication_date).localeCompare(String(this.byId(x.article_id).publication_date)) || x.article_id.localeCompare(y.article_id));
    rows.forEach((r, i) => { r.rank = i + 1; });
    return { ...base, status: rows.length ? 'ok' : 'empty', results: rows };
  }

  /**
   * 按 id 取文章。
   * @param {string} id article_id
   * @returns {object|undefined} 文章
   */
  byId(id) { return this.articles.find(a => a.article_id === id); }
}
