// 数据（参考 ④）：左侧新闻来源与收录范围与原始 HTML→段落对照；右侧浅色托盘做批量导入。
// 演示模式保留 5 文件示例回放；真实后端模式支持多选本地 HTML 文件、SSE 实时阶段灯位、
// 单文件失败原因查看、重试与入库后立即可检索。

import { h, svg, pulse, motionOK } from './util.js';
import * as api from './api.js';
import { sourceCheck } from './source-check.js';
import { inspectCorpus } from './integrity.js';
import { drawPlate } from './tray-light.js';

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

  /** 绘制新闻来源与收录范围（含原始 HTML 清洗对照）与批量导入托盘。 */
  render() {
    this.stopFlow();
    this.root.replaceChildren(this.tray());
    this.updateCoverage();
  }

  updateCoverage() {
    this.cov?.remove();
    this.rawBox?.remove();
    this.root.append(this.coverage());
    if (!api.DEMO && api.articles().length) {
      const {box, open} = sourceCheck(api.articles(),this.ctx.openArticle);
      this.rawBox = box;
      this.openSource = open;
      this.root.append(this.rawBox);
    }
  }

  /** @returns {HTMLElement} 新闻来源与收录范围面板 */
  coverage() {
    const arts = api.articles();
    const dated = arts.map(a => a.publication_date).filter(Boolean).sort();
    const range = dated.length ? `${dated[0]} 至 ${dated.at(-1)}` : '暂无发布日期';
    const kv = [
      ['数据来源', api.DEMO ? '演示数据（虚构英文文本）' : api.corpusVersion().startsWith('local-') ? '本地新闻库（含导入）' : '华工英文新闻网（已保存的报道）'],
      ['新闻库版本', api.corpusVersion() || '未标注'],
      ['文章', `${arts.length} 篇`],
      ['原文段落', `${arts.reduce((n, a) => n + a.passages.length, 0)} 段`],
      ['覆盖期', range],
      ['缺发布日期', `${arts.length - dated.length} 篇`],
      ['无官网链接', `${arts.filter(a => !a.source_url).length} 篇`],
    ];

    const audit=api.coverage?.();
    if(audit?.listed){
      kv.push(['目录记录',audit.listed+' 条'],
        ['目录缺页',audit.missing_pages?.length?'第 '+audit.missing_pages.join('、')+' 页':'未发现'],
        ['收录时排除','重复 '+Object.keys(audit.duplicates||{}).length+' 条，未收录 '+(audit.rejected||[]).length+' 条']);
    }
    const adjusted = arts.filter(a=>a.source_topic && a.source_topic!==a.topic);
    this.cov = h('section', { class: 'panel source-coverage' },
      h('h3', {}, '新闻来源与收录范围'),
      h('dl', { class: 'kv' }, kv.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      adjusted.length > 0 && h('details',{class:'topic-audit'},
        h('summary',{},'阅读分类调整 · '+adjusted.length+' 篇'),
        h('p',{class:'note'},'学生竞赛按人才培养展示。原始语料和离线评测仍使用采集时的分类。'),
        adjusted.map(a=>h('button',{type:'button',onclick:()=>this.ctx.openArticle(a.article_id,{note:'browse'})},a.title+' ↗'))),
      h('p', { class: 'note', style: 'margin-top:14px' }, '“最近”“最新”类问题以这里的最新发布日期为时间参照。'));
    return this.cov;
  }

  // Both materials follow an actual result. Partial batches never reach the DONE frame.
  paintFlow(fraction, immediate = false) {
    this.stopFlow();
    this.flowTarget = Math.max(0, Math.min(1, fraction));
    immediate ||= !motionOK() || !this.root.offsetWidth;
    if (!this.plate.hidden) {
      const start = this.plateTime || 0;
      const end = fraction === 1 ? 7.55 : this.flowTarget * 6.65;
      const draw = t => {
        this.plateTime = t;
        drawPlate(this.plate,t,api.readOnly()?'CHECK':'UPLOAD');
      };
      if (immediate || start >= end) return draw(end);
      const since = performance.now();
      const step = now => {
        const u = Math.min(1,Math.max(0,now-since)/(185*(end-start)));
        draw(start + (end-start)*u);
        if (!motionOK()) draw(end);
        else if (u < 1) this.flowRequest = requestAnimationFrame(step);
      };
      this.flowRequest = requestAnimationFrame(step);
      return;
    }
    const video = this.flow;
    if (!Number.isFinite(video.duration)) return;
    const stop = video.duration * (fraction === 1 ? 1 : .87 * this.flowTarget);
    const still = () => {
      video.pause();
      video.currentTime = stop;
      this.syncLabel(stop);
    };
    if (immediate || stop <= video.currentTime) return still();
    const generation = this.generation;
    const observe = () => {
      this.syncLabel(video.currentTime);
      if (!motionOK() || video.currentTime >= stop || video.ended) still();
      else this.flowRequest = requestAnimationFrame(observe);
    };
    video.playbackRate = 3.5;
    video.play().catch(() => {
      if (this.generation === generation) {
        cancelAnimationFrame(this.flowRequest);
        still();
      }
    });
    this.flowRequest = requestAnimationFrame(observe);
  }

  stopFlow() {
    this.generation = (this.generation || 0) + 1;
    cancelAnimationFrame(this.flowRequest);
    this.flow?.pause();
  }

  meter() {
    this.plate = h('canvas', {class:'light-plate','aria-hidden':'true'});
    const film = h('div',{class:'gel-material'},this.flow);
    this.syncLabel = () => {};
    if (api.readOnly()) {
      // The original film says UPLOAD. Match its 5:4 framing until the gel
      // reaches the engraved label, then leave the original DONE frames intact.
      const overlay = svg('svg',{viewBox:'0 0 360 288','aria-hidden':'true'});
      const group = svg('g',{transform:'translate(218 186) rotate(-31)'});
      const label = svg('text',{x:0,y:2.5,'text-anchor':'middle',fill:'#58665c',
        'font-family':'sans-serif','font-weight':700,'font-size':8});
      label.textContent = 'CHECK';
      group.append(svg('rect',{x:-21,y:-6,width:42,height:12,rx:5,fill:'#eff1e6'}),label);
      overlay.append(group);
      film.append(overlay);
      this.syncLabel = seconds => { overlay.style.visibility = seconds < 12.12 ? 'visible' : 'hidden'; };
    }
    const choose = usePlate => {
      this.plate.hidden = !usePlate;
      film.hidden = this.flow.hidden = usePlate;
      if (!usePlate && this.flow.preload === 'none') this.flow.preload = 'auto';
      lights.setAttribute('aria-pressed',String(usePlate));
      gel.setAttribute('aria-pressed',String(!usePlate));
      this.paintFlow(this.flowTarget,true);
    };
    const lights = h('button',{type:'button',onclick:()=>choose(true)},'灯板');
    const gel = h('button',{type:'button',onclick:()=>choose(false)},'史莱姆');
    this.flow.addEventListener('error',()=>{ gel.disabled = true; choose(true); });
    choose(api.readOnly());
    this.observer?.disconnect();
    this.observer = new ResizeObserver(()=>{
      if (!this.plate.hidden) drawPlate(this.plate,this.plateTime,api.readOnly()?'CHECK':'UPLOAD');
    });
    this.observer.observe(this.plate);
    return h('div',{class:'flow-figure'},film,this.plate,
      h('div',{class:'flow-tools',role:'group','aria-label':'进度样式'},
        h('span',{},'进度样式'),lights,gel));
  }

  auditPanel() {
    const arts = api.articles();
    const names = ['官网地址','发布日期','标题与正文','原句定位'];
    const grid = h('ul',{class:'audit-items'},names.map(name=>h('li',{},name,h('small',{},'待检查'))));
    const notice = h('p',{role:'status',class:'audit-status'},'仅检查本机保存的数据，不访问官网。');
    const issues = h('div',{class:'audit-issues'});
    let report;
    const download = h('button',{type:'button',class:'ghost audit-download',hidden:true,onclick:()=>{
      const url = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
      h('a',{href:url,download:'SCUT-check-'+report.version+'.json'}).click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }},'导出结果 JSON');
    const run = h('button',{type:'button',class:'primary audit-run',disabled:!arts.length,onclick:()=>{
      this.paintFlow(0,true);
      report = inspectCorpus(arts,api.findPassage,api.corpusVersion());
      grid.replaceChildren(...report.items.map(c=>h('li',{class:c.failed.length?'warn':'pass'},
        c.name,h('b',{},c.passed+' / '+report.articles))));
      const failed = report.flagged.length;
      notice.textContent = failed ? failed+' 篇需核实，点击标题查看。' :
        report.articles+' 篇报道、'+report.passages+' 段原文通过本地检查。';
      issues.replaceChildren(...report.flagged.map(id=>h('button',{type:'button',
        onclick:()=>this.openSource(id)},report.items.filter(c=>c.failed.includes(id)).map(c=>c.name).join('、')+
        ' · '+(api.article(id)?.title || id))));
      download.hidden = false;
      run.textContent = '重新检查';
      this.paintFlow(report.items.reduce((n,c)=>n+c.passed,0)/(report.items.length*report.articles));
    }},'检查 '+arts.length+' 篇报道');
    return h('section',{class:'tray audit-panel'},h('h3',{},'新闻库完整性检查'),
      this.meter(),grid,notice,issues,h('div',{class:'tray-act'},run,download));
  }

  /** @returns {HTMLElement} 批量导入托盘 */
  tray() {
    this.slots = h('div', { class: 'slots', role: 'list', 'aria-label': '文件槽位' });
    this.stg = STAGES.map(([, l]) => h('div', { class: 'stg' }, h('i'), l));
    this.flowTarget = 0;
    this.flow = h('video', { class:'gel-film', muted:true, playsinline:true, preload:api.readOnly()?'none':'auto',
      src:'assets/import-flow.mp4', 'aria-hidden':'true', onloadedmetadata: () => { if (!this.flow.hidden) this.paintFlow(this.flowTarget); } });
    this.bar = h('i');
    this.barL = h('span', {}, '可搜索 0');
    this.out = h('div', { class: 'tray-out', 'aria-live': 'polite' });

    if (api.readOnly()) return this.auditPanel();
    const meter = this.meter();
    if (api.DEMO) {
      this.btn = h('button', { type: 'button', class: 'primary', onclick: () => this.run() },
        h('span', {}, this.imported ? '示例批次已导入' : '导入示例批次（5 个文件）'));
      this.btn.disabled = this.imported;
      this.resetLights(5);
      this.showResult();
      return h('section', { class: 'tray' },
        h('h3', {}, '批量导入 · 新闻 HTML'),
        meter, this.slots,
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
      id: 'importFileInput', 'aria-label': '选择要导入的 HTML 文件',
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
    }, h('span', {}, '开始导入'));

    this.btn.disabled = true;
    const initCount = this.selectedFiles.length;
    this.resetLights(initCount, this.selectedFiles.map(f => f.name));
    this.showResult();

    return h('section', { class: 'tray' },
      h('h3', {}, '批量导入新闻网页'),
      this.fileInput,
      meter, this.slots,
      h('div', { class: 'stages' }, this.stg),
      h('div', { class: 'longbar' }, this.bar),
      h('div', { class: 'lb-l' }, this.barL, h('span', {}, '导入后可立即搜索')),
      h('div', { class: 'tray-act' },
        this.pickBtn,
        this.btn,
        h('button', { type: 'button', class: 'ghost', onclick: () => this.reset() }, '清除选择'),
        h('span', { class: 'tray-hint' }, '支持一次选择多个 .html 或 .htm 文件')),
      this.out);
  }

  /** 真实模式下收到文件选择后更新槽位与主按钮文案。 */
  onFilesPicked(fileList) {
    const picked = Array.from(fileList || []);
    if (!picked.length) return;
    this.selectedFiles = picked;
    this.fileInput.value = '';
    this.last = null;
    this.status = [];
    this.names = picked.map(f => f.name);
    this.resetLights(picked.length, this.names);
    this.btn.disabled = false;
    this.btn.classList.remove('done', 'partial', 'failed');
    this.btn.firstChild.textContent = `开始导入（${picked.length} 个文件）`;
    this.out.replaceChildren(h('p', {}, `已选择 ${picked.length} 个文件：${picked.map(f => f.name).join('、')}。确认后点击“开始导入”。`));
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
    this.stopFlow();
    this.slotEls = Array.from({ length: n }, (_, i) => h('div', { class: 'slot', role: 'listitem' },
      h('button', {
        type: 'button',
        'aria-label': names[i] ? `文件 ${names[i]}` : `槽 ${i + 1}`,
        onclick: () => this.explain(i),
      }, h('span', { class: 'well-s' }, ''), h('span', { class: 'fn' }, names[i] ? names[i].replace(/\.html?$/i, '') : `槽 ${i + 1}`))));
    this.slots.replaceChildren(...this.slotEls);
    this.stg.forEach(s => {
      s.classList.remove('on');
      s.style.removeProperty('--fill');
    });
    this.paintFlow(0);
    this.bar.style.width = '0';
    this.barL.textContent = n ? '可搜索 0' : '未选择文件';
    this.btn.classList.remove('done', 'partial', 'failed');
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
    this.root.querySelectorAll('.tray button, .tray input').forEach(el => { el.disabled = true; });
    this.btn.setAttribute('aria-busy', 'true');
    this.btn.firstChild.textContent = '导入中';
    this.out.replaceChildren();
    this.status = [];
    this.names = api.DEMO ? [] : list.map(f => f.name);
    const passed = STAGES.map(() => new Set());
    const indexedFiles = new Set();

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

        if (e.stage === 'searchable') { indexedFiles.add(e.index); passed.forEach(s => s.add(e.index)); }
        const searchable = indexedFiles.size;
        passed.forEach((s, k) => {
          this.stg[k].classList.toggle('on', s.size === total);
          this.stg[k].style.setProperty('--fill', s.size/total);
        });
        this.bar.style.width = `${100 * searchable / Math.max(1, total)}%`;
        this.barL.textContent = `可搜索 ${searchable}`;
        this.paintFlow((passed.reduce((n, stage) => n + stage.size, 0) + searchable) / (5 * total));
        const doneCount = this.status.filter(x => x && ['searchable', 'failed'].includes(x.stage)).length;
        this.btn.firstChild.textContent = `导入中 ${doneCount}/${total}`;
      });

      this.root.querySelectorAll('.tray button, .tray input').forEach(el => { el.disabled = false; });
      this.btn.removeAttribute('aria-busy');
      const outcome = this.last.failed.length ? (this.last.searchable ? 'partial' : 'failed') : 'done';
      this.btn.classList.add(outcome);
      this.btn.firstChild.textContent = ({done:'已导入',partial:'部分导入',failed:'未导入'})[outcome];
      this.btn.disabled = true;
      this.imported = true;
      this.showResult();
      this.ctx.refreshCorpus();
      this.updateCoverage();
    } catch (err) {
      this.root.querySelectorAll('.tray button, .tray input').forEach(el => { el.disabled = false; });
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

  /** 清除本次选择与状态，已入库的新闻不受影响。 */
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
    this.status = [];
    this.names = [];
    this.last = null;
    this.resetLights(0);
    this.btn.disabled = true;
    this.btn.firstChild.textContent = '开始导入';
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
