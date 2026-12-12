// The contact sheet is rendered from the project's knurled-dial material study.
// Move between its real views instead of scaling a flat button on press.
import { h, motionOK } from './util.js';
import { bearingLoad, resultFraction, dialPose, filmTime, lidContact, PRESS_MS } from './dial-pose.js';

export function bindDesk({ dial, input, label, submit }) {
  const surface = dial.querySelector('.dial-model');
  let start = null, played = false, changed = -Infinity, request = 0;
  let contact = [0,0], held = null;
  let loadStart = -Infinity, fromLoad = 0, toLoad = 0;
  const loadAt = now => motionOK() ? bearingLoad(now-loadStart,fromLoad,toLoad) : 0;
  function pressTo(target) {
    const now = performance.now();
    fromLoad = loadAt(now);
    toLoad = target;
    loadStart = now;
    wake();
  }
  function touch(e) {
    const box=surface.getBoundingClientRect();
    contact = box.width && box.height ? lidContact(
      (e.clientX-box.left)/box.width, (e.clientY-box.top)/box.height,
      box.width/box.height, dialPose(currentTime)
    ) : [0,0];
  }
  dial.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || dial.disabled) return;
    held = e.pointerId;
    touch(e);
    pressTo(1);
  });
  function release(e) {
    if (held == null || (e.pointerId != null && held !== e.pointerId)) return;
    held = null;
    pressTo(0);
  }
  for (const name of ['pointerup','pointercancel','blur']) window.addEventListener(name,release);
  dial.addEventListener('pointerleave',release);
  let reading = {value:'搜索',legend:'载入中'}, before = reading;
  const clamp = n => Math.max(0,Math.min(1,n));
  const smooth = n => {const t=clamp(n);return t*t*(3-2*t);};
  const duration = PRESS_MS;
  let currentTime = 0, shortStroke = false;
  let finish = null;
  import('./dial-finish.js').then(({createDialFinish}) => {
    finish = createDialFinish(surface,wake);
    wake();
  }).catch(() => wake()); // The local contact sheet also works without WebGL.

  function wake() {
    if (!request) request = requestAnimationFrame(draw);
  }
  function draw(now) {
    request = 0;
    const elapsed = start === null ? 0 : Math.max(0,now-start);
    const moving = motionOK() && start !== null && elapsed < duration;
    let t = moving ? filmTime(elapsed) : played ? 9.73 : 0;
    // Retract with a smooth mechanical stroke in the existing close view.
    if (moving && shortStroke && elapsed < 1260) t = 9.73 - 2.24*smooth((elapsed-1150)/110);
    currentTime = t;
    const reveal = motionOK() ? smooth((now-changed)/240) : 1;
    const load = loadAt(now);
    if (finish) finish(t,contact,before,reading,reveal,moving && shortStroke && elapsed < 1260,load);
    if (!surface.classList.contains('has-finish')) {
      const frame = Math.round(119 * clamp((t - .78) / 8.95));
      const pose = dialPose(.78 + frame * 8.95 / 119);
      const ratio = surface.clientWidth / (surface.clientHeight || 1);
      const y = .5 - (pose.headY + .006 - pose.aim) * Math.cos(pose.altitude) * ratio / (2 * pose.half);
      surface.style.backgroundPosition = (frame % 10 * 100 / 9) + '% ' + (Math.floor(frame / 10) * 100 / 11) + '%';
      surface.style.setProperty('--lid-y', (y * 100) + '%');
      surface.style.setProperty('--lid-scale', Math.sin(pose.altitude));
      surface.style.setProperty('--lid-angle', (-pose.rotation) + 'rad');
      surface.style.setProperty('--lid-font', (15.97 / pose.half) + 'cqw');
      surface.style.setProperty('--load', load);
      const ink = reveal < .5 ? before : reading;
      hand.hidden = ink.fraction == null || pose.lift < .03;
      if (!hand.hidden) {
        hand.style.transform = `translate(-50%,-50%) scaleY(${Math.sin(pose.altitude)}) rotate(${-pose.rotation+(ink.fraction*smooth((reveal-.5)*2)-.5)*Math.PI*1.5}rad)`;
        hand.style.width = 85 / pose.half + '%';
      }
      number.dataset.inlay = ink.value;
      unit.dataset.inlay = ink.legend;
      surface.style.setProperty('--lid-opacity', Math.abs(1 - 2 * reveal));
    }
    if (moving || reveal < 1 || (motionOK() && now-loadStart < 240)) wake();
  }
  dial.addEventListener('click', e => {
    if (e.detail) touch(e);
    else contact = [0,0];
  });
  const hand = h('span',{class:'lid-hand',hidden:true});
  surface.append(hand);
  const number = surface.querySelector('.dial-number');
  const unit = surface.querySelector('.dial-unit');
  let pendingTimer;
  let corpusSize = null;
  let lastSearch = null;
  let loadFailed = false;

  function paint() {
    const query = input.value.trim();
    const action = query ? '按下检索当前问题' : '按下检索近期科研';
    const current = lastSearch && query && lastSearch.query === query;
    let value = '搜索';
    let legend = corpusSize === null ? (loadFailed ? '载入失败' : '载入中') : corpusSize + ' 篇可搜';
    if (current) {
      value = lastSearch.count ?? '—';
      legend = lastSearch.legend;
    }
    // A fast response can skip the pending dash. The accessible and textual
    // status change immediately; the inlay changes during the outgoing wave.
    if (current && lastSearch.pending && performance.now()-lastSearch.since < 220) {
      value = reading.value;
      legend = reading.legend;
    }
    const fraction = resultFraction(value,corpusSize);
    if (String(value) !== reading.value || legend !== reading.legend || fraction !== reading.fraction) {
      before = reading;
      reading = {value:String(value),legend,fraction};
      changed = played ? performance.now() : -Infinity;
      if (start !== null && current && lastSearch.count !== null && motionOK()) {
        changed = Math.max(changed,start+1360);
      }
      wake();
    }
    number.textContent = String(value);
    unit.textContent = legend;
    label.textContent = current && lastSearch.pending ? '检索中…' : dial.disabled ? legend : action;
    const spoken = current && lastSearch.pending ? '检索中'
      : typeof value === 'number' ? legend.replace(' · 篇', '') + value + '篇' : legend;
    dial.setAttribute('aria-description', spoken);
    const scale = dial.querySelector('.dial-count');
    scale.textContent = fraction == null ? '' : `返回 ${value} / ${corpusSize} 篇`;
    scale.hidden = fraction == null;
  }
  input.addEventListener('input', () => { lastSearch = null; start = null; played = false; before = reading; paint(); wake(); });
  return {
    paint,
    activate() {
      // A second submit with the lid already raised takes the short stroke.
      const repeat = shortStroke = played && currentTime >= 9.72;
      start = performance.now() - (repeat ? 1150 : 0);
      played = true;
      wake();
      submit(input.value.trim() || 'latest research achievements');
    },
    skip() { start = null; changed = -Infinity; wake(); },
    setCorpus(size) { corpusSize = size; paint(); },
    loadError() { loadFailed = true; paint(); },
    untilSettled() {
      if (!motionOK() || start === null) return Promise.resolve();
      const remaining = Math.max(0, start + duration + 100 - performance.now());
      return new Promise(resolve => {
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const finish = () => {
          clearTimeout(timer);
          reduced.removeEventListener('change',finish);
          document.querySelector('#motionToggle').removeEventListener('change',finish);
          resolve();
        };
        const timer = setTimeout(finish,remaining);
        reduced.addEventListener('change',finish);
        document.querySelector('#motionToggle').addEventListener('change',finish);
      });
    },
    search(query, legend, count = null) {
      clearTimeout(pendingTimer);
      const pending = legend === '检索中';
      lastSearch = {query,legend,count,pending,since:performance.now()};
      paint();
      if (pending) pendingTimer = setTimeout(paint,240);
    },
  };
}

export function showDispatch(list, articles, open) {
  const latest = [...articles].sort((a,b) => (b.publication_date || '').localeCompare(a.publication_date || '')).slice(0,3);
  list.replaceChildren(...latest.map(a => h('li', {}, h('button', {
    type: 'button', onclick: () => open(a.article_id),
  }, h('span', {class:'dispatch-date'}, (a.publication_date || '—').slice(5).replace('-',' / ')),
  h('span', {class:'dispatch-name',lang:'en'}, a.title),
  h('span', {class:'dispatch-topic'}, a.topic), h('span', {'aria-hidden':'true'}, '↗')))));
}
