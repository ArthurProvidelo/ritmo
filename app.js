/* Ritmo — app de treino pessoal (PWA)
   Tudo fica salvo no próprio iPhone (IndexedDB). Os treinos vêm de treinos.json:
   pra renovar o ciclo, só esse arquivo muda — histórico, fotos e cargas continuam. */
'use strict';

/* =========================================================
   Utilidades
   ========================================================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ACCENT = '#5ac8fa';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MES3 = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const DIA3 = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const DIA_CHIP = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const EMOJIS = ['💪', '🙌', '🤙', '✌️', '👍', '🫡', '🤘', '🤳', '🧘', '🤸', '🦸', '🙆', '🤷', '🫶', '👉', '😎', '😤', '🤔'];

const testDate = new URLSearchParams(location.search).get('hoje');
function now() {
  if (!testDate) return new Date();
  const [y, m, d] = testDate.split('-').map(Number);
  const n = new Date();
  return new Date(y, m - 1, d, n.getHours(), n.getMinutes(), n.getSeconds());
}
const ds = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDs = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ds(now());
const addDays = (s, n) => { const d = parseDs(s); d.setDate(d.getDate() + n); return ds(d); };
const diffDays = (a, b) => Math.round((parseDs(a) - parseDs(b)) / 86400000);
const dayKey = (s) => { const g = parseDs(s).getDay(); return String(g === 0 ? 7 : g); };
const mondayOf = (s) => addDays(s, -(Number(dayKey(s)) - 1));
function fmtDur(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
const fmtClock = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtMin = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h${pad(m % 60)}` : `${m} min`; };
const r25 = (x) => Math.round(x / 2.5) * 2.5;
const fmtKg = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
const toNum = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? 0 : n; };
function hashStr(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const emojiOf = (dateStr) => EMOJIS[hashStr('ritmo' + dateStr) % EMOJIS.length];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* =========================================================
   Banco de dados local (IndexedDB)
   ========================================================= */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('ritmo', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('sessions', { keyPath: 'id' });
        db.createObjectStore('files', { keyPath: 'id' });
        db.createObjectStore('kv');
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && 'result' in out ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  },
  all(store) { return this.tx(store, 'readonly', (s) => s.getAll()); },
  get(store, key) { return this.tx(store, 'readonly', (s) => s.get(key)); },
  put(store, val, key) { return this.tx(store, 'readwrite', (s) => (key !== undefined ? s.put(val, key) : s.put(val))); },
  del(store, key) { return this.tx(store, 'readwrite', (s) => s.delete(key)); },
  clear(store) { return this.tx(store, 'readwrite', (s) => s.clear()); },
};

/* =========================================================
   Estado
   ========================================================= */
const S = {
  T: null,               // treinos.json
  sessions: [],          // treinos concluídos
  settings: { nome: 'Arthur', prevLoads: {} },
  seen: {},              // avisos já mostrados
  active: null,          // treino em andamento
  view: 'hoje',
  chipDay: null,
  calMonth: null,
  evoEx: null,
  fim: null,             // dados da tela de finalização
  thumbURLs: {},
};

async function loadAll() {
  await DB.open();
  S.sessions = (await DB.all('sessions')).sort((a, b) => a.start - b.start);
  S.settings = Object.assign({ nome: 'Arthur', prevLoads: {} }, await DB.get('kv', 'settings'));
  S.seen = (await DB.get('kv', 'seen')) || {};
  S.active = (await DB.get('kv', 'active')) || null;
  try {
    const r = await fetch('treinos.json', { cache: 'no-cache' });
    S.T = await r.json();
    DB.put('kv', S.T, 'treinosCache');
  } catch (e) {
    S.T = await DB.get('kv', 'treinosCache');
  }
}
let saveActiveT;
function saveActive(now = false) {
  clearTimeout(saveActiveT);
  const go = () => (S.active ? DB.put('kv', S.active, 'active') : DB.del('kv', 'active'));
  if (now) return go();
  saveActiveT = setTimeout(go, 300);
}
const saveSettings = () => DB.put('kv', S.settings, 'settings');

/* =========================================================
   Ciclos e treino do dia
   ========================================================= */
function cycles() { return [...S.T.ciclos].sort((a, b) => a.inicio.localeCompare(b.inicio)); }
function cycleInfo(dateStr = today()) {
  const cs = cycles();
  let c = cs[0];
  for (const x of cs) if (x.inicio <= dateStr) c = x;
  const idx = cs.indexOf(c);
  const next = cs[idx + 1] || null;
  const fim = addDays(c.inicio, c.semanas * 7);
  const d = Math.max(0, diffDays(dateStr, c.inicio));
  const semana = Math.floor(d / 7) + 1;
  return { c, next, fim, semana, ended: dateStr >= fim, daysLeft: diffDays(fim, dateStr), dayOfCycle: d };
}
function planFor(dateStr, key = dayKey(dateStr)) {
  const ci = cycleInfo(dateStr);
  const dia = ci.c.dias[key];
  const mod = ci.c.readaptacao && !ci.ended ? S.T.readaptacao[String(Math.min(ci.semana, 4))] : null;
  const exs = (dia.exercicios || []).map((e) => {
    let series = e.series, reps = e.reps, nota = e.nota || '';
    if (mod) {
      if (e.tipo === 'salto' && mod.metadeSaltos) series = Math.ceil(e.series / 2);
      else if (e.tipo !== 'cardio') series = Math.max(1, e.series - mod.seriesMenos);
      if (mod.semFalha && e.repsSemFalha) reps = e.repsSemFalha;
      if (mod.semFalha && e.notaFalha) nota = 'Drop-set liberado só a partir da semana 4';
    }
    return { ...e, series, reps, nota };
  });
  return { key, ...dia, exercicios: exs, ci, mod };
}
function lastSetsOf(exId) {
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const e = (S.sessions[i].exercicios || []).find((x) => x.id === exId);
    if (e && e.sets.some((s) => s.done && toNum(s.kg) > 0)) return e.sets;
  }
  return null;
}
function maxKgOf(sets) { return Math.max(0, ...sets.filter((s) => s.done).map((s) => toNum(s.kg))); }
function suggestion(ex, mod) {
  if (!ex.carga) return '';
  const prev = toNum(S.settings.prevLoads[ex.id]);
  const last = lastSetsOf(ex.id);
  if (mod && prev) return `Sugerido: <b>${fmtKg(r25(prev * mod.pct))} kg</b> · ${mod.carga} dos ${fmtKg(prev)} kg de antes`;
  if (last) return `Última vez: <b>${fmtKg(maxKgOf(last))} kg</b>`;
  if (mod) return `Comece com ${mod.carga} da carga que você usava`;
  return 'Primeira vez: comece leve e anote a carga';
}

/* =========================================================
   Sequência, conquistas
   ========================================================= */
function daySet() { return new Set(S.sessions.map((s) => s.date)); }
function streakNow(extraDate) {
  const set = daySet(); if (extraDate) set.add(extraDate);
  let d = today(); if (!set.has(d)) d = addDays(d, -1);
  let n = 0; while (set.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
function maxStreak() {
  const days = [...daySet()].sort(); let best = 0, cur = 0, prev = null;
  for (const d of days) { cur = prev && diffDays(d, prev) === 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = d; }
  return best;
}
function achievements() {
  const ss = S.sessions, gym = ss.filter((s) => !s.futevolei);
  const weeks = {}; gym.forEach((s) => { const m = mondayOf(s.date); weeks[m] = (weeks[m] || new Set()).add(s.date); });
  const c1 = cycles()[0]; const c1fim = addDays(c1.inicio, c1.semanas * 7);
  const prev = S.settings.prevLoads;
  const topo = Object.keys(prev).some((id) => toNum(prev[id]) > 0 && ss.some((s) => (s.exercicios || []).some((e) => e.id === id && maxKgOf(e.sets) >= toNum(prev[id]))));
  const ms = maxStreak();
  return [
    { id: 'primeiro', t: 'Primeiro treino', d: 'O começo de tudo', on: ss.length >= 1 },
    { id: 'semana', t: 'Semana completa', d: '5 treinos de academia na mesma semana', on: Object.values(weeks).some((w) => w.size >= 5) },
    { id: 'seq7', t: '7 dias seguidos', d: 'Uma semana sem falhar', on: ms >= 7 },
    { id: 'fotos', t: 'Fotógrafo oficial', d: '10 fotos postadas', on: ss.filter((s) => s.photoId).length >= 10 },
    { id: 'readapt', t: 'Readaptação completa', d: '4 semanas de volta ao ritmo', on: today() >= c1fim && gym.filter((s) => s.date < c1fim).length >= 12 },
    { id: 'topo', t: 'De volta ao topo', d: 'Igualar uma carga de antes da pausa', on: topo },
    { id: 'areia', t: 'Rei da areia', d: '8 dias de futevôlei registrados', on: ss.filter((s) => s.futevolei).length >= 8 },
    { id: 'seq30', t: 'Ano novo seco', d: '30 dias seguidos de treino', on: ms >= 30 },
  ];
}

/* =========================================================
   Feedback: vibração (iOS 18+), som, toast, ripple
   ========================================================= */
function haptic() { try { $('#hapticLabel').click(); } catch (e) { /* ok */ } if (navigator.vibrate) navigator.vibrate(12); }
let actx;
function audio() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } } if (actx.state === 'suspended') actx.resume(); return actx; }
function beep(seq = [[880, 0, .12], [1320, .16, .22]]) {
  const a = audio(); if (!a) return;
  seq.forEach(([f, t, d]) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, a.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.35, a.currentTime + t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t + d);
    o.connect(g).connect(a.destination); o.start(a.currentTime + t); o.stop(a.currentTime + t + d + 0.05);
  });
}
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.innerHTML = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
document.addEventListener('pointerdown', (e) => {
  audio();
  const b = e.target.closest('.btn'); if (!b) return;
  const r = b.getBoundingClientRect(), sz = Math.max(r.width, r.height) / 2;
  const sp = document.createElement('span'); sp.className = 'ripple';
  sp.style.cssText = `width:${sz}px;height:${sz}px;left:${e.clientX - r.left - sz / 2}px;top:${e.clientY - r.top - sz / 2}px`;
  b.appendChild(sp); setTimeout(() => sp.remove(), 650);
}, { passive: true });

