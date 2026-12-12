// 通用 DOM 与动效工具。只放与业务无关、被多个视图共用的小函数。

/**
 * 按 id 取元素。
 * @param {string} id 元素 id
 * @returns {HTMLElement|null} 对应元素
 */
export const $ = id => document.getElementById(id);

/**
 * 创建元素并设置属性与子节点。
 * @param {string} tag 标签名
 * @param {Object<string, any>} [attrs] 属性表；class、text、html、on* 事件、dataset 有专门处理
 * @param {...(Node|string|null|false)} kids 子节点，字符串转为文本节点，假值忽略
 * @returns {HTMLElement} 新元素
 */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/**
 * 创建 SVG 元素。
 * @param {string} tag SVG 标签名
 * @param {Object<string, string|number>} [attrs] 属性表
 * @returns {SVGElement} 新元素
 */
export function svg(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/**
 * 当前是否允许动效：系统“减少动态效果”或页面开关任一开启都返回 false。
 * @returns {boolean} 允许动效时为 true
 */
export function motionOK() {
  return document.documentElement.dataset.motion !== 'reduce'
    && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 等待指定毫秒；减少动效时立即返回。
 * @param {number} ms 毫秒
 * @returns {Promise<void>}
 */
export const wait = ms => new Promise(r => setTimeout(r, motionOK() ? ms : 0));

/** 三次缓出曲线，t∈[0,1]。 */
export const easeOut = t => 1 - Math.pow(1 - t, 3);
/** 三次缓入缓出曲线，t∈[0,1]。 */
export const easeInOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * 用 requestAnimationFrame 做一次 0→1 的补间；减少动效时直接以 1 调用一次。
 * @param {number} ms 时长
 * @param {(p:number)=>void} step 每帧回调，参数为已缓动的进度
 * @param {(t:number)=>number} [ease] 缓动函数
 * @returns {Promise<void>} 补间结束
 */
export function tween(ms, step, ease = easeInOut) {
  if (!motionOK() || ms <= 0) { step(1); return Promise.resolve(); }
  return new Promise(resolve => {
    const t0 = performance.now();
    const frame = now => {
      const t = motionOK() ? Math.max(0, Math.min(1, (now - t0) / ms)) : 1;
      step(ease(t));
      if (t < 1) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
}

/**
 * 把文本中的命中词包进 <mark>，返回文档片段。按词边界匹配，大小写不敏感。
 * @param {string} text 原文（不改动原文字符）
 * @param {string[]} terms 已归一化的检索词
 * @returns {DocumentFragment} 带高亮的片段
 */
export function highlight(text, terms) {
  const frag = document.createDocumentFragment();
  const words = [...new Set(terms)].filter(t => t.length > 1).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) { frag.append(text); return frag; }
  // 词干匹配：检索词归一化时去掉了复数 s，这里允许原文多出 s/es 后缀
  const re = new RegExp(`\\b(${words.join('|')})(e?s)?\\b`, 'gi');
  let last = 0;
  for (const m of text.matchAll(re)) {
    frag.append(text.slice(last, m.index), h('mark', {}, m[0]));
    last = m.index + m[0].length;
  }
  frag.append(text.slice(last));
  return frag;
}

/**
 * 格式化发布日期；缺失时返回明确标记而不是空串。
 * @param {string|null} d ISO 日期 YYYY-MM-DD 或 null
 * @returns {string} 显示用日期
 */
export const fmtDate = d => d || '日期缺失';

/**
 * 主按钮的按压反馈（参考 ⑧）：加短促亮边类，动画结束后移除。只做视觉，不改业务状态。
 * @param {HTMLElement} btn 按钮
 */
export function pulse(btn) {
  btn.classList.remove('lit');
  void btn.offsetWidth; // 强制回流，保证连续点击时动画能重新开始
  btn.classList.add('lit');
}
