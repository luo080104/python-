// 数据（参考 ④）：左侧覆盖摘要与原始 HTML→段落对照；右侧浅色托盘做批量导入。
// 演示模式保留 5 文件示例回放；真实后端模式支持多选本地 HTML 文件、SSE 实时阶段灯位、
// 单文件失败原因查看、重试与入库后立即可检索。

import { h, pulse } from './util.js';
import * as api from './api.js';

const STAGES = [['received', '已接收'], ['parsed', '已解析'], ['cleaned', '已清洗'], ['indexed', '已索引']];

export class DataCenter {
  /**
   * @param {HTMLElement} root 容器
   * @param {{openArticle:Function, goSearch:Function, refreshCorpus:Function}} ctx 共享上下文
   */
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.last = null;       // 本次（或上次）导入结果
    this.imported = false;
    this.selectedFiles = []; // 真实模式已选本地 HTML 文件
    this.status = [];
    this.names = [];
  }

  /** 绘制覆盖摘要（含原始 HTML 清洗对照）与批量导入托盘。 */
  render() {
    this.root.replaceChildren(this.coverage(), this.tray());
  }

  /** @returns {HTMLElement} 覆盖摘要面板 */
  coverage() {
    const arts = api.articles();
    const dated = arts.map(a => a.publication_date).filter(Boolean).sort();
    const range = dated.length ? `${dated[0]} 至 ${dated.at(-1)}` : '暂无发布日期';
    const kv = [
      ['数据来源', api.DEMO ? '演示数据（虚构英文文本）' : '华工英文新闻网（真实冻结语料）'],
      ['语料版本', api.corpusVersion() || '未标注'],
      ['文章', `${arts.length} 篇`],
      ['原文段落', `${arts.reduce((n, a) => n + a.passages.length, 0)} 段`],
      ['覆盖期', range],
      ['缺发布日期', `${arts.length - dated.length} 篇`],
      ['无官网链接', `${arts.filter(a => !a.source_url).length} 篇`],
    ];

    const rawBox = !api.DEMO && arts.length
      ? this.rawPreviewSection(arts)
      : false;

    this.cov = h('section', { class: 'panel' },
      h('h3', {}, '覆盖摘要'),
      h('dl', { class: 'kv' }, kv.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      h('p', { class: 'note', style: 'margin-top:14px' }, '“最近”“最新”类问题以这里的最新发布日期为时间参照。'),
      rawBox);
    return this.cov;
  }

  /** 课程演示：原始 HTML 快照与清洗后段落对照。 */
  rawPreviewSection(arts) {
    const sel = h('select', { class: 'raw-select', 'aria-label': '选择文章查看原始 HTML 对照' },
      arts.slice(0, 20).map(a => h('option', { value: a.article_id }, `${a.publication_date || '无日期'} · ${a.title.slice(0, 44)}`)));
    const body = h('div', { class: 'raw-diff-out' }, '点击“加载对照”查看该报道的原始 HTML 片段与清洗后的英文段落。');
    const loadBtn = h('button', {
      type: 'button',
      class: 'secondary',
      onclick: async () => {
        loadBtn.disabled = true;
        body.textContent = '读取原始快照…';
        try {
          const d = await api.fetchRawArticle(sel.value);
          body.replaceChildren(
            h('p', { class: 'note' }, `解析器：${d.parser_version} · 原始 HTML ${d.raw_html_length} 字符 → 清洗为 ${d.passages.length} 段（日期来源：${d.date_source}）`),
            h('div', { class: 'raw-cols' },
              h('div', {}, h('strong', {}, '原始 HTML 片段'), h('pre', { class: 'raw-pre' }, d.raw_html_excerpt || '（该文章未保存原始快照）')),
              h('div', {}, h('strong', {}, '清洗后段落'), h('ol', { class: 'raw-paras' }, d.passages.map(p => h('li', {}, p.text))))));
        } catch (err) {
          body.textContent = `读取失败：${err.message}`;
        } finally {
          loadBtn.disabled = false;
        }
      },
    }, '加载对照');
    return h('details', { class: 'raw-details' },
      h('summary', {}, '演示：原始 HTML → 清洗后段落对照'),
      h('div', { class: 'raw-controls' }, sel, loadBtn),
      body);
  }

  /** @returns {HTMLElement} 批量导入托盘 */
  tray() {
    this.slots = h('div', { class: 'slots', role: 'list', 'aria-label': '文件槽位' });
    this.stg = STAGES.map(([, l]) => h('div', { class: 'stg' }, h('i'), l));
    this.bar = h('i');
    this.barL = h('span', {}, '可搜索 0');
    this.out = h('div', { class: 'tray-out', 'aria-live': 'polite' });

    if (api.DEMO) {
      this.btn = h('button', { type: 'button', class: 'primary', onclick: () => this.run() },
        h('span', {}, this.imported ? '示例批次已导入' : '导入示例批次（5 个文件）'));
      this.btn.disabled = this.imported;
      this.resetLights(5);
      this.showResult();
      return h('section', { class: 'tray' },
        h('h3', {}, '批量导入 · 新闻 HTML'),
        this.slots,
        h('div', { class: 'stages' }, this.stg),
        h('div', { class: 'longbar' }, this.bar),
        h('div', { class: 'lb-l' }, this.barL, h('span', {}, '入库后立即可检索')),
        h('div', { class: 'tray-act' }, this.btn, h('button', { type: 'button', class: 'ghost', onclick: () => this.reset() }, '复位'),
          h('span', { style: 'font-size:12px;color:#5d6a63' }, '演示：回放 5 个文件，其中 1 个正文为空')),
        this.out);
    }

    // 真实后端模式：真实文件选择器 + 动态槽位 + 失败重试 + 入库后立即可检索
    this.fileInput = h('input', {
      type: 'file',
      id: 'importFileInput',
      multiple: true,
      accept: '.html,.htm,text/html',
      class: 'sr',
      onchange: e => this.onFilesPicked(e.target.files),
    });
    this.pickBtn = h('button', {
      type: 'button',
      class: 'ghost',
      onclick: () => this.fileInput.click(),
    }, '选择 HTML 文件');
    this.btn = h('button', {
      type: 'button',
      class: 'primary',
      onclick: () => this.onPrimaryClick(),
    }, h('span', {}, this.selectedFiles.length ? `导入已选 ${this.selectedFiles.length} 个文件` : '选择并导入 HTML'));

    const initCount = Math.max(1, this.selectedFiles.length || 3);
    this.resetLights(initCount, this.selectedFiles.map(f => f.name));
    this.showResult();

    return h('section', { class: 'tray' },
      h('h3', {}, '批量导入 · 真实新闻 HTML'),
      this.fileInput,
      this.slots,
      h('div', { class: 'stages' }, this.stg),
      h('div', { class: 'longbar' }, this.bar),
      h('div', { class: 'lb-l' }, this.barL, h('span', {}, '写入 SQLite 并重建索引，立即可搜')),
      h('div', { class: 'tray-act' },
        this.btn,
        this.pickBtn,
        h('button', { type: 'button', class: 'ghost', onclick: () => this.reset() }, '清空复位'),
        h('span', { class: 'tray-hint' }, '支持单选或多选 .html / .htm 网页源码')),
      this.out);
  }

  /** 真实模式下收到文件选择后更新槽位与主按钮文案。 */
  onFilesPicked(fileList) {
    const picked = Array.from(fileList || []);
    if (!picked.length) return;
    this.selectedFiles = picked;
    this.status = [];
    this.names = picked.map(f => f.name);
    this.resetLights(picked.length, this.names);
    this.btn.disabled = false;
    this.btn.classList.remove('done');
    this.btn.firstChild.textContent = `开始导入（${picked.length} 个文件）`;
    this.out.replaceChildren(h('p', {}, `已选择 ${picked.length} 个文件：${picked.map(f => f.name).join('、')}。点击“开始导入”写入 SQLite 并建索引。`));
  }

  /** 真实模式主按钮：未选文件时直接触发文件选择，绝不向后端传空值。 */
  onPrimaryClick() {
    pulse(this.btn);
    if (!this.selectedFiles.length) {
      this.fileInput.click();
      return;
    }
    this.run(this.selectedFiles);
  }

  /**
   * 清空灯位。
   * @param {number} n 槽位数
   * @param {string[]} [names] 文件名
   */
  resetLights(n, names = []) {
    this.slotEls = Array.from({ length: n }, (_, i) => h('div', { class: 'slot', role: 'listitem' },
      h('button', {
        type: 'button',
        'aria-label': names[i] ? `文件 ${names[i]}` : `槽位 ${i + 1}`,
        onclick: () => this.explain(i),
      }, h('span', { class: 'well-s' }, ''), h('span', { class: 'fn' }, names[i] ? names[i].replace(/\.html?$/i, '') : `槽 ${i + 1}`))));
    this.slots.replaceChildren(...this.slotEls);
    this.stg.forEach(s => s.classList.remove('on'));
    this.bar.style.width = '0';
    this.barL.textContent = '可搜索 0';
    this.btn.classList.remove('done');
  }

  /** 运行导入：事件驱动灯位，支持真实文件列表与异常恢复。 */
  async run(files = null) {
    const list = api.DEMO ? null : Array.from(files || this.selectedFiles || []);
    if (!api.DEMO && !list.length) {
      this.out.replaceChildren(h('div', { class: 'fail-reason', role: 'alert' }, '尚未选择文件，请先点击“选择 HTML 文件”。'));
      return;
    }

    const total = api.DEMO ? 5 : list.length;
    this.resetLights(total, api.DEMO ? [] : list.map(f => f.name));
    this.btn.disabled = true;
    this.btn.setAttribute('aria-busy', 'true');
    this.btn.firstChild.textContent = '导入中';
    this.status = [];
    this.names = api.DEMO ? [] : list.map(f => f.name);
    const passed = STAGES.map(() => new Set());
    let searchable = 0;

    try {
      this.last = await api.importBatch(list, e => {
        if (!this.names[e.index]) {
          this.names[e.index] = e.file;
          this.slotEls[e.index]?.querySelector('.fn') && (this.slotEls[e.index].querySelector('.fn').textContent = e.file.replace(/\.html?$/i, ''));
        }
        const slot = this.slotEls[e.index];
        if (slot) {
          slot.className = 'slot ' + ({ searchable: 'ok', failed: 'fail' }[e.stage] || 'busy');
          slot.querySelector('.well-s').textContent = e.stage === 'searchable' ? '✓' : e.stage === 'failed' ? '!' : '';
          slot.querySelector('button').setAttribute('aria-label', `${e.file}：${{ searchable: '可搜索', failed: `失败，${e.reason}` }[e.stage] || '处理中'}`);
        }
        this.status[e.index] = e;
        const si = STAGES.findIndex(([k]) => k === e.stage);
        if (si >= 0) passed[si].add(e.index);
        if (e.stage === 'failed') passed.forEach((s, k) => { if (k >= 1) s.add(e.index); });
        if (e.stage === 'searchable') { searchable++; passed.forEach(s => s.add(e.index)); }
        passed.forEach((s, k) => this.stg[k].classList.toggle('on', s.size === total));
        this.bar.style.width = `${100 * searchable / Math.max(1, total)}%`;
        this.barL.textContent = `可搜索 ${searchable}`;
        const doneCount = this.status.filter(x => x && ['searchable', 'failed'].includes(x.stage)).length;
        this.btn.firstChild.textContent = `导入中 ${doneCount}/${total}`;
      });

      this.btn.removeAttribute('aria-busy');
      this.btn.classList.add('done');
      this.btn.firstChild.textContent = `完成 · ${this.last.searchable} 篇可搜索 · ${this.last.failed.length} 篇失败`;
      this.btn.disabled = api.DEMO;
      this.imported = true;
      this.showResult();
      this.ctx.refreshCorpus();
      this.cov.replaceWith(this.coverage());
    } catch (err) {
      this.btn.removeAttribute('aria-busy');
      this.btn.disabled = false;
      this.btn.firstChild.textContent = '重试导入';
      this.out.replaceChildren(h('div', { class: 'fail-reason', role: 'alert' },
        h('strong', {}, '导入未完成：'), String(err.message || err), '。请检查文件或后端连接后点击重试。'));
    }
  }

  /** 仅重试本次失败的文件（或重新选择替换文件）。 */
  retryFailed() {
    const failedFiles = this.selectedFiles.filter((_, i) => this.status?.[i]?.stage === 'failed');
    if (failedFiles.length) {
      this.selectedFiles = failedFiles;
      this.run(failedFiles);
    } else if (this.fileInput) {
      this.fileInput.value = '';
      this.fileInput.click();
    }
  }

  /** 复位灯位，保留结果摘要。 */
  reset() {
    if (api.DEMO) {
      this.resetLights(5);
      this.btn.firstChild.textContent = this.imported ? '示例批次已导入' : '导入示例批次（5 个文件）';
      this.btn.disabled = this.imported;
      this.showResult();
      return;
    }
    this.selectedFiles = [];
    if (this.fileInput) this.fileInput.value = '';
    this.resetLights(3);
    this.btn.disabled = false;
    this.btn.firstChild.textContent = '选择并导入 HTML';
    this.showResult();
  }

  /** 结果区：新入库文章（可直达证据阅读或立即检索）与失败项（含原因与重试）。 */
  showResult() {
    if (!this.last) { this.out.replaceChildren(); return; }
    const ok = (this.status || []).filter(e => e?.stage === 'searchable');
    const firstFailIdx = (this.status || []).findIndex(x => x?.stage === 'failed');

    this.out.replaceChildren(h('div', {},
      h('p', {}, `本次：提交 ${this.last.submitted} 个文件，${this.last.searchable} 篇已可搜索，${this.last.failed.length} 个失败。`),
      ok.length > 0 && h('ul', {}, ok.map(e => {
        const a = api.article(e.article_id);
        const title = a ? a.title : e.article_id;
        return h('li', {},
          h('button', { type: 'button', onclick: () => this.ctx.openArticle(e.article_id, { note: 'browse' }) }, title),
          ' ',
          !api.DEMO && a && h('button', {
            type: 'button',
            class: 'ghost mini-search',
            onclick: () => this.ctx.goSearch(a.title.split(/\s+/).slice(0, 4).join(' ')),
          }, '立即检索'));
      })),
      this.last.failed.length > 0 && h('div', { class: 'fail-actions' },
        h('button', {
          type: 'button',
          class: 'ghost',
          onclick: () => this.explain(firstFailIdx),
        }, '查看失败项'),
        !api.DEMO && h('button', {
          type: 'button',
          class: 'ghost',
          onclick: () => this.retryFailed(),
        }, '重试失败文件'),
        !api.DEMO && h('button', {
          type: 'button',
          class: 'ghost',
          onclick: () => { this.fileInput.value = ''; this.fileInput.click(); },
        }, '换文件重新导入'))));

    if (firstFailIdx >= 0) this.explain(firstFailIdx);
  }

  /**
   * 展开某个文件的失败原因。
   * @param {number} i 槽位下标
   */
  explain(i) {
    const e = this.status?.[i];
    if (!e || e.stage !== 'failed') return;
    this.out.querySelector('.fail-reason')?.remove();
    this.out.append(h('div', { class: 'fail-reason', role: 'status' },
      h('strong', {}, e.file), ` · 失败原因：${e.reason}。`,
      h('br'), '该文件未进入索引，不影响其余已成功入库的文章。可检查页面正文后重试或重新选择文件。'));
  }
}