function countUp(el, to, dur = 900, fmt = (v) => Math.round(v)) {
  if (!el) return; const from = 0, t0 = performance.now();
  const step = (t) => { const p = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - p, 4); el.textContent = fmt(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function runCounters(root) { $$('[data-count]', root).forEach((el) => countUp(el, Number(el.dataset.count), Number(el.dataset.dur || 900))); }

/* =========================================================
   Confete (animação própria)
   ========================================================= */
function confetti(n = 170) {
  const cv = $('#confetti'), ctx = cv.getContext('2d'), dpr = devicePixelRatio || 1;
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const cols = [ACCENT, '#ffffff', '#64d2ff', '#a0e7e5', '#7d9bff'];
  const P = Array.from({ length: n }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    return { x: innerWidth / 2 + side * innerWidth * 0.35, y: innerHeight + 10, vx: -side * (2 + Math.random() * 6), vy: -(13 + Math.random() * 9), w: 6 + Math.random() * 6, h: 8 + Math.random() * 10, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length], sh: Math.random() < .3 };
  });
  const t0 = performance.now();
  (function f(t) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const life = (t - t0) / 3200;
    P.forEach((p) => {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - Math.max(0, life - .6) / .4);
      ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
      if (p.sh) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 7); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 2);
      ctx.restore();
    });
    if (life < 1) requestAnimationFrame(f); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })(t0);
}

/* =========================================================
   Ícones
   ========================================================= */
const I = {
  back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  cam: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  gear: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
  flame: '<svg class="flame" width="34" height="40" viewBox="0 0 24 28" fill="none" aria-hidden="true"><path d="M12 1c1 4 6 7 6 14a6 6 0 01-12 0c0-3 1.5-5 3-6.5C9 11 10 12 11 12c-1-4 0-8 1-11z" fill="#5ac8fa"/><path d="M12 15c.6 2 3 3 3 6a3 3 0 01-6 0c0-1.6 1-2.6 2-3.3.2 1 .6 1.4 1.1 1.4-.4-1.6-.4-2.8-.1-4.1z" fill="#e6f7ff"/></svg>',
  star: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.8z"/></svg>',
  sand: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="9" r="5"/><path d="M7.5 7.5c3 1 6 1 9 0M12 4c-1.5 3-1.5 7 0 10M2 20c3-2 6-2 10 0s7 2 10 0"/></svg>',
  trash: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
};

/* =========================================================
   Navegação
   ========================================================= */
const TABS = ['hoje', 'treino', 'calendario', 'evolucao'];
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* sem wake lock */ }
}
function go(view, opts = {}) {
  S.view = view;
  const app = $('#app');
  const old = $$('.view', app);
  old.forEach((v) => { v.classList.add('leave'); setTimeout(() => v.remove(), 260); });
  const v = document.createElement('section');
  v.className = 'view enter';
  const R = { hoje: renderHoje, treino: renderTreinoTab, sessao: renderSessao, fim: renderFim, calendario: renderCalendario, evolucao: renderEvolucao }[view];
  v.innerHTML = R(opts);
  const tabbed = TABS.includes(view);
  if (!tabbed) v.classList.add('no-tabs');
  app.appendChild(v);
  $('#tabs').classList.toggle('hide', !tabbed);
  const ti = TABS.indexOf(view === 'sessao' ? 'treino' : view);
  $$('#tabs button').forEach((b, i) => b.classList.toggle('on', i === ti));
  if (ti >= 0) $('#tabs .ind').style.transform = `translateX(${ti * 100}%)`;
  runCounters(v);
  const after = { sessao: afterSessao, fim: afterFim, calendario: afterCalendario }[view];
  if (after) after(v, opts);
  keepAwake(view === 'sessao');
  v.scrollTop = 0;
}
function rerender(opts) { go(S.view, opts); }
function swapSection(sel, html, cls) {
  const el = $(sel); if (!el) return;
  const n = document.createElement('div'); n.innerHTML = html;
  const fresh = n.firstElementChild; if (cls) fresh.classList.add(cls);
  el.replaceWith(fresh); runCounters(fresh); return fresh;
}

/* =========================================================
   HOJE
   ========================================================= */
function greeting() { const h = now().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }
function weekDotsHTML() {
  const mon = mondayOf(today()), t = today();
  return DIA_CHIP.map((l, i) => {
    const d = addDays(mon, i);
    const ss = S.sessions.filter((s) => s.date === d);
    let cls = 'dot';
    if (ss.some((s) => !s.futevolei)) cls += ' done'; else if (ss.length) cls += ' fv'; else if (i >= 5) cls += ' fvplan';
    if (d === t) cls += ' today';
    const inner = ss.length && !ss.some((s) => s.futevolei && ss.length === 1) ? I.check.replace('width="18" height="18"', 'width="14" height="14"') : '';
    return `<div class="wd"><span>${l[0]}</span><div class="${cls}" style="--i:${i}">${inner}</div></div>`;
  }).join('');
}
function planCardHTML(key) {
  const t = today();
  const isToday = key === dayKey(t);
  const p = planFor(t, key);
  const doneToday = isToday && S.sessions.some((s) => s.date === t && s.key === key);
  const label = isToday ? (p.futevolei ? 'Hoje' : 'Treino de hoje') : `Treino de ${DIAS[Number(key) % 7].toLowerCase()}`;
  const act = S.active ? 'continuar' : 'iniciar';
  const btnTxt = S.active ? 'Continuar treino em andamento' : p.futevolei ? 'Iniciar futevôlei' : doneToday ? 'Treinar de novo' : 'Iniciar treino';
  const list = p.futevolei
    ? `<div class="row" style="padding:6px 0 4px;gap:14px"><div class="icon-btn" style="background:var(--card2);color:var(--accent)">${I.sand}</div><div class="muted" style="font-size:14px;line-height:1.4">Inicia o cronômetro quando começar a jogar e finaliza no fim. A foto do dia vale aqui também.</div></div>`
    : p.exercicios.map((e) => `<div class="ex-row"><span>${esc(e.nome)}</span><span class="num">${e.series}×${esc(e.reps)}</span></div>`).join('');
  return `<section class="card stack" id="planCard" style="gap:14px">
    <div class="row between"><div class="stack" style="gap:4px">
      <span class="label">${label}</span>
      <h2 class="h2">${esc(p.titulo)}</h2>
      <span class="muted" style="font-size:14px">${esc(p.subtitulo)}${p.futevolei ? '' : ` · ${p.exercicios.length} exercícios`}</span></div>
      ${doneToday ? `<span class="pill">${I.check.replace(/18/g, '14')} Feito</span>` : ''}</div>
    <div>${list}</div>
    <button class="btn shine" data-act="${act}" data-key="${key}">${btnTxt}</button>
  </section>`;
}
function renderHoje() {
  const t = today(), d = parseDs(t), ci = cycleInfo(t);
  const streak = streakNow();
  const level = Math.floor(S.sessions.length / 10) + 1;
  S.chipDay = S.chipDay || dayKey(t);
  const mod = ci.c.readaptacao && !ci.ended ? S.T.readaptacao[String(Math.min(ci.semana, 4))] : null;
  const weeksBars = Array.from({ length: ci.c.semanas }, (_, i) => `<div class="bar"><i style="--w:${i < ci.semana - 1 ? 100 : i === ci.semana - 1 && !ci.ended ? Math.round(((ci.dayOfCycle % 7) + 1) / 7 * 100) : ci.ended ? 100 : 0}%"></i></div>`).join('');
  const activeBanner = S.active ? `<button class="banner press" data-act="continuar"><span class="pulse-dot"></span><span class="grow"><b>${S.active.end ? 'Falta postar a foto' : esc(S.active.titulo) + ' em andamento'}</b><br><span class="muted small">${S.active.end ? 'Toque pra finalizar' : 'Tempo: <span data-elapsed>' + fmtDur(Date.now() - S.active.start) + '</span>'}</span></span>${I.next}</button>` : '';
  const cicloTxt = ci.ended
    ? (ci.next ? '' : `<span class="muted" style="font-size:13px">Ciclo concluído. Pede o próximo pro Claude e ele aparece aqui sozinho.</span>`)
    : `<span style="font-size:13px" class="muted">Treino novo em <b style="color:var(--accent)">${ci.daysLeft} ${ci.daysLeft === 1 ? 'dia' : 'dias'}</b></span>`;
  return `<div class="stack st">
    <div class="row between" style="--i:0;align-items:flex-end">
      <div class="stack" style="gap:4px"><span class="eyebrow">${DIAS[d.getDay()]}, ${d.getDate()} ${MES3[d.getMonth()].toLowerCase()}</span>
      <h1 class="h1">${greeting()}, ${esc(S.settings.nome || 'atleta')}</h1></div>
      <button class="icon-btn" data-act="ajustes" aria-label="Ajustes">${I.gear}</button>
    </div>
    ${activeBanner ? `<div style="--i:1">${activeBanner}</div>` : ''}
    <section class="card stack" style="--i:2;gap:16px">
      <div class="row between">
        <div class="row" style="gap:10px">${I.flame}<span class="big-num num" data-count="${streak}">0</span><span style="font-size:15px;font-weight:600">${streak === 1 ? 'dia de sequência' : 'dias de sequência'}</span></div>
        <span class="pill">Nível ${level}</span>
      </div>
      <div class="week">${weekDotsHTML()}</div>
      <span class="muted small">Sáb e dom: futevôlei conta pra sequência</span>
    </section>
    <section class="card stack" style="--i:3;gap:12px">
      <div class="row between"><span class="label">Ciclo ${ci.c.id} · ${esc(ci.c.nome)}</span><span style="font-size:13px;font-weight:700">${ci.ended ? 'Concluído' : `Semana ${ci.semana} de ${ci.c.semanas}`}</span></div>
      <div class="bars" style="grid-template-columns:repeat(${ci.c.semanas},minmax(0,1fr))">${weeksBars}</div>
      ${mod ? `<div class="stats" style="gap:8px">
        <div class="stack" style="gap:2px"><b style="font-size:20px">${mod.carga}</b><span class="muted small">da carga</span></div>
        <div class="stack" style="gap:2px"><b style="font-size:20px">${mod.seriesMenos ? '−' + mod.seriesMenos : '='}</b><span class="muted small">${mod.seriesMenos ? 'série por exercício' : 'séries normais'}</span></div>
        <div class="stack" style="gap:2px"><b style="font-size:20px">${mod.sobrando}</b><span class="muted small">reps sobrando</span></div></div>` : ''}
      ${cicloTxt}
    </section>
    <div class="chips" style="--i:4" role="tablist">${DIA_CHIP.map((l, i) => `<button class="chip ${S.chipDay === String(i + 1) ? 'on' : ''}" data-act="chip" data-key="${i + 1}">${String(i + 1) === dayKey(t) ? 'Hoje' : l}</button>`).join('')}</div>
    <div style="--i:5">${planCardHTML(S.chipDay)}</div>
  </div>`;
}

/* =========================================================
   TREINO (aba): semana completa
   ========================================================= */
function renderTreinoTab() {
  const t = today(), ci = cycleInfo(t), mon = mondayOf(t);
  const cards = DIA_CHIP.map((l, i) => {
    const key = String(i + 1), p = planFor(t, key), d = addDays(mon, i);
    const done = S.sessions.some((s) => s.date === d && s.key === key);
    const isT = d === t;
    return `<button class="card press row" data-act="verDia" data-key="${key}" style="--i:${i + 1};width:100%;border:${isT ? '1px solid rgba(90,200,250,.5)' : '0'};text-align:left;gap:14px;transition:transform .35s var(--spring)">
      <div class="stack" style="gap:2px;width:44px;flex-shrink:0;align-items:center"><span class="label" style="font-size:11px">${l}</span><b style="font-size:20px">${parseDs(d).getDate()}</b></div>
      <div class="grow stack" style="gap:2px"><b style="font-size:17px">${esc(p.titulo)}</b><span class="muted" style="font-size:13px">${p.futevolei ? 'Dia de areia' : `${esc(p.subtitulo)} · ${p.exercicios.length} exercícios`}</span></div>
      ${done ? `<span class="pill" style="padding:6px">${I.check.replace(/18/g, '14')}</span>` : `<span class="muted">${I.next}</span>`}
    </button>`;
  }).join('');
  return `<div class="stack st">
    <div class="stack" style="--i:0;gap:4px"><span class="eyebrow">Ciclo ${ci.c.id} · ${ci.ended ? 'concluído' : `semana ${ci.semana} de ${ci.c.semanas}`}</span><h1 class="h1">Semana de treino</h1></div>
    ${cards}
  </div>`;
}
function sheetDia(key) {
  const p = planFor(today(), key);
  const body = p.futevolei
    ? `<p class="muted" style="margin:0;line-height:1.5">Dia de areia. O cronômetro marca quanto tempo você jogou e a foto do dia vai pro calendário.</p>`
    : p.exercicios.map((e) => `<div class="ex-row"><span>${esc(e.nome)}${e.nota ? `<br><span class="muted small">${esc(e.nota)}</span>` : ''}</span><span class="num">${e.series}×${esc(e.reps)}</span></div>`).join('');
  openSheet(`<div class="stack" style="gap:14px"><div class="stack" style="gap:4px"><span class="label">${DIAS[Number(key) % 7]}</span><h2 class="h2">${esc(p.titulo)}</h2><span class="muted">${esc(p.subtitulo)}</span></div><div>${body}</div>
  <button class="btn" data-act="${S.active ? 'continuar' : 'iniciar'}" data-key="${key}">${S.active ? 'Continuar treino em andamento' : p.futevolei ? 'Iniciar futevôlei' : 'Iniciar este treino'}</button></div>`);
}

/* =========================================================
   SESSÃO (treino em andamento)
   ========================================================= */
const RING_C = 2 * Math.PI * 96;
function startSession(key) {
  const t = today(), p = planFor(t, key);
  S.active = {
    id: 's' + Date.now(), date: t, key, titulo: p.titulo, subtitulo: p.subtitulo, futevolei: !!p.futevolei,
    ciclo: p.ci.c.id, semana: p.ci.semana, start: Date.now(), exIdx: 0, rest: null,
    exercicios: p.exercicios.map((e) => ({ id: e.id, nome: e.nome, reps: e.reps, tipo: e.tipo, carga: e.carga, descanso: e.descanso, nota: e.nota, sug: suggestion(e, p.mod), sets: Array.from({ length: e.series }, () => ({ kg: '', reps: '', done: false })) })),
  };
  saveActive(true);
  haptic(); beep([[660, 0, .1], [990, .12, .18]]);
  closeSheet();
  go('sessao');
  toast(p.futevolei ? 'Cronômetro rodando. Bom jogo!' : `Bora! ${esc(p.titulo)} começou.`);
}
function restCardHTML() {
  const a = S.active, r = a.rest, ex = a.exercicios[a.exIdx];
  const total = r ? r.total : (ex ? ex.descanso : 90);
  return `<section class="card stack" id="restCard" style="align-items:center;gap:16px;border-radius:28px;padding:24px 20px 20px">
    <span class="eyebrow" id="restLabel">${r ? 'Descanso' : 'Pronto pra série'}</span>
    <div class="ring-wrap" id="ringWrap">
      <svg width="220" height="220" viewBox="0 0 220 220" aria-hidden="true">
        <circle cx="110" cy="110" r="96" fill="none" stroke="#2c2c2e" stroke-width="12"/>
        <circle id="ringArc" cx="110" cy="110" r="96" fill="none" stroke="${ACCENT}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${RING_C}" stroke-dashoffset="${r ? 0 : RING_C}"/>
      </svg>
      <div class="ring-center"><span class="ring-time num" id="ringTime">${fmtDur(total * 1000)}</span><span class="muted" style="font-size:13px" id="ringSub">${r ? 'de ' + fmtDur(total * 1000) : 'de descanso'}</span></div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;width:100%">
      <button class="btn sec" data-act="rest" data-d="-15" ${r ? '' : 'disabled'}>−15s</button>
      <button class="btn sec" data-act="rest" data-d="15" ${r ? '' : 'disabled'}>+15s</button>
      <button class="btn light" data-act="${r ? 'skipRest' : 'startRest'}" style="height:50px;font-size:16px">${r ? 'Pular' : 'Descansar'}</button>
    </div>
  </section>`;
}
function exCardHTML() {
  const a = S.active, i = a.exIdx, ex = a.exercicios[i];
  const last = lastSetsOf(ex.id);
  const sets = ex.sets.map((s, j) => {
    const phKg = last && last[j] ? last[j].kg : (last ? last[last.length - 1].kg : '');
    const repN = (ex.reps.match(/\d+/g) || [''])[0];
    return `<div class="set ${s.done ? 'ok' : ''}" data-j="${j}">
      <span class="n num">${j + 1}</span>
      ${ex.carga ? `<input class="field" inputmode="decimal" placeholder="${phKg ? esc(phKg) + ' kg' : 'kg'}" value="${esc(s.kg)}" data-in="kg" data-j="${j}" aria-label="Carga da série ${j + 1}">` : `<span class="muted small" style="text-align:center">${ex.tipo === 'tempo' || ex.tipo === 'cardio' ? 'tempo' : 'sem carga'}</span>`}
      <input class="field" inputmode="numeric" placeholder="${esc(repN || 'reps')}" value="${esc(s.reps)}" data-in="reps" data-j="${j}" aria-label="Repetições da série ${j + 1}">
      <button class="check ${s.done ? 'on' : ''}" data-act="set" data-j="${j}" aria-label="Concluir série ${j + 1}">${I.check}</button>
    </div>`;
  }).join('');
  const nextEx = a.exercicios[i + 1];
  return `<section class="card stack ex-slide" id="exCard" style="gap:14px">
    <div class="stack" style="gap:4px">
      <h2 class="h2">${esc(ex.nome)}</h2>
      <span class="muted" style="font-size:14px">${ex.sets.length}×${esc(ex.reps)} · descanso ${fmtDur(ex.descanso * 1000)}</span>
      ${ex.sug ? `<span style="font-size:14px;color:var(--accent)">${ex.sug}</span>` : ''}
      ${ex.nota ? `<span class="muted small">${esc(ex.nota)}</span>` : ''}
    </div>
    <div class="sets-head"><span style="text-align:center">Série</span><span>Carga</span><span>Reps</span><span></span></div>
    <div class="stack" style="gap:6px">${sets}</div>
    <div class="row" style="gap:10px;padding-top:4px">
      <button class="btn sec" data-act="exNav" data-d="-1" ${i === 0 ? 'disabled' : ''} style="width:auto;flex:0 0 96px">Anterior</button>
      ${nextEx ? `<button class="btn sec grow" data-act="exNav" data-d="1" style="justify-content:space-between;padding:0 16px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Próximo: ${esc(nextEx.nome)}</span>${I.next}</button>` : `<button class="btn grow" data-act="finalizar">Finalizar treino</button>`}
    </div>
  </section>`;
}
function renderSessao() {
  const a = S.active;
  if (a.futevolei) {
    return `<div class="stack st">
      <div class="row between" style="--i:0"><button class="icon-btn" data-act="home" aria-label="Voltar">${I.back}</button><div class="stack" style="align-items:center;gap:2px"><span class="muted" style="font-size:13px;font-weight:600">Futevôlei</span><b>Em jogo</b></div><span style="width:44px"></span></div>
      <section class="card stack" style="--i:1;align-items:center;gap:10px;padding:40px 20px;border-radius:28px">
        <div class="icon-btn" style="width:64px;height:64px;background:var(--card2);color:var(--accent)">${I.sand}</div>
        <span class="eyebrow">Tempo de jogo</span><div class="elapsed-big num" id="elapsed">${fmtDur(Date.now() - a.start)}</div>
        <span class="muted small">Começou às ${fmtClock(a.start)}</span>
      </section>
      <div style="--i:2"><button class="btn" data-act="finalizar">Finalizar futevôlei</button></div>
    </div>`;
  }
  const n = a.exercicios.length;
  const seg = a.exercicios.map((e, i) => `<i class="${e.sets.every((s) => s.done) ? 'done' : i === a.exIdx ? 'cur' : ''}"></i>`).join('');
  return `<div class="stack st">
    <div class="row between" style="--i:0">
      <button class="icon-btn" data-act="home" aria-label="Voltar">${I.back}</button>
      <div class="stack" style="align-items:center;gap:2px"><span class="muted" style="font-size:13px;font-weight:600">${esc(a.titulo)}</span><b class="num" id="exCount">${a.exIdx + 1} de ${n}</b></div>
      <span class="num muted" style="font-weight:600;width:56px;text-align:right" id="elapsed">${fmtDur(Date.now() - a.start)}</span>
    </div>
    <div class="seg" id="seg" style="--i:1;grid-template-columns:repeat(${n},minmax(0,1fr))">${seg}</div>
    <div style="--i:2">${restCardHTML()}</div>
    <div style="--i:3" id="exWrap">${exCardHTML()}</div>
  </div>`;
}
function refreshSeg() {
  const a = S.active, el = $('#seg'); if (!el) return;
  el.innerHTML = a.exercicios.map((e, i) => `<i class="${e.sets.every((s) => s.done) ? 'done' : i === a.exIdx ? 'cur' : ''}"></i>`).join('');
  const c = $('#exCount'); if (c) c.textContent = `${a.exIdx + 1} de ${a.exercicios.length}`;
}
function moveEx(d) {
  const a = S.active, ni = a.exIdx + d;
  if (ni < 0 || ni >= a.exercicios.length) return;
  a.exIdx = ni; saveActive();
  swapSection('#exCard', exCardHTML(), d > 0 ? 'fwd' : 'back');
  refreshSeg(); haptic();
  if (!a.rest) swapSection('#restCard', restCardHTML());
}
function startRest(sec) {
  const a = S.active;
  a.rest = { endAt: Date.now() + sec * 1000, total: sec };
  saveActive(); swapSection('#restCard', restCardHTML());
}
function endRest(natural) {
  const a = S.active; if (!a || !a.rest) return;
  a.rest = null; saveActive();
  const w = $('#ringWrap');
  if (natural) {
    beep(); haptic();
    if (w) { w.classList.remove('urgent'); w.classList.add('boom'); }
    toast(pick(['Descanso acabou. Bora!', 'Próxima série te esperando.', 'Hora de voltar pro ferro.', 'Respira fundo e vai!']));
    setTimeout(() => swapSection('#restCard', restCardHTML()), 700);
  } else swapSection('#restCard', restCardHTML());
}
function afterSessao(v) {
  // Gesto de arrastar pro lado troca de exercício
  let x0 = null, y0 = null;
  v.addEventListener('touchstart', (e) => { if (!e.target.closest('#exCard') || e.target.closest('input')) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  v.addEventListener('touchend', (e) => {
    if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) moveEx(dx < 0 ? 1 : -1);
  }, { passive: true });
  v.addEventListener('input', (e) => {
    const f = e.target.dataset.in; if (!f) return;
    S.active.exercicios[S.active.exIdx].sets[Number(e.target.dataset.j)][f] = e.target.value; saveActive();
  });
}
function toggleSet(j) {
  const a = S.active, ex = a.exercicios[a.exIdx], s = ex.sets[j];
  const row = $(`.set[data-j="${j}"]`);
  s.done = !s.done;
  if (s.done) {
    if (!s.kg && ex.carga) { const ph = row.querySelector('[data-in="kg"]').placeholder; if (/\d/.test(ph)) s.kg = ph.replace(' kg', ''); }
    if (!s.reps) s.reps = row.querySelector('[data-in="reps"]').placeholder.replace(/\D/g, '');
    row.querySelector('[data-in="kg"]') && (row.querySelector('[data-in="kg"]').value = s.kg);
    row.querySelector('[data-in="reps"]').value = s.reps;
    haptic(); beep([[1046, 0, .08]]);
  }
  row.classList.toggle('ok', s.done);
  row.querySelector('.check').classList.toggle('on', s.done);
  saveActive(); refreshSeg();
  if (!s.done) return;
  const allEx = ex.sets.every((x) => x.done);
  const isLast = a.exIdx === a.exercicios.length - 1;
  if (!(allEx && isLast) && ex.descanso) startRest(ex.descanso);
  if (allEx) {
    if (isLast) { toast('Último exercício feito. Finaliza aí!'); return; }
    toast(`${esc(ex.nome)} concluído`);
    setTimeout(() => { if (S.view === 'sessao' && S.active && S.active.exIdx === a.exIdx) moveEx(1); }, 650);
  }
}

/* loop de animação: cronômetro + anel de descanso */
function tick() {
  const a = S.active;
  if (a && !a.end) {
    const el = $('#elapsed'); if (el) el.textContent = fmtDur(Date.now() - a.start);
    $$('[data-elapsed]').forEach((x) => { x.textContent = fmtDur(Date.now() - a.start); });
    if (a.rest) {
      const left = a.rest.endAt - Date.now();
      if (left <= 0) endRest(true);
      else {
        const arc = $('#ringArc'), tm = $('#ringTime'), w = $('#ringWrap');
        if (arc) arc.setAttribute('stroke-dashoffset', String(RING_C * (1 - left / (a.rest.total * 1000))));
        if (tm) tm.textContent = fmtDur(left + 999);
        if (w) w.classList.toggle('urgent', left < 4000);
      }
    }
  }
  requestAnimationFrame(tick);
}

async function finalizar() {
  const a = S.active;
  const pend = a.exercicios.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
  if (pend && !(await ask('Finalizar agora?', `Ainda tem ${pend} ${pend === 1 ? 'série' : 'séries'} sem marcar. Elas não entram no histórico.`, 'Finalizar', 'Continuar treinando'))) return;
  a.end = Date.now(); a.rest = null; saveActive(true);
  haptic(); beep([[523, 0, .12], [659, .12, .12], [784, .24, .25]]);
  go('fim');
}

/* =========================================================
   FIM: tempo, emoji do dia, foto com dados, descrição
   ========================================================= */
function sessionStats(a) {
  const sets = a.exercicios.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
  const exs = a.exercicios.filter((e) => e.sets.some((s) => s.done)).length;
  return { sets, exs, dur: a.end - a.start };
}
function renderFim() {
  const a = S.active, st = sessionStats(a), emoji = emojiOf(a.date);
  S.fim = S.fim && S.fim.id === a.id ? S.fim : { id: a.id, photo: null, url: null, desc: '' };
  const d = parseDs(a.date);
  return `<div class="stack st" style="gap:18px">
    <div class="row" style="--i:0;gap:14px">
      <div style="width:56px;height:56px;border-radius:50%;background:var(--accent);color:#000;display:flex;align-items:center;justify-content:center;flex-shrink:0;animation:pop .6s var(--spring) both .2s">${I.check.replace(/18/g, '28')}</div>
      <div class="stack grow" style="gap:2px"><h1 class="h2" style="font-size:26px">${a.futevolei ? 'Futevôlei registrado' : 'Treino concluído'}</h1><span class="muted" style="font-size:14px">Início ${fmtClock(a.start)} · Fim ${fmtClock(a.end)}</span></div>
    </div>
    <div class="stats" style="--i:1">
      <div class="stat"><b class="num" style="color:var(--accent)">${fmtDur(st.dur)}</b><span>tempo de ${a.futevolei ? 'jogo' : 'treino'}</span></div>
      <div class="stat"><b class="num" data-count="${a.futevolei ? Math.round(st.dur / 60000) : st.sets}">0</b><span>${a.futevolei ? 'minutos' : 'séries'}</span></div>
      <div class="stat"><b class="num" data-count="${a.futevolei ? streakNow(a.date) : st.exs}">0</b><span>${a.futevolei ? 'de sequência' : 'exercícios'}</span></div>
    </div>
    <section class="card row" style="--i:2;gap:14px;padding:16px">
      <div class="emoji-box rolling" id="emojiBox" aria-label="Emoji do dia"><div class="reel" id="reel">${EMOJIS[0]}</div></div>
      <div class="stack" style="gap:2px"><span class="label" style="font-size:12px">Emoji do dia · ${DIA3[d.getDay()].toLowerCase()} ${d.getDate()}</span><b style="font-size:19px;letter-spacing:-.02em">Imite o emoji na foto</b><span class="muted" style="font-size:13px">Amanhã sorteia outro.</span></div>
    </section>
    <div style="--i:3">
      <div class="photo-frame ${S.fim.url ? 'has' : ''}" id="frame">${S.fim.url ? `<img src="${S.fim.url}" alt="Foto do treino">` : `${I.cam.replace(/20/g, '44')}<span>Sua foto aparece aqui</span><span class="small" style="font-weight:500">Os dados entram na foto automaticamente</span>`}</div>
    </div>
    <label class="stack" style="--i:4;gap:8px"><span class="label" style="font-size:12px">Descrição (opcional)</span>
      <textarea class="field" rows="3" id="desc" placeholder="Como foi o treino hoje?">${esc(S.fim.desc)}</textarea></label>
    <div class="stack" style="--i:5;gap:10px">
      <button class="btn" data-act="cam">${I.cam} ${S.fim.url ? 'Tirar outra' : 'Tirar foto'}</button>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
        <button class="btn sec" data-act="gal">Da galeria</button>
        <button class="btn light ${S.fim.url ? 'shine' : ''}" data-act="salvar" id="saveBtn" style="height:50px;font-size:16px" ${S.fim.url ? '' : 'disabled'}>Salvar no dia</button>
      </div>
      <div class="row between" style="padding:2px 4px">
        <button data-act="voltarTreino" style="border:0;background:none;color:var(--muted);font-size:14px;font-weight:600;min-height:44px">Voltar ao treino</button>
        <button data-act="salvarSemFoto" style="border:0;background:none;color:var(--muted);font-size:14px;font-weight:600;min-height:44px">Salvar sem foto</button>
      </div>
    </div>
  </div>`;
}
function afterFim(v) {
  const a = S.active, box = $('#emojiBox'), reel = $('#reel'), final = emojiOf(a.date);
  let k = 0;
  const spin = setInterval(() => { reel.textContent = EMOJIS[k++ % EMOJIS.length]; }, 70);
  setTimeout(() => {
    clearInterval(spin); reel.textContent = final;
    box.classList.remove('rolling'); box.classList.add('land'); haptic(); beep([[1175, 0, .1], [1568, .1, .2]]);
  }, 1500);
  $('#desc', v).addEventListener('input', (e) => { S.fim.desc = e.target.value; });
}
function loadImage(file) {
  if (window.createImageBitmap) return createImageBitmap(file).catch(() => viaImg(file));
  return viaImg(file);
  function viaImg(f) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(f); }); }
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
async function composePhoto(file) {
  const a = S.active, img = await loadImage(file);
  const W = 1080, H = 1440, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const iw = img.width, ih = img.height, sc = Math.max(W / iw, H / ih);
  ctx.drawImage(img, (W - iw * sc) / 2, (H - ih * sc) / 2, iw * sc, ih * sc);
  const F = '-apple-system, "SF Pro Display", Inter, system-ui, sans-serif';
  // topo: marca + emoji
  const tg = ctx.createLinearGradient(0, 0, 0, 260); tg.addColorStop(0, 'rgba(0,0,0,.55)'); tg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = tg; ctx.fillRect(0, 0, W, 260);
  ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = `800 40px ${F}`; ctx.textBaseline = 'middle'; ctx.fillText('R I T M O', 48, 100);
  ctx.fillStyle = 'rgba(0,0,0,.5)'; rr(ctx, W - 48 - 160, 40, 160, 160, 44); ctx.fill();
  ctx.font = `100px ${F}`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(emojiOf(a.date), W - 48 - 80, 126); ctx.textAlign = 'left';
  // base: dados
  const bg = ctx.createLinearGradient(0, H - 420, 0, H); bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(.35, 'rgba(0,0,0,.6)'); bg.addColorStop(1, 'rgba(0,0,0,.88)');
  ctx.fillStyle = bg; ctx.fillRect(0, H - 420, W, 420);
  const d = parseDs(a.date), st = sessionStats(a);
  ctx.fillStyle = '#fff'; ctx.font = `800 72px ${F}`; ctx.fillText(a.titulo, 48, H - 230);
  const tag = `${DIA3[d.getDay()]} ${d.getDate()} ${MES3[d.getMonth()]}`;
  ctx.font = `800 36px ${F}`; const tw = ctx.measureText(tag).width;
  ctx.fillStyle = ACCENT; rr(ctx, W - 48 - tw - 44, H - 262, tw + 44, 64, 32); ctx.fill();
  ctx.fillStyle = '#000'; ctx.fillText(tag, W - 48 - tw - 22, H - 229);
  const cols = a.futevolei
    ? [[fmtDur(st.dur), 'tempo'], [String(streakNow(a.date)), 'sequência'], [`Ciclo ${a.ciclo}`, 'semana ' + a.semana], ['Areia', 'futevôlei']]
    : [[fmtDur(st.dur), 'tempo'], [String(st.sets), 'séries'], [String(streakNow(a.date)), 'sequência'], [`Sem ${a.semana}`, `ciclo ${a.ciclo}`]];
  const cw = (W - 96) / 4;
  cols.forEach(([v, l], i) => {
    ctx.fillStyle = '#fff'; ctx.font = `800 54px ${F}`; ctx.fillText(v, 48 + i * cw, H - 120);
    ctx.fillStyle = 'rgba(235,235,245,.7)'; ctx.font = `600 30px ${F}`; ctx.fillText(l, 48 + i * cw, H - 66);
  });
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.86));
  const tc = document.createElement('canvas'); tc.width = tc.height = 220;
  tc.getContext('2d').drawImage(cv, 0, (H - W) / 2, W, W, 0, 0, 220, 220);
  const thumb = await new Promise((r) => tc.toBlob(r, 'image/jpeg', 0.8));
  return { blob, thumb };
}
async function handlePhoto(file) {
  if (!file || !S.active || !S.active.end) return;
  const frame = $('#frame');
  frame.innerHTML = '<span class="muted">Revelando…</span>';
  try {
    const { blob, thumb } = await composePhoto(file);
    if (S.fim.url) URL.revokeObjectURL(S.fim.url);
    S.fim.photo = blob; S.fim.thumb = thumb; S.fim.url = URL.createObjectURL(blob);
    frame.classList.add('has');
    frame.innerHTML = `<img src="${S.fim.url}" alt="Foto do treino"><div class="flash"></div>`;
    haptic(); beep([[1800, 0, .04], [900, .05, .06]]);
    const sb = $('#saveBtn'); sb.disabled = false; sb.classList.add('shine');
    const camBtn = $('[data-act="cam"]'); if (camBtn) camBtn.innerHTML = `${I.cam} Tirar outra`;
  } catch (e) {
    frame.innerHTML = '<span class="muted">Não consegui abrir essa foto. Tenta outra.</span>';
  }
}
async function salvar(semFoto) {
  const a = S.active; if (!a || !a.end) return;
  if (!semFoto && !S.fim.photo) return toast('Tira a foto do dia primeiro');
  const before = achievements().filter((x) => x.on).map((x) => x.id);
  const rec = {
    id: a.id, date: a.date, key: a.key, titulo: a.titulo, subtitulo: a.subtitulo, futevolei: a.futevolei,
    ciclo: a.ciclo, semana: a.semana, start: a.start, end: a.end, emoji: emojiOf(a.date), desc: (S.fim && S.fim.desc || '').trim(),
    exercicios: a.exercicios.map((e) => ({ id: e.id, nome: e.nome, carga: e.carga, sets: e.sets.filter((s) => s.done).map((s) => ({ kg: s.kg, reps: s.reps, done: true })) })).filter((e) => e.sets.length),
  };
  if (!semFoto) {
    rec.photoId = 'p' + a.id; rec.thumbId = 't' + a.id;
    await DB.put('files', { id: rec.photoId, blob: S.fim.photo });
    await DB.put('files', { id: rec.thumbId, blob: S.fim.thumb });
  }
  await DB.put('sessions', rec);
  S.sessions.push(rec); S.sessions.sort((x, y) => x.start - y.start);
  S.active = null; await saveActive(true);
  if (S.fim && S.fim.url) URL.revokeObjectURL(S.fim.url);
  S.fim = null;
  const unlocked = achievements().filter((x) => x.on && !before.includes(x.id));
  celebrate(unlocked);
}
function celebrate(unlocked) {
  const n = streakNow();
  confetti(); haptic(); beep([[523, 0, .1], [659, .1, .1], [784, .2, .1], [1046, .3, .35]]);
  const badges = unlocked.map((u) => `<div class="badge on" style="width:100%;text-align:left"><div class="b-ic">${I.star}</div><div class="stack grow" style="gap:2px"><b>${esc(u.t)}</b><span class="muted small">Conquista desbloqueada</span></div></div>`).join('');
  openModal(`<div class="celebrate stack" style="align-items:center;gap:10px">
    ${I.flame.replace('width="34" height="40"', 'width="54" height="64"')}
    <div class="streak-num num" data-count="${n}" data-dur="1400">0</div>
    <b style="font-size:20px">${n === 1 ? 'dia de sequência' : 'dias de sequência'}</b>
    <p>${pick(['Salvo no calendário. Amanhã tem mais.', 'Mais um tijolo na construção.', 'Dia marcado. O você de janeiro agradece.', 'Isso aqui é consistência pura.'])}</p>
    ${badges ? `<div style="width:100%">${badges}</div>` : ''}
    <button class="btn" data-act="closeModal" data-then="calendario" style="margin-top:6px">Ver no calendário</button>
  </div>`);
  if (unlocked.length) setTimeout(() => confetti(90), 900);
}

/* =========================================================
   CALENDÁRIO
   ========================================================= */
function renderCalendario(opts = {}) {
  const t = today();
  if (!S.calMonth) { const d = parseDs(t); S.calMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
  const [y, m] = S.calMonth.split('-').map(Number);
  const prefix = S.calMonth + '-';
  const inMonth = S.sessions.filter((s) => s.date.startsWith(prefix));
  const gymDays = new Set(inMonth.filter((s) => !s.futevolei).map((s) => s.date)).size;
  const fvDays = new Set(inMonth.filter((s) => s.futevolei).map((s) => s.date)).size;
  const totalMs = inMonth.reduce((n, s) => n + (s.end - s.start), 0);
  const first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, nd = new Date(y, m, 0).getDate();
  let cells = '';
  for (let i = 0; i < lead; i++) cells += `<div class="cell empty" style="--i:${i}"></div>`;
  for (let dd = 1; dd <= nd; dd++) {
    const date = `${prefix}${pad(dd)}`, ss = S.sessions.filter((s) => s.date === date);
    let cls = 'cell';
    if (ss.some((s) => s.thumbId)) cls += ' photo'; else if (ss.some((s) => !s.futevolei)) cls += ' gym'; else if (ss.length) cls += ' fv'; else if (date === t) cls += ' today'; else if (date > t) cls += ' future';
    const th = ss.find((s) => s.thumbId);
    cells += `<button class="${cls}" style="--i:${lead + dd}" data-act="dia" data-date="${date}" ${th ? `data-thumb="${th.thumbId}"` : ''} aria-label="${dd} de ${MESES[m - 1]}${ss.length ? ', com treino' : ''}"><span>${dd}</span></button>`;
  }
  return `<div class="stack st">
    <div class="stack" style="--i:0;gap:4px"><span class="eyebrow">Seu histórico</span><h1 class="h1">Calendário</h1></div>
    <div class="stats" style="--i:1">
      <div class="stat"><b class="num" style="color:var(--accent)" data-count="${gymDays}">0</b><span>dias de academia</span></div>
      <div class="stat"><b class="num" data-count="${fvDays}">0</b><span>de futevôlei</span></div>
      <div class="stat"><b class="num">${fmtMin(totalMs)}</b><span>treinando no mês</span></div>
    </div>
    <section class="card stack" style="--i:2;gap:14px" id="calCard">
      <div class="row between">
        <button class="icon-btn" style="background:var(--card2)" data-act="mes" data-d="-1" aria-label="Mês anterior">${I.back}</button>
        <h2 style="margin:0;font-size:18px;font-weight:700;text-transform:capitalize">${MESES[m - 1]} ${y}</h2>
        <button class="icon-btn" style="background:var(--card2)" data-act="mes" data-d="1" aria-label="Próximo mês">${I.next}</button>
      </div>
      <div class="cal-wrap ${opts.dir || ''}"><div class="cal">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((l) => `<span class="h">${l}</span>`).join('')}${cells}</div></div>
      <div class="legend"><span><i style="background:var(--accent)"></i>Academia</span><span><i style="box-shadow:inset 0 0 0 2px var(--accent)"></i>Futevôlei</span><span><i style="box-shadow:inset 0 0 0 2px var(--accent);background:#555"></i>Com foto</span></div>
    </section>
    ${S.sessions.length ? '' : `<div class="empty-state" style="--i:3">Cada treino que você concluir aparece aqui com a foto do dia.</div>`}
  </div>`;
}
async function afterCalendario(v) {
  for (const b of $$('[data-thumb]', v)) {
    const id = b.dataset.thumb;
    if (!S.thumbURLs[id]) { const f = await DB.get('files', id); if (f) S.thumbURLs[id] = URL.createObjectURL(f.blob); }
    if (S.thumbURLs[id]) b.style.backgroundImage = `url(${S.thumbURLs[id]})`;
  }
  let x0 = null;
  const card = $('#calCard', v);
  card.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  card.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) changeMonth(dx < 0 ? 1 : -1); }, { passive: true });
}
function changeMonth(d) {
  const [y, m] = S.calMonth.split('-').map(Number); const nd = new Date(y, m - 1 + d, 1);
  S.calMonth = `${nd.getFullYear()}-${pad(nd.getMonth() + 1)}`; haptic();
  const v = $('.view:not(.leave)');
  const html = renderCalendario({ dir: d > 0 ? 'next' : 'prev' });
  const tmp = document.createElement('div'); tmp.innerHTML = html;
  const nc = $('#calCard', tmp), stats = $('.stats', tmp);
  $('#calCard', v).replaceWith(nc); $('.stats', v).replaceWith(stats);
  nc.style.animation = 'none'; stats.style.animation = 'none';
  runCounters(stats); afterCalendario(v);
}
async function sheetDiaHist(date) {
  const ss = S.sessions.filter((s) => s.date === date);
  const d = parseDs(date);
  if (!ss.length) { toast(date > today() ? 'Esse dia ainda vai chegar' : 'Dia de descanso'); return; }
  const parts = [];
  for (const s of ss) {
    let img = '';
    if (s.photoId) { const f = await DB.get('files', s.photoId); if (f) img = `<img class="full" src="${URL.createObjectURL(f.blob)}" alt="Foto do treino" style="animation:develop .8s var(--smooth) both">`; }
    const exs = (s.exercicios || []).map((e) => `<div class="ex-row"><span>${esc(e.nome)}</span><span class="num" style="font-size:13px">${e.sets.map((x) => (e.carga && x.kg ? `${esc(x.kg)}×` : '') + esc(x.reps || '✓')).join(' · ')}</span></div>`).join('');
    parts.push(`<div class="stack" style="gap:14px">
      ${img}
      <div class="row" style="gap:14px"><div class="emoji-box" style="width:60px;height:60px"><div class="reel" style="font-size:34px;line-height:60px">${s.emoji || ''}</div></div>
        <div class="stack grow" style="gap:2px"><span class="label" style="font-size:12px">${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}</span><b style="font-size:20px">${esc(s.titulo)}</b><span class="muted" style="font-size:13px">${fmtDur(s.end - s.start)} · ${fmtClock(s.start)}–${fmtClock(s.end)}</span></div></div>
      ${s.desc ? `<p style="margin:0;font-size:15px;line-height:1.5">${esc(s.desc)}</p>` : ''}
      ${exs ? `<div>${exs}</div>` : ''}
      <button class="btn sec" data-act="apagar" data-id="${s.id}" style="color:#ff6961">${I.trash} Apagar esse registro</button>
    </div>`);
  }
  openSheet(parts.join('<div style="height:1px;background:var(--line);margin:18px 0"></div>'));
}

/* =========================================================
   EVOLUÇÃO
   ========================================================= */
function exCatalog() {
  const map = new Map();
  cycles().forEach((c) => Object.values(c.dias).forEach((d) => (d.exercicios || []).forEach((e) => { if (e.carga && !map.has(e.id)) map.set(e.id, e.nome); })));
  S.sessions.forEach((s) => (s.exercicios || []).forEach((e) => { if (e.carga && !map.has(e.id)) map.set(e.id, e.nome); }));
  return map;
}
function seriesOf(id) {
  return S.sessions.map((s) => { const e = (s.exercicios || []).find((x) => x.id === id); return e ? { date: s.date, kg: maxKgOf(e.sets) } : null; }).filter((p) => p && p.kg > 0);
}
function chartSVG(pts, goal) {
  const W = 320, H = 170, padX = 16, top = 34, bot = 148;
  const vals = pts.map((p) => p.kg).concat(goal ? [goal] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) { hi += 5; lo = Math.max(0, lo - 5); }
  const span = hi - lo; lo -= span * 0.1; hi += span * 0.1;
  const X = (i) => pts.length === 1 ? W / 2 : padX + i * (W - padX * 2) / (pts.length - 1);
  const Y = (v) => bot - (v - lo) / (hi - lo) * (bot - top);
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(X(i) - X(i - 1), Y(pts[i].kg) - Y(pts[i - 1].kg));
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.kg).toFixed(1)}`).join(' ');
  const area = pts.length > 1 ? `${line} L${X(pts.length - 1)},${bot} L${X(0)},${bot} Z` : '';
  const labels = pts.map((p, i) => { const dd = parseDs(p.date); return (pts.length <= 6 || i % Math.ceil(pts.length / 6) === 0 || i === pts.length - 1) ? `<text x="${X(i)}" y="166" text-anchor="middle" fill="#a1a1a6" font-size="10">${dd.getDate()}/${dd.getMonth() + 1}</text>` : ''; }).join('');
  return `<svg class="chart" width="100%" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de carga">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ACCENT}" stop-opacity=".28"/><stop offset="1" stop-color="${ACCENT}" stop-opacity="0"/></linearGradient></defs>
    ${goal ? `<line x1="0" y1="${Y(goal)}" x2="${W}" y2="${Y(goal)}" stroke="#8e8e93" stroke-width="1.5" stroke-dasharray="4 5"/><text x="${W}" y="${Y(goal) - 7}" text-anchor="end" fill="#a1a1a6" font-size="11">Antes da pausa · ${fmtKg(goal)} kg</text>` : ''}
    <line x1="0" y1="${bot}" x2="${W}" y2="${bot}" stroke="#2c2c2e"/>
    ${area ? `<path class="area" d="${area}"/>` : ''}
    ${pts.length > 1 ? `<path class="line" d="${line}" style="--len:${Math.ceil(len)}"/>` : ''}
    ${pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.kg)}" r="${i === pts.length - 1 ? 6 : 4}" fill="${i === pts.length - 1 ? '#000' : ACCENT}" stroke="${ACCENT}" stroke-width="${i === pts.length - 1 ? 3 : 0}" style="animation-delay:${0.25 + i * (1.2 / Math.max(1, pts.length))}s"/>`).join('')}
    ${labels}
  </svg>`;
}
function renderEvolucao() {
  const cat = exCatalog();
  const withData = [...cat.keys()].filter((id) => seriesOf(id).length);
  const order = [...withData, ...[...cat.keys()].filter((id) => !withData.includes(id))];
  if (!S.evoEx || !cat.has(S.evoEx)) S.evoEx = order[0];
  const pts = seriesOf(S.evoEx).slice(-14);
  const goal = toNum(S.settings.prevLoads[S.evoEx]) || 0;
  const cur = pts.length ? pts[pts.length - 1].kg : 0, firstV = pts.length ? pts[0].kg : 0;
  const maxV = pts.length ? Math.max(...pts.map((p) => p.kg)) : 0;
  const mPrefix = today().slice(0, 8);
  const monthCount = new Set(S.sessions.filter((s) => s.date.startsWith(mPrefix)).map((s) => s.date)).size;
  let prs = 0; cat.forEach((_, id) => { let best = 0; seriesOf(id).forEach((p, i) => { if (i && p.kg > best) prs++; best = Math.max(best, p.kg); }); });
  const ach = achievements();
  return `<div class="stack st">
    <div class="stack" style="--i:0;gap:4px"><span class="eyebrow">${S.sessions.length} ${S.sessions.length === 1 ? 'treino registrado' : 'treinos registrados'}</span><h1 class="h1">Evolução</h1></div>
    <div class="chips" style="--i:1">${order.map((id) => `<button class="chip ${id === S.evoEx ? 'on' : ''}" data-act="evoEx" data-id="${id}">${esc(cat.get(id))}</button>`).join('')}</div>
    <section class="card stack" style="--i:2;gap:12px" id="evoCard">
      ${pts.length ? `<div class="row between" style="align-items:flex-end">
        <div class="stack" style="gap:2px"><span class="muted" style="font-size:13px">Carga máxima · último treino</span><span style="font-size:40px;font-weight:800;letter-spacing:-.04em" class="num"><span data-count="${cur}">0</span> <span class="muted" style="font-size:18px">kg</span></span></div>
        ${pts.length > 1 ? `<span class="pill">${cur - firstV >= 0 ? '+' : ''}${fmtKg(cur - firstV)} kg</span>` : `<span class="pill ghost">Recorde ${fmtKg(maxV)} kg</span>`}
      </div>${chartSVG(pts, goal)}` : `<div class="empty-state">Ainda sem cargas de <b>${esc(cat.get(S.evoEx) || '')}</b>.<br>Anota o peso nas séries e o gráfico se desenha aqui.${goal ? '' : '<br><span class="small">Dica: em Ajustes você coloca a carga de antes da pausa e ela vira a sua meta.</span>'}</div>`}
    </section>
    <div class="stats" style="--i:3">
      <div class="stat"><b class="num" data-count="${monthCount}">0</b><span>treinos no mês</span></div>
      <div class="stat"><b class="num" data-count="${streakNow()}">0</b><span>dias seguidos</span></div>
      <div class="stat"><b class="num" data-count="${prs}">0</b><span>recordes</span></div>
    </div>
    <section class="card stack" style="--i:4;gap:0">
      <span class="label" style="padding-bottom:10px">Conquistas · ${ach.filter((a) => a.on).length}/${ach.length}</span>
      ${ach.map((a) => `<div class="badge ${a.on ? 'on' : ''}"><div class="b-ic">${I.star}</div><div class="stack grow" style="gap:2px"><b style="font-size:15px;font-weight:600">${esc(a.t)}</b><span class="muted small">${esc(a.d)}</span></div></div>`).join('')}
    </section>
  </div>`;
}

/* =========================================================
   Sheet, modal, pergunta
   ========================================================= */
function openSheet(html) {
  closeSheet(true);
  const scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.dataset.act = 'closeSheet';
  const sh = document.createElement('div'); sh.className = 'sheet'; sh.setAttribute('role', 'dialog');
  sh.innerHTML = `<div class="grab"></div>${html}`;
  document.body.append(scrim, sh); haptic();
  // arrastar pra baixo fecha
  let y0 = null, dy = 0;
  sh.addEventListener('touchstart', (e) => { if (sh.scrollTop > 0) return; y0 = e.touches[0].clientY; sh.style.transition = 'none'; }, { passive: true });
  sh.addEventListener('touchmove', (e) => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); sh.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sh.addEventListener('touchend', () => { if (y0 === null) return; y0 = null; sh.style.transition = 'transform .35s var(--spring)'; if (dy > 110) closeSheet(); else sh.style.transform = ''; dy = 0; });
  runCounters(sh);
}
function closeSheet(instant) {
  $$('.sheet, .scrim:not(.top)').forEach((el) => { if (instant) return el.remove(); el.classList.add('out'); el.style.transform = ''; setTimeout(() => el.remove(), 300); });
}
function openModal(html) {
  const scrim = document.createElement('div'); scrim.className = 'scrim top';
  const m = document.createElement('div'); m.className = 'modal'; m.setAttribute('role', 'dialog'); m.innerHTML = html;
  document.body.append(scrim, m); runCounters(m);
  return { scrim, m };
}
function closeModal() {
  $$('.modal, .scrim.top').forEach((el) => { el.classList.add('out'); setTimeout(() => el.remove(), 300); });
}
function ask(title, body, yes, no) {
  return new Promise((res) => {
    const { m } = openModal(`<h2 class="h2" style="font-size:22px">${esc(title)}</h2><p>${esc(body)}</p>
      <div class="stack" style="width:100%;gap:10px;margin-top:6px"><button class="btn" data-ans="1">${esc(yes)}</button><button class="btn sec" data-ans="0">${esc(no)}</button></div>`);
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-ans]'); if (!b) return; closeModal(); res(b.dataset.ans === '1'); });
  });
}

/* =========================================================
   Avisos de ciclo (pop-ups)
   ========================================================= */
const AVISOS = {
  d7: { tag: 'Contagem regressiva', unit: 'dias', t: ['Seu treino novo é daqui 1 semana!', 'Uma semana pro treino novo chegar'], b: ['Última semana desse ciclo. Bate seus recordes agora, porque eles viram a régua do próximo.', 'Faltam 7 dias. Cada série dessa semana vale o dobro na memória do músculo.'], cta: ['Bora fechar com chave de ouro', 'Partiu última semana'] },
  d3: { tag: 'Contagem regressiva', unit: 'dias', t: ['O treino novo já tá no forno', 'Reta final do ciclo'], b: ['Faltam 3 dias. Nada de pular treino logo agora: a sequência vai junto pro próximo ciclo.', '3 dias pra se despedir desses exercícios. Deixa eles com saudade.'], cta: ['Tô dentro', 'Bora'] },
  d1: { tag: 'Amanhã', unit: 'dia', t: ['Último dia desse ciclo', 'Amanhã o app acorda diferente'], b: ['Despede desses exercícios em grande estilo. Amanhã tem treino novo.', 'Hoje é o último capítulo desse ciclo. Faz o melhor treino dele.'], cta: ['Fazer o último', 'Vamos nessa'] },
  novo: { tag: 'Novo ciclo', unit: 'ciclo', t: ['Treino novo liberado!', 'Ciclo novo desbloqueado'], b: ['Exercícios renovados. Mesma sequência, mesmo calendário, todas as suas fotos. Só o desafio mudou.', 'Seu histórico continua todo aqui. Agora é estímulo novo pro músculo não se acostumar.'], cta: ['Ver meu treino novo', 'Bora conhecer'] },
  fim: { tag: 'Ciclo concluído', unit: 'treinos', t: ['Um ciclo inteiro sem desistir', 'Ciclo fechado com sucesso'], b: ['Você completou o ciclo. Fala com o Claude pra montar o próximo: assim que ele chegar, aparece aqui sozinho.', 'Missão cumprida. Pede o próximo ciclo pro Claude; até lá, o app repete esse treino sem a readaptação.'], cta: ['Fechou', 'Missão cumprida'] },
};
function showAviso(kind, big, demoNext) {
  const a = AVISOS[kind];
  const pct = kind === 'd7' ? 75 : kind === 'd3' ? 89 : kind === 'd1' ? 96 : 100;
  const ci = cycleInfo();
  const { m } = openModal(`<span class="eyebrow" style="font-size:12px;letter-spacing:.1em">${a.tag}</span>
    <div class="row" style="align-items:baseline;gap:6px;justify-content:center"><span class="count num" id="avisoNum">${big}</span><span style="font-size:20px;font-weight:700" class="muted">${big === 1 ? a.unit.replace(/s$/, '') : a.unit}</span></div>
    <h2 class="h2">${pick(a.t)}</h2><p>${pick(a.b)}</p>
    <div class="stack" style="width:100%;gap:8px;padding-top:4px"><div class="row between muted small" style="font-weight:600"><span>Ciclo ${ci.c.id} · ${esc(ci.c.nome)}</span><span>${pct}%</span></div><div class="bar"><i style="--w:${pct}%"></i></div></div>
    <button class="btn shine" data-act="closeModal" ${demoNext ? `data-demo="${demoNext}"` : ''} style="margin-top:6px">${pick(a.cta)}</button>`);
  haptic(); beep([[784, 0, .1], [1175, .12, .25]]);
  // número "rolando" até o valor
  const el = $('#avisoNum', m); const from = Math.max(big + 9, 12); let v = from;
  el.textContent = from;
  const iv = setInterval(() => { v--; el.textContent = v; if (v <= big) { clearInterval(iv); el.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 500, easing: 'cubic-bezier(.34,1.56,.64,1)' }); } }, 45);
}
function checkAvisos() {
  const ci = cycleInfo(), id = ci.c.id;
  const mark = (k) => { S.seen[k] = today(); DB.put('kv', S.seen, 'seen'); };
  if (!ci.ended && id > 1 && ci.dayOfCycle < 3 && !S.seen[`c${id}-novo`]) { mark(`c${id}-novo`); return showAviso('novo', id); }
  if (ci.ended && !ci.next && !S.seen[`c${id}-fim`]) { mark(`c${id}-fim`); return showAviso('fim', S.sessions.filter((s) => s.ciclo === id).length); }
  if (!ci.ended && ci.daysLeft <= 7) {
    const stage = ci.daysLeft <= 1 ? 'd1' : ci.daysLeft <= 3 ? 'd3' : 'd7';
    if (!S.seen[`c${id}-${stage}`]) { mark(`c${id}-${stage}`); return showAviso(stage, ci.daysLeft); }
  }
}

/* =========================================================
   Ajustes + backup
   ========================================================= */
function sheetAjustes() {
  const cat = exCatalog(), ci = cycleInfo(), fim = parseDs(ci.fim);
  const loads = [...cat.entries()].map(([id, nome]) => `<div class="row" style="gap:10px;padding:6px 0"><span class="grow" style="font-size:15px">${esc(nome)}</span><input class="field" style="width:96px;text-align:right" inputmode="decimal" placeholder="kg" value="${esc(S.settings.prevLoads[id] || '')}" data-load="${id}" aria-label="Carga antes da pausa: ${esc(nome)}"></div>`).join('');
  openSheet(`<div class="stack" style="gap:18px">
    <h2 class="h2">Ajustes</h2>
    <label class="stack" style="gap:8px"><span class="label" style="font-size:12px">Seu nome</span><input class="field" id="setNome" value="${esc(S.settings.nome)}"></label>
    <div class="card stack" style="gap:4px;background:var(--card)"><span class="label" style="font-size:12px">Ciclo atual</span><b>Ciclo ${ci.c.id} · ${esc(ci.c.nome)}</b><span class="muted small">${ci.ended ? 'Concluído' : `Semana ${ci.semana} de ${ci.c.semanas} · treino novo em ${fim.getDate()}/${fim.getMonth() + 1}`}</span></div>
    <div class="stack" style="gap:4px"><span class="label" style="font-size:12px">Cargas de antes da pausa</span><span class="muted small" style="line-height:1.4">Usadas pra sugerir a carga na readaptação e como meta no gráfico da Evolução.</span><div style="padding-top:6px">${loads}</div></div>
    <div class="stack" style="gap:10px"><span class="label" style="font-size:12px">Backup</span>
      <span class="muted small" style="line-height:1.4">Tudo fica salvo só no seu iPhone. Exporta de vez em quando pra não perder fotos e histórico.</span>
      <button class="btn sec" data-act="exportar">Exportar backup</button>
      <button class="btn sec" data-act="importar">Importar backup</button></div>
    <button class="btn sec" data-act="demoAvisos">Ver os avisos de ciclo</button>
    <span class="muted small" style="text-align:center">Ritmo · treinos v${S.T.versao}</span>
  </div>`);
  const sh = $('.sheet');
  sh.addEventListener('input', (e) => {
    if (e.target.id === 'setNome') S.settings.nome = e.target.value.trim();
    if (e.target.dataset.load) S.settings.prevLoads[e.target.dataset.load] = e.target.value.replace(',', '.');
    saveSettings();
  });
}
const blobToB64 = (b) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
async function exportar() {
  toast('Preparando backup…');
  const files = await DB.all('files');
  const data = { app: 'ritmo', v: 1, exportado: new Date().toISOString(), sessions: S.sessions, settings: S.settings, seen: S.seen, files: [] };
  for (const f of files) data.files.push({ id: f.id, data: await blobToB64(f.blob) });
  const name = `ritmo-backup-${today()}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Backup Ritmo' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
}
async function importar(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'ritmo') throw new Error('arquivo');
    if (!(await ask('Importar backup?', `${data.sessions.length} treinos e ${data.files.length} arquivos. Isso substitui o que está no app agora.`, 'Importar', 'Cancelar'))) return;
    await DB.clear('sessions'); await DB.clear('files');
    for (const s of data.sessions) await DB.put('sessions', s);
    for (const f of data.files) await DB.put('files', { id: f.id, blob: await (await fetch(f.data)).blob() });
    S.settings = data.settings || S.settings; await saveSettings();
    S.seen = data.seen || {}; await DB.put('kv', S.seen, 'seen');
    S.sessions = data.sessions.sort((a, b) => a.start - b.start);
    closeSheet(); toast('Backup importado'); confetti(80); go('hoje');
  } catch (e) { toast('Esse arquivo não é um backup do Ritmo'); }
}

/* =========================================================
   Ações (cliques)
   ========================================================= */
const ACT = {
  async iniciar(el) {
    const key = el.dataset.key;
    if (S.active) return ACT.continuar();
    const t = today();
    if (key !== dayKey(t) && !(await ask('Treinar outro dia?', `Hoje é ${DIAS[parseDs(t).getDay()].toLowerCase()}, mas você escolheu o treino de ${DIAS[Number(key) % 7].toLowerCase()}. Ele fica registrado no dia de hoje.`, 'Começar mesmo assim', 'Cancelar'))) return;
    startSession(key);
  },
  continuar() { closeSheet(); go(S.active.end ? 'fim' : 'sessao'); },
  chip(el) {
    S.chipDay = el.dataset.key; haptic();
    $$('.chip').forEach((c) => c.classList.toggle('on', c === el));
    const box = $('#planCard').parentElement; box.innerHTML = planCardHTML(S.chipDay);
    box.firstElementChild.animate([{ opacity: 0, transform: 'translateY(14px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.22,1,.36,1)' });
  },
  verDia(el) { sheetDia(el.dataset.key); },
  home() { go('hoje'); },
  set(el) { toggleSet(Number(el.dataset.j)); },
  exNav(el) { moveEx(Number(el.dataset.d)); },
  rest(el) { const r = S.active.rest; if (!r) return; r.endAt += Number(el.dataset.d) * 1000; if (Number(el.dataset.d) > 0) r.total += 15; haptic(); saveActive(); if (r.endAt <= Date.now()) endRest(true); },
  skipRest() { haptic(); endRest(false); },
  startRest() { const ex = S.active.exercicios[S.active.exIdx]; haptic(); startRest(ex.descanso || 60); },
  finalizar() { finalizar(); },
  voltarTreino() { S.active.end = null; saveActive(true); go('sessao'); },
  cam() { $('#camInput').click(); },
  gal() { $('#galInput').click(); },
  salvar() { salvar(false); },
  async salvarSemFoto() { if (await ask('Salvar sem foto?', 'O dia fica marcado no calendário, mas sem a foto com o emoji.', 'Salvar sem foto', 'Voltar')) salvar(true); },
  closeModal(el) { closeModal(); if (el.dataset.then) setTimeout(() => go(el.dataset.then), 250); if (el.dataset.demo) { const [first, ...rest] = el.dataset.demo.split(','); const [k, n] = first.split(':'); setTimeout(() => showAviso(k, Number(n), rest.join(',')), 350); } },
  closeSheet() { closeSheet(); },
  dia(el) { haptic(); sheetDiaHist(el.dataset.date); },
  mes(el) { changeMonth(Number(el.dataset.d)); },
  evoEx(el) { S.evoEx = el.dataset.id; haptic(); const v = $('.view:not(.leave)'); const st = v.scrollTop; go('evolucao'); $('.view:not(.leave)').scrollTop = st; },
  ajustes() { sheetAjustes(); },
  exportar() { exportar(); },
  importar() { $('#importInput').click(); },
  demoAvisos() { closeSheet(); setTimeout(() => showAviso('d7', 7, 'd3:3,d1:1,novo:2,fim:28'), 300); },
  async apagar(el) {
    if (!(await ask('Apagar esse registro?', 'O treino, a foto e os dados desse dia somem do app. Não dá pra desfazer.', 'Apagar', 'Cancelar'))) return;
    const s = S.sessions.find((x) => x.id === el.dataset.id);
    await DB.del('sessions', s.id); if (s.photoId) await DB.del('files', s.photoId); if (s.thumbId) await DB.del('files', s.thumbId);
    S.sessions = S.sessions.filter((x) => x !== s); closeSheet(); toast('Registro apagado'); go('calendario');
  },
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  const f = ACT[el.dataset.act]; if (f) f(el);
});
$$('#tabs button').forEach((b) => b.addEventListener('click', () => {
  haptic(); const t = b.dataset.tab;
  if (t === 'treino' && S.active) return go(S.active.end ? 'fim' : 'sessao');
  if (t === S.view) return;
  go(t);
}));
$('#camInput').addEventListener('change', (e) => { handlePhoto(e.target.files[0]); e.target.value = ''; });
$('#galInput').addEventListener('change', (e) => { handlePhoto(e.target.files[0]); e.target.value = ''; });
$('#importInput').addEventListener('change', (e) => { if (e.target.files[0]) importar(e.target.files[0]); e.target.value = ''; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (S.view === 'sessao') keepAwake(true); if (S.active && S.active.rest && S.active.rest.endAt < Date.now()) endRest(true); } });

/* =========================================================
   Início
   ========================================================= */
(async function init() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  const t0 = performance.now();
  try { await loadAll(); } catch (e) { console.error(e); }
  if (!S.T) { $('#app').innerHTML = '<div class="empty-state" style="padding-top:40vh">Não consegui carregar os treinos. Abre o app com internet uma vez.</div>'; $('#splash').classList.add('gone'); return; }
  const wait = Math.max(0, 1500 - (performance.now() - t0));
  await sleep(wait);
  go(S.active ? (S.active.end ? 'fim' : 'sessao') : 'hoje');
  $('#splash').classList.add('gone'); setTimeout(() => $('#splash').remove(), 700);
  requestAnimationFrame(tick);
  setTimeout(checkAvisos, 900);
})();
