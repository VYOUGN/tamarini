(() => {
'use strict';

/* ============================== helpers ============================== */
const $ = (sel, root = document) => root.querySelector(sel);
const main = $('#main');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The Arabic keyboard types ٠-٩ and ٫ — accept them anywhere a number is typed.
function toNum(v) {
  const s = String(v == null ? '' : v).trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٫,]/g, '.');
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
// Bodyweight lifts also take a minus: the weight an assisted machine takes off.
function toSigned(v) {
  const s = String(v == null ? '' : v).trim().replace(/^[−–]/, '-');
  return s[0] === '-' ? -toNum(s.slice(1)) || 0 : toNum(s.replace(/^\+/, ''));
}
const round2 = (n) => Math.round(n * 100) / 100;
const round1 = (n) => Math.round(n * 10) / 10;
const w2s = (n) => (n ? String(round2(n)) : '');
const kg = (n) => `${Math.round(n).toLocaleString('en-US')} كجم`;
const norm = (s) => String(s).replace(/[ً-ْٰـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().trim();
const uid = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const est1rm = (w, r) => (r <= 1 ? w : w * (1 + r / 30)); // Epley

const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
// The training day runs past midnight to the hour in settings (4 a.m. unless changed): a workout at 12:30 at
// night still belongs to the evening before, for the date, the week and the streak.
const dayOf = (ts) => keyOf(new Date(ts - (prefs().dayEnd || 0) * 3600e3));
const todayKey = () => dayOf(Date.now());
const addDays = (k, n) => { const d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); };
// Weeks start on the day picked in settings (Saturday unless changed).
const weekStart = (k) => addDays(k, -((dateOf(k).getDay() - prefs().weekStart + 7) % 7));
const dayOrder = () => Array.from({ length: 7 }, (_, i) => (prefs().weekStart + i) % 7);
const DAY_NAME = { 6: 'السبت', 0: 'الأحد', 1: 'الاثنين', 2: 'الثلاثاء', 3: 'الأربعاء', 4: 'الخميس', 5: 'الجمعة' };
const DAY_SHORT = { 6: 'س', 0: 'ح', 1: 'ن', 2: 'ث', 3: 'ر', 4: 'خ', 5: 'ج' };

const LOC = 'ar-u-ca-gregory-nu-latn';
const dtf = (o) => new Intl.DateTimeFormat(LOC, o);
const F = {
  long: dtf({ weekday: 'long', day: 'numeric', month: 'long' }),
  dm: dtf({ day: 'numeric', month: 'long' }),
  dmy: dtf({ day: 'numeric', month: 'long', year: 'numeric' }),
  my: dtf({ month: 'long', year: 'numeric' }),
  mo: dtf({ month: 'long' }),
  wd: dtf({ weekday: 'long' }),
  time: dtf({ hour: 'numeric', minute: '2-digit' }),
};
const fmt = (f, k) => f.format(typeof k === 'string' ? dateOf(k) : new Date(k));

// Arabic counted nouns: 1 and 2 have their own forms, 3–10 take the plural, 11+ the singular.
const FORMS = {
  set: ['جولة واحدة', 'جولتان', 'جولات', 'جولة'],
  day: ['يوم واحد', 'يومان', 'أيام', 'يومًا'],
  ex: ['تمرين واحد', 'تمرينان', 'تمارين', 'تمرينًا'],
  rec: ['سجل واحد', 'سجلان', 'سجلات', 'سجلًا'],
  chg: ['تغيير واحد', 'تغييران', 'تغييرات', 'تغييرًا'],
  sess: ['جلسة واحدة', 'جلستان', 'جلسات', 'جلسة'],
  rep: ['عدّة واحدة', 'عدّتان', 'عدّات', 'عدّة'],
  min: ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'],
  hr: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
  entry: ['تسجيل واحد', 'تسجيلان', 'تسجيلات', 'تسجيلًا'],
  week: ['أسبوع واحد', 'أسبوعان', 'أسابيع', 'أسبوعًا'],
  pr: ['رقم قياسي واحد', 'رقمان قياسيان', 'أرقام قياسية', 'رقمًا قياسيًا'],
};
function cnt(n, k) {
  const f = FORMS[k];
  if (n === 1) return f[0];
  if (n === 2) return f[1];
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? f[2] : f[3]}`;
}
// After "من" or as an object ("رجّعنا") the dual takes its -ين form: 1 من جولتين، رجّعنا سجلين.
const ofCnt = (n, k) => (n === 2 && { set: 'جولتين', day: 'يومين', rec: 'سجلين', week: 'أسبوعين', ex: 'تمرينين' }[k]) || cnt(n, k);
function ago(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'قبل لحظات';
  if (s < 120) return 'قبل دقيقة';
  if (s < 180) return 'قبل دقيقتين';
  if (s < 3600) return 'قبل ' + cnt(Math.floor(s / 60), 'min');
  if (s < 86400) return 'قبل ' + cnt(Math.floor(s / 3600), 'hr');
  return fmt(F.dm, ts);
}

const ICON = {
  check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  up: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

/* ============================== exercise library ============================== */
const MUSCLES = ['صدر', 'ظهر', 'أرجل', 'أكتاف', 'بايسبس', 'ترايسبس', 'بطن'];
// The library's groups: the muscles, and cardio (which tires no muscle on the map).
const GROUPS = [...MUSCLES, 'كارديو'];
// [id, name, muscle, kind]: 1 = uses an Olympic bar, 'bw' = bodyweight (the weight typed is what's added),
// 'hold' = held for time (seconds), 'cardio' = minutes, and kilometers if wanted
const BUILTIN = [
  ['b_bench', 'بنش برس بالبار', 'صدر', 1],
  ['b_incline', 'بنش مائل بالبار', 'صدر', 1],
  ['b_db_bench', 'بنش دمبل', 'صدر', 0],
  ['b_db_incline', 'بنش مائل دمبل', 'صدر', 0],
  ['b_fly', 'تفتيح دمبل', 'صدر', 0],
  ['b_chest_press', 'ضغط صدر بالجهاز', 'صدر', 0],
  ['b_cable_cross', 'كيبل كروس', 'صدر', 0],
  ['b_pushup', 'ضغط', 'صدر', 'bw'],
  ['b_deadlift', 'ديدلفت', 'ظهر', 1],
  ['b_pulldown', 'سحب أمامي', 'ظهر', 0],
  ['b_row', 'تجديف بالبار', 'ظهر', 1],
  ['b_db_row', 'تجديف دمبل', 'ظهر', 0],
  ['b_cable_row', 'سحب أرضي بالكيبل', 'ظهر', 0],
  ['b_pullup', 'عقلة', 'ظهر', 'bw'],
  ['b_squat', 'سكوات بالبار', 'أرجل', 1],
  ['b_leg_press', 'ليغ برس', 'أرجل', 0],
  ['b_rdl', 'رومانيان ديدلفت', 'أرجل', 1],
  ['b_leg_ext', 'مد الرجل بالجهاز', 'أرجل', 0],
  ['b_leg_curl', 'ثني الرجل بالجهاز', 'أرجل', 0],
  ['b_lunge', 'طعنات دمبل', 'أرجل', 0],
  ['b_calf', 'سمانة', 'أرجل', 0],
  ['b_ohp', 'ضغط أكتاف بالبار', 'أكتاف', 1],
  ['b_db_ohp', 'ضغط أكتاف دمبل', 'أكتاف', 0],
  ['b_lateral', 'رفرفة جانبية', 'أكتاف', 0],
  ['b_rear_delt', 'فراشة عكسية', 'أكتاف', 0],
  ['b_shrug', 'ترابيس دمبل', 'أكتاف', 0],
  ['b_curl', 'بايسبس بالبار', 'بايسبس', 0],
  ['b_db_curl', 'بايسبس دمبل', 'بايسبس', 0],
  ['b_hammer', 'هامر', 'بايسبس', 0],
  ['b_pushdown', 'تراي بالكيبل', 'ترايسبس', 0],
  ['b_skull', 'تراي فرنسي', 'ترايسبس', 0],
  ['b_dips', 'ديبس', 'ترايسبس', 'bw'],
  ['b_crunch', 'كرنش بالكيبل', 'بطن', 0],
  ['b_leg_raise', 'رفع الرجلين', 'بطن', 'bw'],
  ['b_plank', 'بلانك', 'بطن', 'hold'],
  ['b_side_plank', 'بلانك جانبي', 'بطن', 'hold'],
  ['b_hang', 'تعليق على العقلة', 'ظهر', 'hold'],
  ['b_wall_sit', 'جلوس على الجدار', 'أرجل', 'hold'],
  ['b_treadmill', 'مشي على السير', 'كارديو', 'cardio'],
  ['b_run', 'جري', 'كارديو', 'cardio'],
  ['b_bike', 'دراجة ثابتة', 'كارديو', 'cardio'],
  ['b_elliptical', 'جهاز الإليبتيكال', 'كارديو', 'cardio'],
  ['b_rower', 'جهاز التجديف', 'كارديو', 'cardio'],
  ['b_stairs', 'جهاز الدرج', 'كارديو', 'cardio'],
  ['b_rope', 'نط الحبل', 'كارديو', 'cardio'],
].map(([id, name, muscle, kind]) => ({ id, type: 'exercise', name, muscle, bar: kind === 1, bw: kind === 'bw', ...(kind === 'hold' ? { hold: true } : kind === 'cardio' ? { cardio: true } : {}), builtin: true }));
const BUILTIN_MAP = new Map(BUILTIN.map((e) => [e.id, e]));

// A starting push/pull/legs plan. updatedAt 1 means any real edit, here or in the backup, wins over it.
function seedRecords() {
  const mk = (id, name, order, items) => ({
    id, type: 'routine', name, createdAt: order, updatedAt: 1,
    items: items.map(([ex, sets, reps]) => ({ ex, sets, reps, weight: 0 })),
  });
  return [
    mk('rt_push', 'دفع: صدر وأكتاف وتراي', 1, [['b_bench', 4, 8], ['b_db_incline', 3, 10], ['b_db_ohp', 3, 10], ['b_lateral', 3, 12], ['b_pushdown', 3, 12]]),
    mk('rt_pull', 'سحب: ظهر وبايسبس', 2, [['b_deadlift', 3, 5], ['b_pulldown', 4, 10], ['b_row', 3, 8], ['b_curl', 3, 10], ['b_hammer', 3, 12]]),
    mk('rt_legs', 'أرجل', 3, [['b_squat', 4, 6], ['b_leg_press', 3, 10], ['b_rdl', 3, 10], ['b_leg_curl', 3, 12], ['b_calf', 4, 15]]),
    { id: 'schedule', type: 'schedule', updatedAt: 1, days: { 6: 'rt_push', 0: 'rt_pull', 1: 'rt_legs', 2: 'rt_push', 3: 'rt_pull', 4: 'rt_legs', 5: null } },
  ];
}

/* ============================== storage ============================== */
// Everything lives in memory (R) and in IndexedDB. `outbox` holds ids changed since the last upload.
let idb = null;
let storageBroken = false;
const R = new Map();
const outbox = new Set();
const meta = {};

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const txDone = (t) => new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); });

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('tamarini', 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('records', { keyPath: 'id' });
      db.createObjectStore('outbox', { keyPath: 'id' });
      db.createObjectStore('meta', { keyPath: 'k' });
    };
    r.onsuccess = () => { idb = r.result; res(); };
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked'));
  });
}
// A set: w (kg; on a bodyweight lift a minus is the machine's help), r (reps), done, and optionally its type
// t (w warm-up, d drop set, f to failure) and how hard it was: rpe 6–10 or rir 0–5 reps left.
// A held exercise has sec (seconds) and cardio sec and km instead, with w and r 0.
const SET_TYPES = ['w', 'd', 'f'];
function saneSet(x) {
  const o = { w: toSigned(x && x.w), r: Math.round(toNum(x && x.r)), done: !!(x && x.done) };
  if (!x) return o;
  if (SET_TYPES.includes(x.t)) o.t = x.t;
  const sec = Math.round(toNum(x.sec)), km = round2(toNum(x.km));
  if (sec > 0 && sec <= 86400) o.sec = sec;
  if (km > 0 && km <= 500) o.km = km;
  const rpe = Math.round(toNum(x.rpe) * 2) / 2;
  if (rpe >= 6 && rpe <= 10) o.rpe = rpe;
  if (x.rir != null && x.rir !== '' && toNum(x.rir) <= 5) o.rir = Math.round(toNum(x.rir));
  return o;
}
// Rest after each set of one exercise, in seconds (none: the rest in settings).
function saneRest(it) {
  const v = Math.round(toNum(it.rest));
  if (v > 0 && v <= 900) it.rest = v; else delete it.rest;
}
function sane(r) {
  if (!r || typeof r.id !== 'string' || typeof r.type !== 'string') return null;
  if (r.type === 'session') {
    r.items = Array.isArray(r.items) ? r.items.filter((it) => it && it.ex) : [];
    for (const it of r.items) {
      it.sets = Array.isArray(it.sets) ? it.sets.map(saneSet) : [];
      if (it.note != null) it.note = String(it.note).slice(0, 500);
      saneRest(it);
    }
    if (typeof r.date !== 'string') return r.deleted ? r : null;
  }
  if (r.type === 'routine') {
    r.items = Array.isArray(r.items) ? r.items.filter((it) => it && it.ex) : [];
    for (const it of r.items) saneRest(it);
  }
  if (r.type === 'schedule' && (!r.days || typeof r.days !== 'object')) r.days = {};
  if (r.type === 'dayplan') {
    const map = (o, keep) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && keep(v)));
    r.days = map(r.days, (v) => typeof v === 'string');
    r.skipped = map(r.skipped, (v) => v === 1 || v === 2);
  }
  if (r.type === 'prefs' && (!r.values || typeof r.values !== 'object')) r.values = {};
  if (r.type === 'body') {
    if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return r.deleted ? r : null;
    for (const k of BODY_KEYS) r[k] = toNum(r[k]);
  }
  if (r.type === 'profile') { r.height = toNum(r.height); r.goalKg = toNum(r.goalKg); }
  return r;
}
async function loadAll() {
  const t = idb.transaction(['records', 'outbox', 'meta']);
  const [recs, ob, ms] = await Promise.all([
    req(t.objectStore('records').getAll()),
    req(t.objectStore('outbox').getAll()),
    req(t.objectStore('meta').getAll()),
  ]);
  for (const r of recs) if (sane(r)) R.set(r.id, r);
  for (const o of ob) outbox.add(o.id);
  for (const m of ms) meta[m.k] = m.v;
}
async function writeRecords(recs, dirty) {
  if (!idb) return;
  const t = idb.transaction(['records', 'outbox'], 'readwrite');
  for (const r of recs) {
    t.objectStore('records').put(r);
    if (dirty) t.objectStore('outbox').put({ id: r.id });
  }
  await txDone(t);
}
async function clearOutbox(ids) {
  if (!ids.length) return;
  if (idb) {
    const t = idb.transaction('outbox', 'readwrite');
    for (const id of ids) t.objectStore('outbox').delete(id);
    await txDone(t);
  }
  for (const id of ids) outbox.delete(id);
}
async function setMeta(k, v) {
  meta[k] = v;
  if (!idb) return;
  const t = idb.transaction('meta', 'readwrite');
  t.objectStore('meta').put({ k, v });
  await txDone(t);
}

const saveTimers = new Map();
function save(rec, { soon = false } = {}) {
  rec.updatedAt = Math.max(Date.now(), (rec.updatedAt || 0) + 1);
  R.set(rec.id, rec);
  outbox.add(rec.id);
  clearTimeout(saveTimers.get(rec.id));
  if (soon) saveTimers.set(rec.id, setTimeout(() => flushOne(rec.id), 400));
  else flushOne(rec.id);
  Sync.schedule(activeToday() ? WORKOUT_SYNC_MS : EDIT_SYNC_MS);
}
function flushOne(id) {
  clearTimeout(saveTimers.get(id));
  saveTimers.delete(id);
  const r = R.get(id);
  if (r) writeRecords([r], true).catch(() => toast('ما قدرنا نحفظ على الجوال. تأكد إن فيه مساحة فاضية.'));
}
function flushPending() { for (const id of [...saveTimers.keys()]) flushOne(id); }

/* ============================== queries ============================== */
const live = (r) => !!r && !r.deleted;
const exInfo = (id) => BUILTIN_MAP.get(id) || R.get(id) || { id, name: 'تمرين محذوف', muscle: '', bar: false };
const exercises = () => [...BUILTIN, ...[...R.values()].filter((r) => r.type === 'exercise' && live(r))];
const routines = () => [...R.values()].filter((r) => r.type === 'routine' && live(r)).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const scheduleRec = () => { const s = R.get('schedule'); return live(s) ? s : null; };
function routineOnDay(dow) {
  const s = scheduleRec();
  const r = s && s.days[dow] ? R.get(s.days[dow]) : null;
  return live(r) && r.type === 'routine' ? r : null;
}
// The dates that differ from the weekly schedule live in one record: { id: 'dayplan', type: 'dayplan',
// days: { '<date>': '<routine id>', or '' for rest }, skipped: { '<date>': 1 or 2 } }. Postponing a workout
// moves the days after it within its week. skipped marks a missed workout that was let go (1) or moved (2).
const dayPlan = () => { const r = R.get('dayplan'); return live(r) ? r : null; };
// The routine for a date: that date's own change wins over the weekly schedule.
function routineFor(k) {
  const p = dayPlan();
  if (!p || !(k in p.days)) return routineOnDay(dateOf(k).getDay());
  const r = p.days[k] ? R.get(p.days[k]) : null;
  return live(r) && r.type === 'routine' ? r : null;
}
// The weekly schedule's count. A postponed or skipped workout doesn't lower the week's target.
const plannedDays = () => dayOrder().filter((d) => routineOnDay(d)).length;
const sessions = () => [...R.values()].filter((r) => r.type === 'session' && live(r));
const sessionsDesc = () => sessions().sort((a, b) => (a.date === b.date ? (b.startedAt || 0) - (a.startedAt || 0) : a.date < b.date ? 1 : -1));
const doneSets = (s) => s.items.reduce((a, it) => a + it.sets.filter((x) => x.done).length, 0);
const totalSets = (s) => s.items.reduce((a, it) => a + it.sets.length, 0);
// The sets that count for records and kilos: done, with reps (or time or distance), and not a warm-up.
const hasAmount = (x) => x.r > 0 || x.sec > 0 || x.km > 0;
const working = (sets) => sets.filter((x) => x.done && hasAmount(x) && x.t !== 'w');
const volume = (s) => s.items.reduce((a, it) => a + working(it.sets).reduce((b, x) => b + Math.max(0, x.w || 0) * x.r, 0), 0);
const routineSets = (r) => r.items.reduce((a, it) => a + (it.sets || 0), 0);
// keep(session) narrows the workouts counted, e.g. to the ones up to a given workout.
function trainedDates(keep) {
  const set = new Set();
  for (const s of sessions()) if (doneSets(s) > 0 && (!keep || keep(s))) set.add(s.date);
  return set;
}
// The unfinished workout from today, or one started in the last 8 hours (a workout that runs past midnight).
const ACTIVE_FOR_MS = 8 * 3600e3;
const activeToday = () => sessionsDesc().find((s) => !s.finishedAt && (s.date === todayKey() || Date.now() - (s.startedAt || 0) < ACTIVE_FOR_MS)) || null;
const hasUserData = () => [...R.values()].some((r) => r.type === 'routine' || r.type === 'session' || r.type === 'schedule' || r.type === 'body');
// A workout's date is the training day it started in. Workouts dated by the calendar (saved before this
// version, or by a phone that hasn't updated, or from an old backup file) and every workout after the day's end
// hour changes are moved to their training day: the ones started between midnight and that hour go to the day
// before. Runs on open, after a download, after a backup is restored and when the setting changes.
function redateSessions() {
  for (const s of sessions()) {
    if (!s.startedAt) continue;
    const k = dayOf(s.startedAt);
    if (k !== s.date) { s.date = k; save(s); }
  }
}

/* ============================== missed and postponed workouts ============================== */
function saveDayPlan(change) {
  const r = dayPlan() || { id: 'dayplan', type: 'dayplan', days: {}, skipped: {} };
  change(r);
  const old = addDays(todayKey(), -21);
  for (const o of [r.days, r.skipped]) for (const k of Object.keys(o)) if (k < old) delete o[k];
  save(r);
}
// This week's planned workouts up to yesterday that weren't done, oldest first: [{ date, rt, skipped }].
// A planned workout is done by its routine on its day, by its routine on another day this week (made up, or
// done early), or by a free workout on its day. Nothing before the very first workout counts as missed.
function weekMisses() {
  const t = todayKey(), ws = weekStart(t);
  const all = sessions().filter((s) => doneSets(s) > 0);
  if (!all.length) return [];
  const first = all.reduce((a, s) => (s.date < a ? s.date : a), t);
  const plan = [];
  for (let k = ws; k <= t; k = addDays(k, 1)) {
    const rt = routineFor(k);
    if (rt && k >= first) plan.push({ date: k, rt, ok: false });
  }
  const inPlan = new Set(plan.map((p) => p.rt.id));
  const week = all.filter((s) => s.date >= ws && s.date <= t).map((s) => ({ date: s.date, rt: s.routine, used: false }));
  const take = (p, test) => { const s = week.find((x) => !x.used && test(x)); if (s) { s.used = true; p.ok = true; } };
  for (const p of plan) take(p, (x) => x.date === p.date && x.rt === p.rt.id);
  for (const p of plan) if (!p.ok) take(p, (x) => x.rt === p.rt.id);
  for (const p of plan) if (!p.ok) take(p, (x) => x.date === p.date && !inPlan.has(x.rt));
  const skipped = (dayPlan() || { skipped: {} }).skipped;
  return plan.filter((p) => !p.ok && p.date < t).map((p) => ({ date: p.date, rt: p.rt, skipped: !!skipped[p.date] }));
}
// The misses still waiting for an answer. None when the alert is off in settings.
const openMisses = () => (prefs().missed === false ? [] : weekMisses().filter((m) => !m.skipped));
// Pushes workouts later within this week: from `from` on, each day takes the next one waiting and its own
// workout joins the wait. A rest day ends the chain; what's still waiting after the week's last day is dropped.
function pushWeek(waiting, from) {
  const we = addDays(weekStart(todayKey()), 6);
  const days = {}, q = [...waiting];
  for (let k = from; k <= we && q.length; k = addDays(k, 1)) {
    const own = routineFor(k);
    days[k] = q.shift().id;
    if (own) q.push(own);
  }
  return { days, dropped: q };
}

/* ============================== body ============================== */
// One record per day: { id: 'body_<date>', type: 'body', date, kg, neck, chest, waist, fat, bicepR, bicepL, ... }. 0 means not measured that day.
// A measure's fields are [field, side]: one field, or a right and a left one (bicepR, bicepL).
const SIDES = [['R', 'يمين'], ['L', 'يسار']];
const measure = (key, name, unit, sided) => ({ key, name, unit, fields: sided ? SIDES.map(([s, side]) => [key + s, side]) : [[key, '']] });
const MEASURES = [
  measure('neck', 'الرقبة', 'سم'), measure('chest', 'الصدر', 'سم'), measure('waist', 'الخصر', 'سم'), measure('fat', 'نسبة الدهون', '%'),
  measure('bicep', 'العضد', 'سم', 1), measure('forearm', 'الساعد', 'سم', 1), measure('thigh', 'الفخذ', 'سم', 1), measure('calf', 'البطه', 'سم', 1),
];
// Before right and left were split, the arm and the thigh were one number each. Still shown, no longer asked for.
const OLD_MEASURES = [
  { key: 'oldArm', name: 'الذراع (قديم)', unit: 'سم', fields: [['arm', '']] },
  { key: 'oldThigh', name: 'الفخذ (قديم)', unit: 'سم', fields: [['thigh', '']] },
];
const ALL_MEASURES = [...MEASURES, ...OLD_MEASURES];
const BODY_KEYS = ['kg', ...ALL_MEASURES.flatMap((m) => m.fields.map(([f]) => f))];
function bodyLimits(k) {
  if (k === 'kg') return [20, 400, 'الوزن', 'كجم'];
  const m = ALL_MEASURES.find((x) => x.fields.some(([f]) => f === k)), side = m.fields.find(([f]) => f === k)[1];
  return [...(m.unit === '%' ? [2, 70] : [10, 300]), side ? `${m.name} ${side}` : m.name, m.unit];
}
const bodyRecs = () => [...R.values()].filter((r) => r.type === 'body' && live(r) && BODY_KEYS.some((k) => r[k] > 0)).sort((a, b) => (a.date < b.date ? -1 : 1));
const weighIns = () => bodyRecs().filter((r) => r.kg > 0);
// The weigh-in that applies on a date: the last one on or before it, else the first one after.
function bodyKgOn(date) {
  const ws = weighIns();
  let hit = null;
  for (const r of ws) { if (r.date <= date) hit = r; else break; }
  return hit || ws[0] || null;
}
// Height and goal live in their own record, so resetting the settings leaves them alone.
function profile() {
  const r = R.get('profile');
  return { height: (live(r) && r.height) || 0, goalKg: (live(r) && r.goalKg) || 0 };
}
const dayNum = (k) => Math.round(dateOf(k).getTime() / 864e5);
// pts: [{ date, v }] sorted by date. The average of each point and the ones in the `days` before it (null when it's alone).
const movingAvg = (pts, days) => pts.map((p, i) => {
  const win = pts.slice(0, i + 1).filter((q) => dayNum(p.date) - dayNum(q.date) < days);
  return win.length > 1 ? round1(win.reduce((a, q) => a + q.v, 0) / win.length) : null;
});
// Slope of a least-squares line through the last `days` days of points, in units per day (null without two weeks of data).
function trend(pts, days) {
  if (!pts.length) return null;
  const end = dayNum(pts[pts.length - 1].date);
  const win = pts.filter((p) => end - dayNum(p.date) <= days);
  if (win.length < 2 || end - dayNum(win[0].date) < 7) return null;
  const xs = win.map((p) => dayNum(p.date)), mx = xs.reduce((a, x) => a + x, 0) / xs.length;
  const my = win.reduce((a, p) => a + p.v, 0) / win.length;
  let num = 0, den = 0;
  win.forEach((p, i) => { num += (xs[i] - mx) * (p.v - my); den += (xs[i] - mx) ** 2; });
  return den ? num / den : null;
}
function bmiInfo(kgV, cm) {
  const v = round1(kgV / (cm / 100) ** 2);
  return { v, cat: v < 18.5 ? 'نحيف' : v < 25 ? 'طبيعي' : v < 30 ? 'زايد' : 'سمنة' };
}

/* ============================== settings ============================== */
// Settings are a normal record, so they're backed up and come back after a reinstall like everything else.
// effort: how hard each set was, as 'rpe' (6–10) or 'rir' (reps left), or 'off'. suggest: the next-weight line.
// missed: the «فاتك تمرين» card and the ✕ on missed days. specials: whether a routine's set count includes the
// warm-up, drop and failure sets ('in') or they come on top ('extra'). dayEnd: the hour after midnight the
// training day ends at.
const PREF_DEFAULTS = { rest: 90, restSound: true, wake: false, coach: true, step: 2.5, plates: true, bar: 20, weekStart: 6, theme: 'auto', effort: 'off', suggest: true, missed: true, specials: 'in', dayEnd: 4 };
const TEXT_PREFS = new Set(['theme', 'effort', 'specials']);
const DAY_END = [[0, '12 الليل'], [2, '2 الفجر'], [4, '4 الفجر'], [6, '6 الصبح']];
function prefs() {
  const r = R.get('prefs');
  return Object.assign({}, PREF_DEFAULTS, live(r) && r.values ? r.values : {});
}
function setPref(k, v) {
  const r = R.get('prefs') || { id: 'prefs', type: 'prefs', values: {} };
  r.values = Object.assign({}, r.values, { [k]: v });
  save(r);
  applyTheme();
}
// The theme is also kept in localStorage so the page paints in it before the database opens.
function applyTheme() {
  const t = prefs().theme;
  const fixed = t === 'light' || t === 'dark';
  if (fixed) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  try { if (fixed) localStorage.setItem('tamarini-theme', t); else localStorage.removeItem('tamarini-theme'); } catch (e) {}
}

// Bodyweight exercises: the weight typed is what's added on top of the body, or with a minus what an assisted
// machine takes off (0 = body only). A set beats another with more weight (less help), or the same and more
// reps. Other exercises compare weight.
const isBw = (exId) => !!exInfo(exId).bw;
const beats = (a, b, bw) => a.w > b.w || (bw && a.w === b.w && a.r > b.r);
// How an exercise is measured: 'w' weight × reps (a bar too), 'bw' bodyweight, 'hold' seconds, 'cardio' minutes
// and kilometers. kindOfEx takes the exercise itself, as a shared plan carries it.
const kindOfEx = (e) => (!e ? 'w' : e.hold ? 'hold' : e.cardio ? 'cardio' : e.bw ? 'bw' : 'w');
const kindOf = (exId) => kindOfEx(exInfo(exId));
const isTimed = (k) => k === 'hold' || k === 'cardio';
// A routine's target is in the exercise's own unit: reps, seconds held, or cardio minutes. This many seconds each.
const UNIT_SEC = { hold: 1, cardio: 60 };
// The rules for comparing the sets of one exercise. top: is a the better set to show for a workout. better: does a
// beat the best so far. record: is a a new record over b (a weighted lift needs more weight than a best that had
// weight). Held: longer. Cardio: farther, or as far and longer (so without distances, longer).
const rulesCache = new Map();
function rulesFor(exId) {
  const k = kindOf(exId);
  if (rulesCache.has(k)) return rulesCache.get(k);
  let r;
  if (k === 'hold') { const b = (a, o) => (a.sec || 0) > (o.sec || 0); r = { k, top: b, better: b, record: b }; }
  else if (k === 'cardio') { const b = (a, o) => (a.km || 0) > (o.km || 0) || ((a.km || 0) === (o.km || 0) && (a.sec || 0) > (o.sec || 0)); r = { k, top: b, better: b, record: b }; }
  else {
    const bw = k === 'bw';
    r = { k, top: (a, o) => beats(a, o, true), better: (a, o) => beats(a, o, bw), record: bw ? (a, o) => beats(a, o, true) : (a, o) => o.w > 0 && a.w > o.w };
  }
  rulesCache.set(k, r);
  return r;
}
const minTxt = (sec) => String(round1(sec / 60));
const bw2s = (n) => (n > 0 ? `+${round2(n)}` : n < 0 ? `−${round2(-n)}` : '');
const extraTxt = (w) => (w > 0 ? `+${round2(w)} كجم` : w < 0 ? `مساعدة ${round2(-w)} كجم` : 'بوزن جسمك بس');
// How a finished set reads: 60×8, or for bodyweight 8 (reps), +10×6 (10 kg added) and −20×6 (20 kg of help).
// Held: 1:30. Cardio: 20 د · 3.1 كم, read right to left (dirOf says which way a set's text runs).
// k is the exercise's kind; true and false still mean bodyweight or not.
const setTxt = (x, k) => {
  if (k === true) k = 'bw';
  if (k === 'hold') return mmss((x.sec || 0) * 1000);
  if (k === 'cardio') return [x.sec ? `${minTxt(x.sec)} د` : '', x.km ? `${round2(x.km)} كم` : ''].filter(Boolean).join(' · ') || '0 د';
  return k === 'bw' ? (x.w ? `${bw2s(x.w)}×${x.r}` : String(x.r)) : `${w2s(x.w) || 0}×${x.r}`;
};
const dirOf = (k) => (k === 'cardio' ? 'rtl' : 'ltr');
const effortTxt = (x) => (x.rpe ? ` @${x.rpe}` : x.rir != null ? ` RIR ${x.rir}` : '');
// A row of sets for an Arabic line: first set on the right, each one kept left-to-right inside.
// A warm-up reads (40×10), a drop set and a set to failure carry د or ف, and the effort follows: 80×8 @8.
const setsHTML = (sets, k) => { const d = dirOf(k === true ? 'bw' : k); return sets.map((x) => (x.t === 'w' ? `<bdi dir="${d}" class="wu">(${setTxt(x, k)}${effortTxt(x)})</bdi>`
  : `<bdi dir="${d}">${setTxt(x, k)}${effortTxt(x)}</bdi>${x.t ? `<sub class="st">${x.t === 'd' ? 'د' : 'ف'}</sub>` : ''}`)).join(' · '); };
// A routine's sets × target, in the exercise's unit: 4 × 8, 3 × 0:45, 1 × 20 د. e is the exercise. Every kind
// reads left to right, so the sets stay on the same side down a list.
const targetPlain = (e, sets, reps, sp = '') => { const k = kindOfEx(e); return `${sets}${sp}×${sp}${!reps ? '–' : k === 'hold' ? mmss(reps * 1000) : k === 'cardio' ? `${reps} د` : reps}`; };
const targetHTML = (e, sets, reps) => `<span class="num" dir="ltr">${targetPlain(e, sets, reps, ' ')}</span>`;

// Was workout `o` before workout `ref`? Editing an old workout compares it with what came before it.
const isBefore = (o, ref) => o.id !== ref.id && (o.date < ref.date || (o.date === ref.date && (o.startedAt || 0) < (ref.startedAt || 0)));
function lastSetsFor(exId, ref) {
  for (const s of sessionsDesc()) {
    if (!isBefore(s, ref)) continue;
    const it = s.items.find((i) => i.ex === exId && i.sets.some((x) => x.done));
    if (it) return { date: s.date, sets: it.sets.filter((x) => x.done) };
  }
  return null;
}
// The newest note on this exercise from an earlier workout, however long ago.
function lastNoteFor(exId, ref) {
  for (const s of sessionsDesc()) {
    if (!isBefore(s, ref)) continue;
    const it = s.items.find((i) => i.ex === exId && i.note && i.note.trim());
    if (it) return { date: s.date, note: it.note.trim() };
  }
  return null;
}
function history(exId) {
  const out = [], rl = rulesFor(exId);
  for (const s of sessionsDesc().reverse()) {
    for (const it of s.items) {
      if (it.ex !== exId) continue;
      const d = working(it.sets);
      if (!d.length) continue;
      const top = d.reduce((a, b) => (rl.top(b, a) ? b : a));
      const e1Set = d.reduce((a, b) => (est1rm(b.w, b.r) > est1rm(a.w, a.r) ? b : a)); // the set the 1RM estimate comes from
      out.push({
        date: s.date, sid: s.id, top, sets: it.sets.filter((x) => x.done && hasAmount(x)), note: (it.note || '').trim(),
        e1: est1rm(e1Set.w, e1Set.r), e1Set,
        reps: Math.max(...d.map((x) => x.r)),
      });
    }
  }
  let best = null;
  for (const h of out) {
    h.pr = !!best && rl.record(h.top, best);
    if (!best || rl.better(h.top, best)) best = h.top;
  }
  return out;
}
// One chronological pass: which sessions set a new record on any exercise.
function prsBySession() {
  const best = new Map();
  const out = new Map();
  for (const s of sessionsDesc().reverse()) {
    for (const it of s.items) {
      const d = working(it.sets);
      if (!d.length) continue;
      const rl = rulesFor(it.ex);
      const top = d.reduce((a, b) => (rl.top(b, a) ? b : a));
      const prev = best.get(it.ex);
      if (prev && rl.record(top, prev) && !(out.get(s.id) || []).some((p) => p.ex === it.ex)) {
        if (!out.has(s.id)) out.set(s.id, []);
        out.get(s.id).push({ ex: it.ex, top, prev });
      }
      if (!prev || rl.better(top, prev)) best.set(it.ex, top);
    }
  }
  return out;
}
function prText(p) {
  const k = kindOf(p.ex);
  if (isTimed(k)) return `${setTxt(p.top, k)}، كان ${setTxt(p.prev, k)}`;
  if (!isBw(p.ex)) return `${round2(p.top.w)} كجم، كان ${round2(p.prev.w)}`;
  if (p.top.w === p.prev.w) return `${cnt(p.top.r, 'rep')}، كان ${p.prev.r}`;
  return `${extraTxt(p.top.w)}، كان ${extraTxt(p.prev.w)}`;
}

// Plates per side for the bar weight in settings, IWF colors.
const PLATES = [[25, '--plate-25'], [20, '--plate-20'], [15, '--plate-15'], [10, '--plate-10'], [5, '--plate-5'], [2.5, '--plate-2'], [1.25, '--plate-1']];
function platesHTML(total) {
  const { plates, bar } = prefs();
  if (!plates || !total || total < bar) return '';
  if (total === bar) return `<span>البار لحاله، ${bar} كجم</span>`;
  let side = round2((total - bar) / 2);
  const counts = [];
  for (const [p, c] of PLATES) {
    let n = 0;
    while (side >= p - 1e-9) { n++; side = round2(side - p); }
    if (n) counts.push([p, c, n]);
  }
  let h = '<span>لكل جهة:</span>';
  for (const [p, c, n] of counts) h += `<span class="plate" dir="ltr"><i style="background:var(${c})"></i>${p}${n > 1 ? ` ×${n}` : ''}</span>`;
  if (side > 0.001) h += `<span>والباقي ${side} ما يطلع بالصفائح</span>`;
  return h;
}

/* ============================== motivation ============================== */
// One line under the workout's progress bar. It changes only when a set is ticked, and says
// something that fits the moment: a new record, the last set, an exercise done, halfway.
const COACH = {
  start: [
    'يلا بسم الله، أول جولة تفتح الباقي',
    'اليوم يوم شغل، وجسمك جاهز',
    'إحماء زين، وبعدها نكسر الحديد',
    'ركّز على الحركة الصح، والوزن يجي بعدين',
    'أصعب شي إنك تجي النادي، وأنت جيت. يلا!',
  ],
  set: [
    'كفو! كمّل على نفس الرتم',
    'جولة ورا جولة، كذا تنبني العضلة',
    'قوي! خذ نفسك وارجع',
    'عاش! الحديد ما يكذب',
    'كل جولة تقرّبك من هدفك',
    'شد حيلك، أنت قدها',
    'تعب اليوم قوة بكرة',
    'استمر، السر كله في الاستمرار',
    'ولا أروع، خلّ الراحة قصيرة',
    'زين! اشرب موية وكمّل',
    'جسمك يتعب، بس عقلك اللي يقرر',
    'ما أحد بيرفعها عنك، يلا الجولة الجاية',
    'الثبات أهم من الوزن، وأنت ثابت',
    'تمام التمام، كمّل',
  ],
  half: [
    'خلّصت النص! النص الثاني أسهل',
    'نص التمرين راح، باقي القليل',
    'وصلت النص، لا توقف الحين',
  ],
  last: [
    'آخر جولة! طلّع كل اللي فيك',
    'باقي جولة وحدة، خلّها أحسن وحدة',
    'آخر وحدة، وبعدها ترتاح وضميرك مرتاح',
  ],
  exDone: [
    'خلّصت {ex}! يلا على اللي بعده',
    '{ex} خلص ✓ كمّل على نفس القوة',
    'شطبت {ex}، أحسنت',
  ],
  pr: [
    'رقم جديد في {ex}! {w} كجم 🔥',
    '{w} كجم في {ex}! أثقل من أي مرة قبل 💪',
    'كسرت رقمك في {ex}: {w} كجم!',
  ],
  prReps: [
    'رقم جديد في {ex}: {r} 🔥',
    '{r} في {ex}! أكثر من أي مرة قبل 💪',
    'كسرت رقمك في {ex}: {r}!',
  ],
  // Held longer or gone farther than ever: {v} is «1:30» or «20 د · 3.1 كم».
  prVal: [
    'رقم جديد في {ex}: {v} 🔥',
    '{ex}: {v}! أحسن من أي مرة قبل 💪',
    'كسرت رقمك في {ex}: {v}!',
  ],
  // An assisted bodyweight lift with less help than ever: {a} is «مساعدة 15 كجم» or «بوزن جسمك بس».
  prHelp: [
    'رقم جديد في {ex}: {a} 🔥',
    'مساعدة أقل من أي مرة في {ex}: {a} 💪',
    'جسمك يقوى! {ex}: {a}',
  ],
  allDone: [
    'خلّصت كل الجولات! اضغط «إنهاء التمرين» تحت',
    'كل الجولات خلصت 💪 اضغط «إنهاء التمرين» وارتاح',
  ],
};
const coachOn = () => prefs().coach;
const recentLines = [];
function pickLine(kind, vars = {}) {
  const pool = COACH[kind];
  const fresh = pool.filter((t) => !recentLines.includes(t));
  const t = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
  recentLines.push(t);
  if (recentLines.length > 6) recentLines.shift();
  return t.replace(/\{ex\}/g, vars.ex || '').replace(/\{w\}/g, vars.w == null ? '' : String(round2(vars.w)))
    .replace(/\{r\}/g, vars.r == null ? '' : cnt(vars.r, 'rep')).replace(/\{a\}/g, vars.a || '').replace(/\{v\}/g, vars.v || '');
}
// The best finished set for this exercise in the workouts before `ref` (null if none).
function bestBefore(exId, ref) {
  const rl = rulesFor(exId);
  let best = null;
  for (const s of sessions()) {
    if (!isBefore(s, ref)) continue;
    for (const it of s.items) if (it.ex === exId) for (const x of working(it.sets)) if (!best || rl.better(x, best)) best = x;
  }
  return best;
}
// Called right after set j of exercise i was ticked. Returns { text, pr }.
function lineAfterSet(s, i, j) {
  const it = s.items[i], x = it.sets[j];
  const name = exInfo(it.ex).name;
  const total = totalSets(s), dn = doneSets(s);
  const bw = isBw(it.ex), rl = rulesFor(it.ex);
  const prev = bestBefore(it.ex, s);
  const bestToday = it.sets.every((o, k) => k === j || !o.done || o.t === 'w' || rl.better(x, o));
  // A warm-up is never a record.
  if (prev && hasAmount(x) && x.t !== 'w' && bestToday && rl.record(x, prev)) {
    if (isTimed(rl.k)) return { text: pickLine('prVal', { ex: name, v: setTxt(x, rl.k) }), pr: true };
    // Same added weight as the best so far (earlier today included) means the record is in reps.
    const bestSoFar = it.sets.reduce((b, o, k) => (k !== j && o.done && o.t !== 'w' && beats(o, b, bw) ? o : b), prev);
    const text = bw && x.w === bestSoFar.w ? pickLine('prReps', { ex: name, r: x.r })
      : bw && x.w <= 0 ? pickLine('prHelp', { ex: name, a: extraTxt(x.w) })
      : pickLine('pr', { ex: name, w: x.w });
    return { text, pr: true };
  }
  if (dn === total) return { text: pickLine('allDone') };
  if (it.sets.every((o) => o.done)) return { text: pickLine('exDone', { ex: name }) };
  if (total - dn === 1) return { text: pickLine('last') };
  if (dn - 1 < total / 2 && dn >= total / 2) return { text: pickLine('half') };
  return { text: pickLine('set') };
}

/* ============================== sync (Google Sheets via Apps Script) ============================== */
// Every change is safe in IndexedDB the moment it's made; the upload is the off-phone copy.
// To keep mobile data low, a workout in progress uploads at most every 10 minutes and once more
// when it's finished, and the phone only downloads on open (at most every 30 minutes) or on request.
const EDIT_SYNC_MS = 20000;
const WORKOUT_SYNC_MS = 10 * 60000;
const PULL_EVERY_MS = 30 * 60000;

const Sync = {
  conf: null, lastPull: 0, lastPullAt: 0, busy: false, again: false, timer: 0, due: 0, error: '', fails: 0,

  // "<web app url>#<key>"
  parse(link) {
    const raw = String(link || '').replace(/\s+/g, '');
    const at = raw.search(/https?:\/\//);
    const s = at > 0 ? raw.slice(at) : raw;
    const i = s.lastIndexOf('#');
    if (i < 0) return null;
    const url = s.slice(0, i), key = s.slice(i + 1);
    const okUrl = /^https:\/\/\S+$/.test(url) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url);
    return okUrl && key.length >= 8 ? { url, key } : null;
  },
  // Throttle, not debounce: a later request never pushes back an upload that's already due.
  schedule(ms) {
    if (!this.conf) return;
    const due = Date.now() + ms;
    if (this.timer && this.due <= due) return;
    clearTimeout(this.timer);
    this.due = due;
    this.timer = setTimeout(() => { this.timer = 0; this.run(); }, ms);
  },
  async call(body, conf = this.conf, keepalive = false) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 30000);
    try {
      const payload = JSON.stringify(Object.assign({}, body, { key: conf.key }));
      // text/plain keeps this a "simple" request, so Apps Script needs no CORS preflight.
      const res = await fetch(conf.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: payload,
        signal: ctl.signal,
        cache: 'no-store',
        redirect: 'follow',
        keepalive: keepalive && payload.length < 60000,
      });
      if (res.status === 404) throw new Error('not_found');
      const txt = await res.text();
      let j = null;
      try { j = JSON.parse(txt); } catch (e) { throw new Error('bad_response'); }
      if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
      return j;
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('timeout');
      if (e instanceof TypeError) throw new Error('network');
      throw e;
    } finally {
      clearTimeout(t);
    }
  },
  async run(opts = {}) {
    if (!this.conf) return 0;
    if (this.busy) { this.again = true; return 0; }
    clearTimeout(this.timer);
    this.timer = 0;
    flushPending();
    const ids = [...outbox];
    const missing = ids.filter((id) => !R.has(id));
    const todo = ids.filter((id) => R.has(id));
    const doPull = !!opts.pull || Date.now() - this.lastPullAt > PULL_EVERY_MS;
    if (!todo.length && !doPull) { await clearOutbox(missing); renderSyncState(); return 0; }
    this.busy = true;
    renderSyncState();
    let got = 0;
    let tooBig = false;
    try {
      await clearOutbox(missing);
      for (let i = 0; i < todo.length; i += 80) {
        const sent = todo.slice(i, i + 80).map((id) => {
          const r = R.get(id);
          return { id: r.id, type: r.type, updatedAt: r.updatedAt || 0, deleted: !!r.deleted, data: r };
        });
        const res = await this.call({ op: 'push', records: sent }, this.conf, opts.keepalive);
        const refused = new Set(res.rejected || []);
        if (refused.size) tooBig = true;
        await clearOutbox(sent.filter((s) => { const cur = R.get(s.id); return !refused.has(s.id) && cur && cur.updatedAt === s.updatedAt; }).map((s) => s.id));
      }
      if (doPull) {
        const res = await this.call({ op: 'pull', since: this.lastPull });
        const incoming = [];
        for (const rec of res.records || []) {
          const d = sane(rec && rec.data);
          if (!d) continue;
          const local = R.get(d.id);
          if (!local || (d.updatedAt || 0) > (local.updatedAt || 0)) incoming.push(d);
        }
        if (incoming.length) {
          await writeRecords(incoming, false);
          for (const d of incoming) R.set(d.id, d);
          got = incoming.length;
        }
        this.lastPull = res.serverTime || this.lastPull;
        this.lastPullAt = Date.now();
      }
      await setMeta('sync', { url: this.conf.url, key: this.conf.key, lastPull: this.lastPull, lastOk: Date.now() });
      this.error = tooBig ? 'too_big' : '';
      this.fails = 0;
      if (got) { redateSessions(); safeRender(); } // the other phone may have changed when the day ends
    } catch (e) {
      this.error = navigator.onLine === false ? 'offline' : (e && e.message) || 'failed';
      // A wrong link stays wrong: don't spend data retrying it until the app is opened again.
      if (!['bad_key', 'not_found', 'bad_response'].includes(this.error)) {
        this.fails += 1;
        this.schedule(Math.min(15 * 60000, 30000 * 2 ** (this.fails - 1)));
      }
    } finally {
      this.busy = false;
      renderSyncState();
      if (this.again) { this.again = false; this.schedule(1500); }
    }
    return got;
  },
};

function syncState() {
  if (!meta.sync) return { s: 'off', short: 'بدون نسخ', long: 'النسخ الاحتياطي مو مفعّل' };
  if (Sync.busy) return { s: 'busy', short: 'يرفع…', long: 'يرفع التغييرات…' };
  if (Sync.error === 'bad_key') return { s: 'err', short: 'خطأ', long: 'المفتاح في الرابط غلط. الصق الرابط الصحيح.' };
  if (Sync.error === 'not_found' || Sync.error === 'bad_response') return { s: 'err', short: 'خطأ', long: 'رابط المزامنة ما يشتغل. افتح جدولك من الكمبيوتر، ومن قائمة «تماريني» اختر «رابط المزامنة»، والصقه هنا من «غيّر الرابط».' };
  if (Sync.error === 'too_big') return { s: 'err', short: 'خطأ', long: 'فيه تمرين كبير مرة ما قبله الجدول. احفظ ملف نسخة من تحت عشان ما يضيع.' };
  const n = outbox.size;
  if (n && Sync.error === 'offline') return { s: 'wait', short: 'ينتظر النت', long: `${cnt(n, 'chg')} تنتظر الإنترنت، وبترتفع لحالها` };
  if (n && Sync.error) return { s: 'wait', short: 'ينتظر', long: `${cnt(n, 'chg')} ما ارتفعت للحين. بنعيد المحاولة لحالنا.` };
  if (n) return { s: 'wait', short: 'بيرتفع', long: `${cnt(n, 'chg')} محفوظة على الجوال، وبترتفع خلال دقايق` };
  if (Sync.error && Sync.error !== 'offline') return { s: 'wait', short: 'ينتظر', long: 'ما قدرنا نتأكد من آخر نسخة. بنعيد المحاولة.' };
  const last = meta.sync.lastOk;
  return { s: 'ok', short: 'محفوظ', long: last ? `كل شي محفوظ. آخر مزامنة ${ago(last)}` : 'كل شي محفوظ' };
}
function renderSyncState() {
  const st = syncState();
  const dot = $('#syncDot');
  dot.dataset.s = st.s;
  $('#syncDotText').textContent = st.short;
  dot.hidden = UI.screen === 'setup';
  const box = $('.sync-state', main);
  if (box) { box.dataset.s = st.s; box.querySelector('span').textContent = st.long; }
}

async function connect(link) {
  const msgEl = $('#link-msg');
  const say = (t, cls) => { if (msgEl) { msgEl.textContent = t; msgEl.className = 'msg ' + (cls || ''); } };
  const conf = Sync.parse(link);
  if (!conf) {
    say(/\/exec$/.test(String(link).trim())
      ? 'هذا رابط Web app بس، بدون المفتاح. رابط المزامنة تلقاه في جدولك: قائمة «تماريني» ثم «رابط المزامنة»، وفي آخره علامة # ومفتاح طويل.'
      : 'الرابط مو صحيح. لازم يكون رابط Apps Script وبعده علامة # والمفتاح.', 'err');
    return null;
  }
  say('يتصل…');
  try {
    await Sync.call({ op: 'ping' }, conf);
  } catch (e) {
    const why = {
      bad_key: 'المفتاح غلط. تأكد إنك نسخت الرابط كامل.',
      not_found: 'الرابط ما يفتح، غالبًا انقص وقت النسخ. انسخه من جديد من جدولك: قائمة «تماريني» ثم «رابط المزامنة».',
      bad_response: 'الرابط يفتح صفحة ثانية مو جدولك. تأكد إن النشر مضبوط على Anyone، وانسخ الرابط من قائمة «تماريني».',
      timeout: 'الجدول ما رد. جرّب مرة ثانية بعد شوي.',
    };
    say(navigator.onLine === false ? 'ما فيه إنترنت. الربط يحتاج إنترنت أول مرة بس.' : why[e.message] || 'ما قدرنا نوصل للرابط. تأكد إنه منسوخ كامل وإن السكربت منشور.', 'err');
    return null;
  }
  while (Sync.busy) await sleep(200);
  Sync.conf = conf;
  Sync.lastPull = 0;
  Sync.error = '';
  Sync.fails = 0;
  UI.linkDraft = '';
  await setMeta('sync', { url: conf.url, key: conf.key, lastPull: 0, lastOk: 0 });
  // The sheet gets a full copy of whatever is already on this phone.
  const all = [...R.values()];
  if (all.length) { await writeRecords(all, true); for (const r of all) outbox.add(r.id); }
  say('يرجّع بياناتك…');
  const got = await Sync.run({ pull: true });
  if (Sync.error) say('انربط، بس صار خطأ وقت المزامنة. بنعيد المحاولة لحالنا.', 'err');
  else say('انربط.', 'ok');
  return { got };
}

async function seedIfEmpty() {
  if (hasUserData()) return false;
  const recs = seedRecords();
  await writeRecords(recs, true);
  for (const r of recs) { R.set(r.id, r); outbox.add(r.id); }
  Sync.schedule(3000);
  return true;
}

/* ============================== file backup ============================== */
async function exportBackup() {
  flushPending();
  const data = { app: 'tamarini', version: 1, exportedAt: new Date().toISOString(), records: [...R.values()] };
  const name = `tamarini-backup-${todayKey()}.json`;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });
      toast('إذا اخترت «حفظ في الملفات»، احفظه في iCloud Drive');
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
async function importBackup(file) {
  let data = null;
  try { data = JSON.parse(await file.text()); } catch (e) {}
  const recs = data && data.app === 'tamarini' && Array.isArray(data.records) ? data.records.map(sane).filter(Boolean) : [];
  if (!recs.length) { toast('هذا الملف مو نسخة من تماريني'); return; }
  const apply = recs.filter((r) => { const l = R.get(r.id); return !l || (r.updatedAt || 0) > (l.updatedAt || 0); });
  if (apply.length) {
    await writeRecords(apply, true);
    for (const r of apply) { R.set(r.id, r); outbox.add(r.id); }
    redateSessions();
    Sync.schedule(1000);
  }
  if (!meta.setup) await setMeta('setup', true);
  toast(apply.length ? `رجّعنا ${ofCnt(apply.length, 'rec')}` : 'كل اللي في الملف موجود عندك');
  if (UI.screen !== 'setup') render();
  else { go('today'); if (UI.planIn) openPlanIn(); }
}

/* ============================== UI state ============================== */
const UI = {
  tab: 'today', screen: 'today', stack: [],
  sessionId: null, draft: null, pickFor: null, pickQuery: '', newExFor: null,
  setPanel: null, // '<session id>:<exercise>:<set>' whose type/effort panel is open
  recAll: false, shareCache: null, // { key, file } the finished workout's picture, made ahead of the tap
  cantToday: false, // «ما أقدر أتمرّن اليوم» is open under today's workout
  shareWhat: null, // { kind: 'plan' } or { kind: 'routine', id }: what the share screen is showing
  planIn: null, planDraft: '', planErr: '', // a plan read from a link, the link being pasted, and why it failed
  progEx: null, progRange: 90, progMetric: 'load', linkEdit: false, dirtyRender: false, coach: null, linkDraft: '', rest: null,
  bodyRange: 90, bodyDate: null, bodyMore: false, bodyProfile: false, bodyMeasure: null, bodyAll: false,
  bodyDraft: null, // { date, vals } typed into the body form but not saved yet, so a re-render keeps it
  exProg: null, exProgY: null, // the exercise whose progress page is open, and how far the workout was scrolled
  month: null, // 'YYYY-MM' on the month summary
};
const isField = (el) => !!el && main.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);

function go(tab) {
  UI.tab = tab; UI.screen = tab; UI.stack = []; UI.linkEdit = false; UI.bodyDate = null; UI.cantToday = false;
  render();
  window.scrollTo(0, 0);
}
function push(screen) {
  UI.stack.push(UI.screen);
  UI.screen = screen;
  render();
  window.scrollTo(0, 0);
}
function back() {
  if (UI.screen === 'routine') commitDraft(true);
  const from = UI.screen;
  UI.screen = UI.stack.pop() || UI.tab;
  render();
  // Back from an exercise's progress to the same spot in the workout.
  if (from === 'exprog' && UI.exProgY != null) { window.scrollTo(0, UI.exProgY); UI.exProgY = null; }
}
function curSession() {
  const s = UI.screen === 'session' ? R.get(UI.sessionId) : activeToday();
  return live(s) ? s : null;
}

// A message at the bottom. With undo, it carries «تراجع» and stays 6 seconds; any later message ends the chance.
let toastT = 0, toastUndo = null;
function toast(t, undo) {
  const el = $('#toast');
  toastUndo = undo || null;
  el.textContent = t;
  if (undo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-undo';
    b.textContent = 'تراجع';
    el.append(b);
  }
  el.classList.toggle('has-undo', !!undo);
  el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.hidden = true; toastUndo = null; }, undo ? 6000 : 2800);
}
$('#toast').addEventListener('click', (e) => {
  if (!e.target.closest('.toast-undo') || !toastUndo) return;
  const fn = toastUndo;
  toastUndo = null;
  clearTimeout(toastT);
  $('#toast').hidden = true;
  fn();
});
// Copies of records as they are now; calling the result puts them back. Saved again, they're newer than the
// deletion, so the restored copy also wins in the backup, even if the deletion went up already.
function snapshot(...recs) {
  const copies = recs.filter(Boolean).map((r) => JSON.parse(JSON.stringify(r)));
  return () => {
    for (const c of copies) {
      const cur = R.get(c.id);
      if (cur) {
        c.updatedAt = Math.max(c.updatedAt || 0, cur.updatedAt || 0);
        for (const k of Object.keys(cur)) delete cur[k];
        Object.assign(cur, c);
        save(cur);
      } else save(c);
    }
  };
}
// Two taps for anything that deletes: the first arms the button, the second acts.
function armed(btn, label) {
  if (btn.dataset.armed === '1') return true;
  const old = btn.innerHTML;
  btn.dataset.armed = '1';
  btn.classList.add('armed');
  if (label) btn.textContent = label;
  setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ''; btn.classList.remove('armed'); btn.innerHTML = old; } }, 3500);
  return false;
}

/* ============================== render ============================== */
function render() {
  UI.dirtyRender = false;
  applyTheme(); // settings may have just arrived from the backup

  const v = SCREENS[UI.screen]();
  $('#title').textContent = v.title;
  $('#subtitle').textContent = v.subtitle || '';
  $('#back').hidden = !v.back;
  $('#tabs').hidden = !v.tabs;
  main.classList.toggle('no-tabs', !v.tabs);
  main.innerHTML = v.html;
  for (const b of document.querySelectorAll('#tabs [data-tab]')) {
    if (b.dataset.tab === UI.tab && v.tabs) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('#gear').hidden = UI.screen === 'setup' || UI.screen === 'settings';
  renderSyncState();
  tickRest();
  syncWakeLock();
  // A finished workout's picture is drawn now, so «شارك» can open the share sheet straight from the tap.
  const sb = main.querySelector('[data-act="share-sum"]');
  const ss = sb && R.get(sb.dataset.sid);
  if (live(ss)) setTimeout(() => prepareShare(ss).catch(() => {}), 300);
  const mb = main.querySelector('[data-act="share-month"]');
  if (mb) setTimeout(() => prepareMonth(mb.dataset.m).catch(() => {}), 300);
}
function safeRender() {
  if (isField(document.activeElement)) UI.dirtyRender = true; else render();
}

/* ---------- setup ---------- */
function screenSetup() {
  const html = `<div class="setup">
    ${iosLinkNote() || (UI.planIn ? '<div class="banner"><span>وصلك جدول من رابط. ابدأ من تحت، وبنعرضه لك على طول عشان تضيفه.</span></div>' : '')}
    <h2>هلا! هذا «تماريني»</h2>
    <p>جدول تمارينك، وجولاتك، وتقدّم أوزانك. يشتغل في النادي حتى بدون إنترنت.</p>
    <section class="card form">
      <p><b>عندك رابط مزامنة؟</b> اربطه عشان ينحفظ تقدمك في جدول Google Sheets في حسابك، وما يضيع لو حذفت التطبيق. ولو كان لك بيانات قبل، بترجع كلها.</p>
      <label for="sync-link">رابط المزامنة
        <textarea class="field" id="sync-link" data-f="link" rows="3" placeholder="https://script.google.com/macros/s/…/exec#…" autocapitalize="off" autocomplete="off" spellcheck="false">${esc(UI.linkDraft)}</textarea>
      </label>
      <button class="btn primary block" type="button" data-act="setup-connect">اربط وابدأ</button>
      <p class="msg" id="link-msg" role="status"></p>
      <a class="link" href="help.html">ما عندك رابط؟ هذي طريقة تسويه</a>
    </section>
    <div class="or">أو</div>
    <button class="btn quiet block" type="button" data-act="setup-skip">ابدأ بدون نسخ احتياطي</button>
    <p class="fine">بدون الرابط، تقدمك يكون على هذا الجوال بس. تقدر تضيف الرابط بعدين من تبويب «السجل».</p>
    <button class="link" type="button" data-act="import">عندي ملف نسخة احتياطية</button>
    <input type="file" id="import-file" accept=".json,application/json" hidden>
  </div>`;
  return { title: 'تماريني', subtitle: 'أول مرة', html };
}

/* ---------- today ---------- */
// The dates from today to the week's end whose routine was changed by postponing or by «خلّه يوم راحة».
// Days already gone stay as they were lived.
function weekChanges() {
  const p = dayPlan(), t = todayKey(), we = addDays(weekStart(t), 6);
  return p ? Object.keys(p.days).filter((k) => k >= t && k <= we).sort() : [];
}
// Back to the weekly schedule from today on: after «رجّع الجدول الأصلي», or when the schedule itself is edited.
// restoreMisses also brings back the misses that postponing had moved; the skipped ones stay skipped.
function dropPostponed(restoreMisses) {
  const p = dayPlan(), t = todayKey(), ws = weekStart(t);
  const moved = (r) => Object.keys(r.skipped).filter((k) => restoreMisses && r.skipped[k] === 2 && k >= ws);
  if (!p || (!Object.keys(p.days).some((k) => k >= t) && !moved(p).length)) return;
  saveDayPlan((r) => {
    for (const k of Object.keys(r.days)) if (k >= t) delete r.days[k];
    for (const k of moved(r)) delete r.skipped[k];
  });
}
// Under the week's circles when the week was changed: the coming days that moved, and the way back.
function replanHTML() {
  const t = todayKey();
  if (!weekChanges().length) return '';
  const moved = weekChanges().filter((k) => k > t).map((k) => ({ k, now: routineFor(k), was: routineOnDay(dateOf(k).getDay()) })).filter((x) => (x.now && x.now.id) !== (x.was && x.was.id));
  return `<div class="replan">
    <p class="fine"><b>جدول هالأسبوع معدّل.</b> ${moved.length ? 'الأيام الجاية:' : 'الأسبوع الجاي يرجع مثل ما هو.'}</p>
    ${moved.length ? `<ul class="plan-list">${moved.map((x) => `<li><span>${x.k === addDays(t, 1) ? 'بكرة' : DAY_NAME[dateOf(x.k).getDay()]}</span><span>${x.now ? esc(x.now.name) : 'راحة'}</span></li>`).join('')}</ul>` : ''}
    <div><button class="link" type="button" data-act="plan-reset">رجّع الجدول الأصلي</button></div>
  </div>`;
}
function weekCard() {
  const t = todayKey(), ws = weekStart(t), trained = trainedDates(), sc = streaks().cur, planned = plannedDays();
  const missed = new Set(prefs().missed === false ? [] : weekMisses().map((m) => m.date));
  let cells = '', got = 0, lost = 0, sets = 0, vol = 0;
  for (let i = 0; i < 7; i++) {
    const k = addDays(ws, i), dow = dateOf(k).getDay();
    const tr = trained.has(k), miss = !tr && missed.has(k);
    if (tr) got++;
    if (miss) lost++;
    cells += `<div class="day ${tr ? 'trained' : miss ? 'missed' : ''} ${routineFor(k) ? 'planned' : 'rest'} ${k === t ? 'today' : ''}"><span>${DAY_SHORT[dow]}</span><b>${miss ? '✕' : '✓'}</b></div>`;
  }
  const we = addDays(ws, 6);
  for (const s of sessions()) if (s.date >= ws && s.date <= we) { sets += doneSets(s); vol += volume(s); }
  return `<section class="card">
    <div class="sec-title flush"><h2>هالأسبوع</h2><span class="num">${got} من ${planned}</span></div>
    <div class="week" role="img" aria-label="تمرّنت ${cnt(got, 'day')} من ${ofCnt(planned, 'day')} مخطط لها هالأسبوع${lost ? `، وفاتك ${cnt(lost, 'day')}` : ''}">${cells}</div>
    <div class="week-sum"><span>${got ? cnt(got, 'day') + ' في النادي' : 'ما تمرّنت للحين هالأسبوع'}${lost ? ` · فاتك ${cnt(lost, 'day')}` : ''}</span><span class="muted num">${cnt(sets, 'set')} · ${kg(vol)}</span></div>
    ${sc >= 2 ? `<p class="fine streak">🔥 سلسلتك ${ofCnt(sc, 'week')} متتالية. لا تكسرها!</p>` : ''}
    ${replanHTML()}
  </section>`;
}
// A planned workout from earlier this week that wasn't done: do it today, postpone the week behind it, or let it go.
function missedCard() {
  const miss = openMisses();
  if (!miss.length) return '';
  const t = todayKey(), we = addDays(weekStart(t), 6);
  const from = trainedDates().has(t) ? addDays(t, 1) : t; // today is taken once a workout is done in it
  const when = (d) => (d === addDays(t, -1) ? 'أمس' : `يوم ${DAY_NAME[dateOf(d).getDay()]}`);
  return `<section class="card missed">
    <p class="eyebrow">${miss.length === 1 ? 'فاتك تمرين' : `فاتك ${cnt(miss.length, 'ex')}`}</p>
    <ul class="missed-list">${miss.map((m) => `<li><div><b>${esc(m.rt.name)}</b><span>${when(m.date)}</span></div><button class="btn primary" type="button" data-act="start" data-rt="${m.rt.id}">سوّه اليوم</button></li>`).join('')}</ul>
    <div class="btn-row">
      ${from < we ? '<button class="btn quiet" type="button" data-act="missed-shift">أجّل الجدول</button>' : ''}
      <button class="btn quiet" type="button" data-act="missed-skip">${miss.length === 1 ? 'تخطّاه' : 'تخطّاهم'}</button>
    </div>
    ${from < we ? `<p class="fine">«أجّل الجدول» يخلّي «${esc(miss[0].rt.name)}» تمرين ${from === t ? 'اليوم' : 'بكرة'}، ويأجّل باقي تمارين الأسبوع بعده.</p>` : ''}
  </section>`;
}
// Under today's «ابدأ التمرين»: a way out for a day you can't train, before it turns into a missed one.
function cantTodayHTML(t) {
  if (!UI.cantToday) return '<div class="cant"><button class="link" type="button" data-act="cant-today">ما أقدر أتمرّن اليوم</button></div>';
  const last = t === addDays(weekStart(t), 6);
  return `<div class="cant open">
    <p class="fine"><b>يصير.</b> وش نسوي بتمرين اليوم؟</p>
    <div class="btn-row">
      ${last ? '' : '<button class="btn quiet" type="button" data-act="today-postpone">أجّله لبكرة</button>'}
      <button class="btn quiet" type="button" data-act="today-rest">خلّه يوم راحة</button>
    </div>
    <p class="fine">${last ? 'اليوم آخر يوم في أسبوعك، فما فيه يوم يتأجّل له.' : '«أجّله لبكرة» يأجّل معه باقي تمارين الأسبوع يوم. والأسبوع الجاي يرجع جدولك مثل ما هو.'}</p>
    <div><button class="link" type="button" data-act="cant-today">إلغاء</button></div>
  </div>`;
}
function doneCard(s) {
  const mins = s.finishedAt && s.startedAt ? Math.max(1, Math.round((s.finishedAt - s.startedAt) / 60000)) : 0;
  return `<section class="card done-today">
    <h3>خلّصت تمرين اليوم: ${esc(s.name)}</h3>
    <p class="small num">${cnt(doneSets(s), 'set')} · ${loadTxt(s)}${mins && (volume(s) || sessionKm(s)) ? ` · ${cnt(mins, 'min')}` : ''}</p>
    <div><button class="link" type="button" data-act="open-session" data-sid="${s.id}">افتح التمرين</button></div>
  </section>`;
}
// A nudge to weigh in when the last weigh-in is over a week old. «لاحقًا» hides it for 3 days on this phone.
function weighCard() {
  const t = todayKey();
  if (meta.bodySnooze && meta.bodySnooze > t) return '';
  const last = weighIns().slice(-1)[0];
  if (last && last.date > addDays(t, -7)) return '';
  return `<section class="card weigh">
    <div class="sec-title flush"><h2>سجّل وزنك</h2></div>
    <p class="fine">${last ? `آخر مرة سجّلته ${fmtDay(last.date)}، وكان ${round1(last.kg)} كجم.` : 'سجّله مرة بالأسبوع، وتشوف تقدّمه في تبويب «التقدّم».'}</p>
    <div class="weigh-row">
      <input class="field" data-body="kg" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${esc(bodyDraftFor(t).kg || '')}" placeholder="${last ? round1(last.kg) : 'كم كيلو؟'}" aria-label="وزنك اليوم بالكيلو">
      <button class="btn primary" type="button" data-act="body-save">سجّل</button>
    </div>
    <div><button class="link" type="button" data-act="body-snooze">لاحقًا</button></div>
  </section>`;
}
function screenToday() {
  const t = todayKey();
  const act = activeToday();
  if (act) return screenSession(act, true);
  const rt = routineFor(t);
  const doneToday = sessionsDesc().filter((s) => s.date === t && s.finishedAt);
  let h = '';
  if (storageBroken) h += '<div class="banner"><span>التخزين على الجوال مو شغال، يمكن لأنك فاتح الصفحة في التصفح الخاص. افتح التطبيق من الشاشة الرئيسية.</span></div>';
  else if (!meta.sync) h += '<div class="banner"><span>تقدمك محفوظ على هذا الجوال بس. فعّل النسخ الاحتياطي عشان ما يضيع لو حذفت التطبيق.</span><button type="button" data-act="go" data-to="log">فعّله</button></div>';
  for (const s of doneToday) h += doneCard(s);
  h += missedCard() + recapCard();
  const plan = dayPlan(), moved = !!plan && t in plan.days; // today's workout isn't the weekly schedule's
  if (rt) {
    h += `<section class="card hero">
      <p class="eyebrow">${doneToday.length ? 'تمرين اليوم حسب الجدول' : moved ? 'تمرين اليوم، بعد التأجيل' : 'تمرين اليوم'}</p>
      <h2>${esc(rt.name)}</h2>
      <p class="sub">${cnt(rt.items.length, 'ex')} · ${cnt(routineSets(rt), 'set')}</p>
      <ul class="plan-list">${rt.items.map((it) => `<li><span>${esc(exInfo(it.ex).name)}</span>${targetHTML(exInfo(it.ex), it.sets, it.reps)}</li>`).join('')}</ul>
      <button class="btn primary block" type="button" data-act="start" data-rt="${rt.id}">${doneToday.some((s) => s.routine === rt.id) ? 'ابدأه مرة ثانية' : 'ابدأ التمرين'}</button>
      ${doneToday.length ? '' : cantTodayHTML(t)}
    </section>`;
  } else {
    h += `<section class="card hero is-rest">
      <p class="eyebrow">اليوم</p>
      <h2>يوم راحة</h2>
      <p class="sub">${moved && routineOnDay(dateOf(t).getDay()) ? 'خلّيت اليوم راحة بدل تمرينه. وإذا غيّرت رايك، «رجّع الجدول الأصلي» تحت، أو اختر تمرين.' : 'العضل يكبر وأنت مرتاح. وإذا تبي تتمرّن، اختر تمرين من تحت.'}</p>
    </section>`;
  }
  h += weighCard() + weekCard();
  const others = routines().filter((r) => !rt || r.id !== rt.id);
  h += `<div class="sec-title"><h2>تمرين ثاني</h2></div><div class="choice-list">
    ${others.map((r) => `<button class="choice" type="button" data-act="start" data-rt="${r.id}"><span>${esc(r.name)}</span><span>${cnt(r.items.length, 'ex')}</span></button>`).join('')}
    <button class="choice" type="button" data-act="start" data-rt=""><span>تمرين حر</span><span>تختار التمارين بنفسك</span></button>
  </div>`;
  // After midnight and before the day's end, it's still yesterday's training day: the title says so.
  const late = dayOf(Date.now()) !== keyOf(new Date());
  return { title: 'اليوم', subtitle: fmt(F.long, t) + (late ? ` · يومك لين ${DAY_END.find(([h]) => h === prefs().dayEnd)?.[1] || prefs().dayEnd}` : ''), html: h, tabs: true };
}

/* ---------- session ---------- */
const TYPE_NAME = { '': 'عادية', w: 'إحماء', d: 'دروب سيت', f: 'للفشل' };
const TYPE_MARK = { w: 'إ', d: 'د', f: 'ف' };
const REST_CHOICES = [60, 90, 120, 180, 240, 300];
// Under a set (opened by tapping its number): its type, and how hard it was when that's on in settings.
function setPanelHTML(it, i, j) {
  const x = it.sets[j], eff = prefs().effort;
  let h = `<div class="set-panel" data-sp="${i}:${j}">
    <div class="seg full" role="group" aria-label="نوع الجولة ${j + 1}">${[['', 'عادية'], ['w', 'إحماء'], ['d', 'دروب'], ['f', 'للفشل']].map(([t, l]) => `<button type="button" data-act="set-type" data-i="${i}" data-j="${j}" data-t="${t}" aria-pressed="${(x.t || '') === t}">${l}</button>`).join('')}</div>`;
  if (eff === 'rpe' || eff === 'rir') {
    const cur = eff === 'rpe' ? x.rpe : x.rir;
    h += `<div class="effort"><span>${eff === 'rpe' ? 'الصعوبة (RPE)' : 'كم عدّة كان باقي (RIR)'}</span>
      <div class="chips" role="group" aria-label="${eff === 'rpe' ? 'صعوبة' : 'العدّات الباقية في'} الجولة ${j + 1}">${(eff === 'rpe' ? [6, 7, 8, 9, 10] : [0, 1, 2, 3, 4]).map((v) => `<button type="button" data-act="set-effort" data-i="${i}" data-j="${j}" data-v="${v}" aria-pressed="${cur === v}">${eff === 'rir' && v === 4 ? '4+' : v}</button>`).join('')}</div></div>
      <p class="fine">${eff === 'rpe' ? '10 يعني ما تقدر ولا عدّة زيادة، و8 يعني باقي لك عدّتين.' : '0 يعني ما تقدر ولا عدّة زيادة، و2 يعني باقي لك عدّتين.'}</p>`;
  }
  return h + '</div>';
}
// The next step for an exercise, from last time's working sets (no warm-ups or drop sets): every set at the top
// weight reached the target reps (the routine's, else 12) → a step more weight; otherwise the same weight and the
// reps to aim for. Three workouts in a row without beating what came before them → a lighter week.
function suggestFor(s, it) {
  if (!prefs().suggest || s.finishedAt || isTimed(kindOf(it.ex))) return null;
  const prev = history(it.ex).filter((h) => { const o = R.get(h.sid); return o && isBefore(o, s); });
  if (!prev.length) return null;
  const bw = isBw(it.ex), step = prefs().step;
  const score = (h) => (bw ? h.top : est1rm(h.top.w, h.top.r));
  if (prev.length >= 4) {
    const before = prev.slice(0, -3), recent = prev.slice(-3);
    const better = bw ? (a, b) => beats(a, b, true) : (a, b) => a > b;
    const bestBefore = before.reduce((a, h) => (better(score(h), a) ? score(h) : a), score(before[0]));
    if (!recent.some((h) => better(score(h), bestBefore))) {
      const top = prev[prev.length - 1].top.w;
      const light = Math.round((top * 0.6) / step) * step;
      return { text: bw || light <= 0 ? 'أرقامك هنا ثابتة آخر 3 مرات. خذ أسبوع أخف، بعدّات وجولات أقل، وبعدها ارجع.'
        : `أرقامك هنا ثابتة آخر 3 مرات. جرّب أسبوع تخفيف بحوالي ${round2(light)} كجم، وبعدها ارجع لوزنك.`, deload: true };
    }
  }
  const ws = prev[prev.length - 1].sets.filter((x) => x.t !== 'w' && x.t !== 'd');
  if (!ws.length) return null;
  const W = Math.max(...ws.map((x) => x.w));
  const atW = ws.filter((x) => x.w === W);
  const goal = (it.target && it.target.reps) || 12;
  if (atW.every((x) => x.r >= goal)) {
    const next = round2(W + step);
    const text = bw && W < 0 ? (next >= 0 ? `كمّلت ${cnt(goal, 'rep')} في كل الجولات. جرّبها بدون مساعدة.` : `كمّلت ${cnt(goal, 'rep')} في كل الجولات. قلّل المساعدة إلى ${round2(-next)} كجم.`)
      : bw && W === 0 ? `كمّلت ${cnt(goal, 'rep')} في كل الجولات. جرّب تضيف ${step} كجم.`
      : `كمّلت ${cnt(goal, 'rep')} في كل الجولات آخر مرة. جرّب ${next} كجم.`;
    return { text, w: next };
  }
  const most = Math.max(...atW.map((x) => x.r));
  return { text: `${bw && W === 0 ? 'حاول' : 'نفس الوزن، وحاول'} توصل ${cnt(goal, 'rep')} في كل الجولات. آخر مرة أكثر شي ${most}.` };
}
// The number boxes of one set, by how the exercise is measured: weight and reps, seconds held (one box across
// both columns), or cardio minutes and kilometers.
function setFieldsHTML(x, i, j, k) {
  const box = (act, f, val, label, mode, step) => `<div class="stepper${k === 'hold' ? ' span2' : ''}">
        <button type="button" data-act="${act}+" data-i="${i}" data-j="${j}" aria-label="زِد ${label} ${step}">+</button>
        <input class="field" data-f="${f}" data-i="${i}" data-j="${j}" dir="ltr" inputmode="${mode}" enterkeyhint="done" autocomplete="off" value="${val}" placeholder="0" aria-label="${label}">
        <button type="button" data-act="${act}-" data-i="${i}" data-j="${j}" aria-label="نقّص ${label} ${step}">−</button>
      </div>`;
  if (k === 'hold') return box('s', 'sec', x.sec || '', `ثواني الجولة ${j + 1}`, 'numeric', '5 ثواني');
  if (k === 'cardio') return box('m', 'min', x.sec ? minTxt(x.sec) : '', `دقايق الجولة ${j + 1}`, 'decimal', 'دقيقة')
    + box('k', 'km', x.km ? round2(x.km) : '', `كيلومترات الجولة ${j + 1}`, 'decimal', '0.1 كم');
  const bw = k === 'bw';
  return `<div class="stepper">
        <button type="button" data-act="w+" data-i="${i}" data-j="${j}" aria-label="زِد وزن الجولة ${j + 1} ${prefs().step} كجم">+</button>
        <input class="field${bw ? ' bw' : ''}" data-f="w" data-i="${i}" data-j="${j}" dir="ltr" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${bw ? bw2s(x.w) : w2s(x.w)}" placeholder="${bw ? 'وزن الجسم' : '0'}" aria-label="${bw ? 'الوزن الزايد، أو المساعدة بالسالب، في الجولة' : 'وزن الجولة'} ${j + 1} بالكيلو">
        <button type="button" data-act="w-" data-i="${i}" data-j="${j}" aria-label="نقّص وزن الجولة ${j + 1} ${prefs().step} كجم">−</button>
      </div>
      <div class="stepper">
        <button type="button" data-act="r+" data-i="${i}" data-j="${j}" aria-label="زِد عدّة في الجولة ${j + 1}">+</button>
        <input class="field" data-f="r" data-i="${i}" data-j="${j}" inputmode="numeric" enterkeyhint="done" autocomplete="off" value="${x.r || ''}" placeholder="0" aria-label="عدّات الجولة ${j + 1}">
        <button type="button" data-act="r-" data-i="${i}" data-j="${j}" aria-label="نقّص عدّة من الجولة ${j + 1}">−</button>
      </div>`;
}
const SET_HEAD = { w: ['الوزن (كجم)', 'العدّات'], bw: ['+ زايد / − مساعدة', 'العدّات'], hold: ['الوقت (ثانية)'], cardio: ['الوقت (دقيقة)', 'المسافة (كم)'] };
function exCard(s, it, i) {
  const info = exInfo(it.ex);
  const dn = it.sets.filter((x) => x.done).length;
  const bw = !!info.bw, k = kindOfEx(info);
  const last = lastSetsFor(it.ex, s);
  const lastTxt = last
    ? `آخر مرة، ${fmt(F.dm, last.date)}${bw ? '، وزن الجسم' : ''}: <span class="num">${setsHTML(last.sets, k)}</span>`
    : 'أول مرة تسجّل هذا التمرين';
  const prevNote = lastNoteFor(it.ex, s);
  const hasHist = history(it.ex).length > 0; // the name opens the exercise's progress
  const sug = suggestFor(s, it);
  const applied = sug && sug.w != null && it.sets.every((x) => x.done || x.t === 'w' || x.w === sug.w);
  const cur = it.sets.find((x) => !x.done) || it.sets[it.sets.length - 1];
  const p = prefs(), eff = p.effort === 'rpe' || p.effort === 'rir';
  // Set numbers count the working sets; a warm-up, a drop set and a set to failure show إ, د and ف instead.
  let n = 0;
  const marks = it.sets.map((x) => (x.t === 'w' ? TYPE_MARK.w : (n++, x.t ? TYPE_MARK[x.t] : String(n))));
  const restNow = it.rest && it.rest !== p.rest ? it.rest : 0;
  const restSel = `<select class="rest-pick" data-f="ex-rest" data-i="${i}" aria-label="الراحة بعد كل جولة في ${esc(info.name)}">
    <option value="">⏱ ${p.rest ? mmss(p.rest * 1000) : 'بدون'}</option>
    ${REST_CHOICES.filter((v) => v !== p.rest).map((v) => `<option value="${v}" ${v === restNow ? 'selected' : ''}>⏱ ${mmss(v * 1000)}</option>`).join('')}</select>`;
  const rows = it.sets.map((x, j) => `
    <div class="set-row ${x.done ? 'done' : ''}">
      <button type="button" class="n num${x.t ? ' t-' + x.t : ''}" data-act="set-panel" data-i="${i}" data-j="${j}" aria-expanded="${UI.setPanel === `${s.id}:${i}:${j}`}" aria-label="الجولة ${j + 1}، ${TYPE_NAME[x.t || '']}${effortTxt(x)}. اضغط ${eff ? 'لنوعها وصعوبتها' : 'لنوعها'}">${marks[j]}</button>
      ${setFieldsHTML(x, i, j, k)}
      <button type="button" class="check" data-act="toggle" data-i="${i}" data-j="${j}" aria-pressed="${x.done}" aria-label="خلّصت الجولة ${j + 1}">${ICON.check}</button>
    </div>${UI.setPanel === `${s.id}:${i}:${j}` ? setPanelHTML(it, i, j) : ''}`).join('');
  const target = it.target && it.target.sets ? ` · الهدف ${targetHTML(info, it.target.sets, it.target.reps)}` : '';
  const hint = i === 0 && !s.finishedAt && !meta.setHintSeen && it.sets.length
    ? `<p class="fine set-hint">اضغط رقم الجولة عشان تخليها إحماء أو دروب أو للفشل${eff ? '، وتسجّل صعوبتها' : ''}. الإحماء ما ينحسب في أرقامك.</p>` : '';
  return `<article class="card ex-card ${dn && dn === it.sets.length ? 'complete' : ''}">
    <div class="ex-head">
      <div><h3>${hasHist ? `<button class="ex-name" type="button" data-act="ex-prog" data-ex="${it.ex}">${esc(info.name)} <span class="ex-go">تقدّمه ‹</span></button>` : esc(info.name)}</h3><span class="tag">${esc(info.muscle)}${bw ? ' · وزن الجسم' : k === 'hold' ? ' · بالوقت' : ''}${target}</span></div>
      <div class="ex-side"><span class="count num">${dn} / ${it.sets.length}</span>${s.finishedAt ? '' : restSel}</div>
    </div>
    <p class="last">${lastTxt}</p>
    ${sug ? `<p class="suggest${sug.deload ? ' deload' : ''}">${sug.text}${sug.w != null && !applied ? ` <button class="link" type="button" data-act="apply-suggest" data-i="${i}">طبّق</button>` : applied ? ' <span class="ok">✓</span>' : ''}</p>` : ''}
    ${prevNote ? `<p class="ex-note"><b>ملاحظتك، ${fmt(F.dm, prevNote.date)}:</b> ${esc(prevNote.note)}</p>` : ''}
    ${hint}
    <div class="sets">
      ${it.sets.length ? `<div class="set-row set-head${k === 'hold' ? ' head-hold' : ''}"><span>#</span>${SET_HEAD[k].map((t) => `<span>${t}</span>`).join('')}<span></span></div>` : ''}
      ${rows}
    </div>
    <p class="plates" data-plates="${i}">${info.bar && cur ? platesHTML(cur.w) : ''}</p>
    <label class="note-box" id="note-${i}" ${it.note ? '' : 'hidden'}><span>ملاحظة تطلع لك المرة الجاية</span>
      <textarea class="field note-field" data-f="note" data-i="${i}" rows="2" maxlength="500" placeholder="مثلًا: الكرسي على رقم 4، أو جرّب قبضة أعرض">${esc(it.note || '')}</textarea></label>
    <div class="card-actions">
      <button class="link" type="button" data-act="add-set" data-i="${i}">+ جولة</button>
      ${it.note ? '' : `<button class="link" type="button" data-act="note" data-i="${i}">+ ملاحظة</button>`}
      ${s.finishedAt ? '' : `<button class="link" type="button" data-act="swap-ex" data-i="${i}">بدّل</button>`}
      ${it.sets.length ? `<button class="link del" type="button" data-act="del-set" data-i="${i}">حذف آخر جولة</button>` : ''}
      <button class="link del" type="button" data-act="remove-ex" data-i="${i}">شيل التمرين</button>
    </div>
  </article>`;
}
const sessionMins = (s) => (s.finishedAt && s.startedAt ? Math.max(1, Math.round((s.finishedAt - s.startedAt) / 60000)) : 0);
// Kilometers in a workout's cardio sets (warm-ups left out, like the kilos).
const sessionKm = (s) => s.items.reduce((a, it) => a + working(it.sets).reduce((b, x) => b + (x.km || 0), 0), 0);
// A workout's size: the kilos lifted, or for cardio alone the kilometers (else the minutes).
function loadTile(s) {
  const v = volume(s), km = sessionKm(s);
  return !v && km ? ['الكيلومترات', String(round2(km))] : ['مجموع الكيلوات', Math.round(v).toLocaleString('en-US')];
}
function loadTxt(s) {
  const v = volume(s), km = sessionKm(s), mins = sessionMins(s);
  return v || (!km && !mins) ? kg(v) : km ? `${round2(km)} كم` : cnt(mins, 'min');
}
function summaryCard(s) {
  const prs = prsBySession().get(s.id) || [];
  const mins = sessionMins(s);
  const nb = badgesFrom(s);
  return `<section class="card">
    <div class="sec-title flush"><h2>ملخّص التمرين</h2></div>
    <div class="summary">
      <div><b>${doneSets(s)}</b><span>الجولات</span></div>
      <div><b>${loadTile(s)[1]}</b><span>${loadTile(s)[0]}</span></div>
      <div><b>${mins || '–'}</b><span>الدقايق</span></div>
    </div>
    ${prs.length ? `<ul class="plan-list pr-list">${prs.map((p) => `<li><span><span class="pr-chip">رقم جديد</span> ${esc(exInfo(p.ex).name)}</span><span class="num">${prText(p)}</span></li>`).join('')}</ul>` : ''}
    ${nb.length ? `<ul class="plan-list badge-list">${nb.map(([, icon, name]) => `<li><span><span class="pr-chip">شارة جديدة</span> ${name}</span><span aria-hidden="true">${icon}</span></li>`).join('')}</ul>` : ''}
    ${doneSets(s) ? `<button class="btn quiet block" type="button" data-act="share-sum" data-sid="${s.id}">شارك الملخص كصورة</button>` : ''}
    ${!live(R.get(s.routine)) && s.items.some((it) => it.sets.length) ? `<button class="btn quiet block" type="button" data-act="save-as-rt" data-sid="${s.id}">احفظه كتمرين يومي</button>` : ''}
  </section>`;
}
/* ---------- share card ---------- */
// A workout's picture is drawn again once the workout changes.
const shareKey = (s) => `${s.id}:${s.updatedAt}`;
// A 1080-wide picture: the app's name and a date on top, a big title, and helpers that draw down the page.
// done() trims it to what was drawn (square at least) and makes the JPEG.
function sharePic(title, when) {
  const W = 1080, H = 1350, P = 80, R0 = W - P;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const fam = getComputedStyle(document.body).fontFamily;
  const font = (px, wt = 700) => { g.font = `${wt} ${px}px ${fam}`; };
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#15171A'); bg.addColorStop(1, '#1D2434');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'alphabetic';
  const pic = { W, H, y: P + 40 };
  font(34, 800); g.fillStyle = '#7FA2F6'; g.fillText('تماريني 💪', R0, pic.y);
  g.textAlign = 'left'; font(32, 600); g.fillStyle = '#9BA0A8'; g.fillText(when, P, pic.y);
  g.textAlign = 'right';
  pic.y += 110; font(76, 800); g.fillStyle = '#ECEDEF';
  let name = title;
  while (g.measureText(name).width > W - 2 * P && name.length > 4) name = name.slice(0, -2);
  g.fillText(name === title ? name : name + '…', R0, pic.y);
  pic.y += 60;
  // A row of three tiles: [label, value].
  pic.tiles = (list) => {
    const tw = (W - 2 * P - 2 * 30) / 3;
    list.forEach(([label, val], k) => {
      const x = R0 - k * (tw + 30);
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.beginPath();
      if (g.roundRect) g.roundRect(x - tw, pic.y, tw, 170, 28); else g.rect(x - tw, pic.y, tw, 170); // older Safari
      g.fill();
      font(64, 800); g.fillStyle = '#ECEDEF'; g.textAlign = 'center'; g.fillText(val, x - tw / 2, pic.y + 95);
      font(30, 600); g.fillStyle = '#9BA0A8'; g.fillText(label, x - tw / 2, pic.y + 145);
    });
    g.textAlign = 'right';
    pic.y += 170 + 30;
  };
  pic.gap = (n) => { pic.y += n; };
  pic.head = (text, color) => { font(40, 800); g.fillStyle = color; g.fillText(text, R0, pic.y); pic.y += 66; };
  // A label on the right and its value on the left; cardio's «20 د · 3 كم» is drawn right to left.
  pic.line = (label, value, dir = 'ltr') => {
    font(38, 700); g.fillStyle = '#ECEDEF'; g.textAlign = 'right'; g.direction = 'rtl'; g.fillText(label, R0, pic.y);
    font(38, 800); g.textAlign = 'left'; g.direction = dir; g.fillText(value, P, pic.y);
    g.textAlign = 'right'; g.direction = 'rtl';
    pic.y += 64;
  };
  pic.room = (n) => pic.y < H - n;
  // New badges under a green heading, one a line, as many as fit.
  pic.badges = (list) => {
    if (!list.length || !pic.room(200)) return;
    pic.head(list.length === 1 ? 'شارة جديدة' : 'شارات جديدة', '#4FC987');
    for (const b of list.slice(0, 3)) { if (!pic.room(100)) break; pic.line(`${b[1]} ${b[2]}`, ''); }
    pic.gap(20);
  };
  pic.done = () => {
    const out = document.createElement('canvas');
    out.width = W; out.height = Math.min(H, Math.max(1080, pic.y + P));
    out.getContext('2d').drawImage(c, 0, 0);
    return new Promise((res) => out.toBlob((bl) => res(bl), 'image/jpeg', 0.92));
  };
  return pic;
}
// The finished workout: minutes, sets, kilos (or kilometers), records, the best set of each exercise, new badges.
function drawShare(s) {
  const pic = sharePic(s.name, fmt(F.long, s.date));
  pic.tiles([['الدقايق', String(sessionMins(s) || '–')], ['الجولات', String(doneSets(s))], loadTile(s)]);
  pic.gap(60);
  const prs = prsBySession().get(s.id) || [];
  if (prs.length) {
    pic.head('أرقام جديدة 🔥', '#EBBC4D');
    for (const p of prs.slice(0, 3)) { const k = kindOf(p.ex); pic.line(exInfo(p.ex).name, setTxt(p.top, k), dirOf(k)); }
    pic.gap(20);
  }
  const best = s.items.map((it) => { const d = working(it.sets), rl = rulesFor(it.ex); return d.length ? { it, top: d.reduce((a, b) => (rl.top(b, a) ? b : a)) } : null; }).filter(Boolean);
  if (best.length) {
    pic.head('أفضل جولة في كل تمرين', '#7FA2F6');
    for (const b of best.slice(0, prs.length ? 4 : 6)) { if (!pic.room(200)) break; const k = kindOf(b.it.ex); pic.line(exInfo(b.it.ex).name, setTxt(b.top, k), dirOf(k)); }
  }
  pic.gap(10);
  pic.badges(badgesFrom(s));
  return pic.done();
}
// Pictures are drawn ahead of the tap, because iPhone only opens the share sheet straight from a tap.
// One is kept: a workout's, or a month's.
async function preparePic(key, draw, name) {
  if (UI.shareCache && UI.shareCache.key === key) return UI.shareCache;
  const blob = await draw();
  if (!blob) return null;
  UI.shareCache = { key, file: new File([blob], name, { type: 'image/jpeg' }) };
  return UI.shareCache;
}
const prepareShare = (s) => preparePic(shareKey(s), () => drawShare(s), `tamarini-${s.date}.jpg`);
// The share sheet with the picture, or without one (a computer) a download.
async function shareFile(c) {
  if (!c) { toast('ما قدرنا نجهّز الصورة'); return; }
  if (navigator.canShare && navigator.canShare({ files: [c.file] })) {
    try { await navigator.share({ files: [c.file] }); } catch (e) {
      // iPhone opens the share sheet only straight from a tap; the picture is ready for the next one.
      if (e && e.name === 'NotAllowedError') toast('الصورة جاهزة، اضغط «شارك» مرة ثانية');
      else if (!e || e.name !== 'AbortError') toast('ما انفتحت المشاركة');
    }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(c.file);
  a.download = c.file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast('نزّلنا الصورة');
}
/* ---------- rest timer ---------- */
// Starts when a set is ticked (unless it was the last one) and counts down in the workout header.
let audioCtx = null;
// The exercise's own rest wins over the one in settings.
function startRest(s, it) {
  const p = prefs();
  const secs = (it && it.rest) || p.rest;
  if (!secs || s.finishedAt || doneSets(s) >= totalSets(s)) { UI.rest = null; return; }
  UI.rest = { sid: s.id, until: Date.now() + secs * 1000, total: secs * 1000, rang: false };
  // Sound can only start from a tap, so the audio is opened now for the beep later.
  if (p.restSound) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { audioCtx = null; }
  }
}
function restBox(s) {
  if (!UI.rest || UI.rest.sid !== s.id || s.finishedAt) return '';
  return `<div class="rest-box" id="rest" role="timer" aria-live="off">
    <div class="rest-row"><span id="rest-label">الراحة</span><b id="rest-time"></b><button class="link" type="button" data-act="rest-skip">تخطّي</button></div>
    <div class="bar rest-bar"><i id="rest-fill"></i></div>
  </div>`;
}
const mmss = (ms) => { const t = Math.ceil(ms / 1000); return `${Math.floor(t / 60)}:${pad(t % 60)}`; };
function tickRest() {
  const box = $('#rest', main);
  const r = UI.rest;
  if (!r) { if (box) box.remove(); return; }
  const left = r.until - Date.now();
  if (left <= 0 && !r.rang) {
    r.rang = true;
    // Coming back to the app long after the rest ended shouldn't beep.
    if (left > -3000 && document.visibilityState === 'visible') restOver();
  }
  if (left <= -8000) { UI.rest = null; if (box) box.remove(); return; }
  if (!box) return;
  box.classList.toggle('over', left <= 0);
  $('#rest-time', box).textContent = left > 0 ? mmss(left) : 'يلا!';
  $('#rest-label', box).textContent = left > 0 ? 'الراحة' : 'خلصت الراحة، الجولة الجاية';
  $('#rest-fill', box).style.width = `${Math.max(0, Math.min(100, (left / r.total) * 100))}%`;
}
function restOver() {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!prefs().restSound || !audioCtx) return;
  try {
    const t0 = audioCtx.currentTime;
    for (const d of [0, 0.25, 0.5]) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.3, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.18);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0 + d);
      o.stop(t0 + d + 0.2);
    }
  } catch (e) {}
}
setInterval(tickRest, 250);

/* ---------- keep the screen on ---------- */
// Only while an unfinished workout is on screen, and only if the setting is on.
let wakeLock = null, wakeBusy = false;
function workoutOnScreen() {
  if (UI.screen === 'today' || UI.screen === 'exprog') return activeToday();
  if (UI.screen === 'session') { const s = R.get(UI.sessionId); return live(s) && !s.finishedAt ? s : null; }
  return null;
}
async function syncWakeLock() {
  if (wakeBusy || !('wakeLock' in navigator)) return;
  const want = prefs().wake && document.visibilityState === 'visible' && !!workoutOnScreen();
  wakeBusy = true;
  try {
    if (want && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (e) {
    wakeLock = null;
  } finally {
    wakeBusy = false;
  }
}

/* ---------- settings ---------- */
function screenSettings() {
  const p = prefs();
  const seg = (k, opts, label) => `<div class="seg full" role="group" aria-label="${label}">${opts.map(([v, l]) => `<button type="button" data-act="pref" data-k="${k}" data-v="${v}" aria-pressed="${String(p[k]) === String(v)}">${l}</button>`).join('')}</div>`;
  const row = (label, note, control) => `<div class="set-line"><div><b>${label}</b>${note ? `<small>${note}</small>` : ''}</div>${control}</div>`;
  const sw = (k, label, note, disabled) => `<label class="switch-line"><span><b>${label}</b>${note ? `<small>${note}</small>` : ''}</span><input type="checkbox" class="switch" role="switch" data-pref="${k}" ${p[k] ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`;
  const wakeOk = 'wakeLock' in navigator;
  const h = `<section class="card settings">
      <h2 class="set-h">التمرين</h2>
      ${row('مؤقت الراحة', 'يبدأ لحاله كل ما تخلّص جولة، ويطلع فوق تحت شريط التقدّم', seg('rest', [[0, 'إيقاف'], [60, '1:00'], [90, '1:30'], [120, '2:00'], [180, '3:00']], 'مؤقت الراحة'))}
      ${sw('restSound', 'صوت لما تخلص الراحة', 'إذا الجوال على الصامت ما يطلع صوت', !p.rest)}
      ${sw('wake', 'الشاشة تظل شغّالة', wakeOk ? 'وقت التمرين بس، عشان ما تفتح القفل كل جولة' : 'جهازك ما يدعم هذي الخاصية', !wakeOk)}
      ${sw('coach', 'جمل تحفيزية', 'تحت شريط التقدّم وقت التمرين')}
      ${sw('suggest', 'اقتراح الوزن الجاي', 'سطر تحت «آخر مرة» يقول لك تزيد الوزن أو العدّات، أو تاخذ أسبوع أخف')}
      ${sw('missed', 'تنبيه التمرين الفايت', 'بطاقة في «اليوم» لما يفوتك تمرين من جدولك: تسويه، أو تأجّل الجدول، أو تتخطّاه')}
      ${row('صعوبة الجولة', 'بعد كل جولة تختار كم كانت صعبة. RPE من 6 إلى 10، وRIR كم عدّة كان باقي لك', seg('effort', [['off', 'إيقاف'], ['rpe', 'RPE'], ['rir', 'RIR']], 'صعوبة الجولة'))}
      ${row('الإحماء والدروب والفشل', 'لو التمرين اليومي 4 جولات: «من ضمنها» يعطيك 4 جولات بالإحماء، و«زيادة عليها» يعطيك 4 جولات عادية والإحماء فوقها', seg('specials', [['in', 'من ضمنها'], ['extra', 'زيادة عليها']], 'الإحماء والدروب والفشل'))}
      ${row('خطوة زر + و − للوزن', 'كم كيلو يزيد أو ينقص الوزن مع كل ضغطة', seg('step', [[1, '1'], [1.25, '1.25'], [2.5, '2.5'], [5, '5']], 'خطوة الوزن'))}
    </section>
    <section class="card settings">
      <h2 class="set-h">البار والصفائح</h2>
      ${sw('plates', 'حساب الصفائح', 'يقول لك كم صفيحة تحط على كل جهة في تمارين البار')}
      ${row('وزن البار', 'البار الأولمبي 20 كجم، وبار السيدات 15', seg('bar', [[20, '20 كجم'], [15, '15 كجم'], [10, '10 كجم']], 'وزن البار'))}
    </section>
    <section class="card settings">
      <h2 class="set-h">الأسبوع والمظهر</h2>
      ${row('بداية الأسبوع', 'للجدول ولعدّ أيام النادي', seg('weekStart', [[6, 'السبت'], [0, 'الأحد'], [1, 'الاثنين']], 'بداية الأسبوع'))}
      ${row('يوم التمرين ينتهي', 'التمرين بعد 12 الليل وقبل هالساعة ينحسب لليوم اللي قبله، عشان ما تنكسر سلسلتك', seg('dayEnd', DAY_END, 'يوم التمرين ينتهي'))}
      ${row('المظهر', 'تلقائي يمشي مع وضع الجوال', seg('theme', [['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']], 'المظهر'))}
    </section>
    <p class="fine">الإعدادات تنحفظ مع نسختك الاحتياطية، وترجع لو ثبّت التطبيق من جديد.</p>
    <button class="btn danger block" type="button" data-act="reset-prefs">رجّع الإعدادات الافتراضية</button>`;
  return { title: 'الإعدادات', subtitle: 'الراحة، والبار، والمظهر', html: h, back: true };
}

function coachLine(s, dn) {
  if (!coachOn() || s.finishedAt || !s.items.length) return '';
  if (!UI.coach || UI.coach.sid !== s.id) UI.coach = { sid: s.id, text: pickLine(dn ? 'set' : 'start') };
  return `<p class="coach" role="status">${esc(UI.coach.text)}</p>`;
}
function screenSession(s, inline) {
  const total = totalSets(s), dn = doneSets(s);
  let h = `<div class="wk-top">
    <div class="wk-top-row"><h2>${esc(s.name)}</h2><span class="wk-count num">${dn} <small>من ${ofCnt(total, 'set')}</small></span></div>
    <div class="bar"><i style="width:${total ? Math.round((dn / total) * 100) : 0}%"></i></div>
    ${restBox(s)}
    ${coachLine(s, dn)}
  </div>`;
  if (!s.items.length) h += '<p class="empty">ما فيه تمارين للحين. أضف أول تمرين.</p>';
  s.items.forEach((it, i) => { h += exCard(s, it, i); });
  h += '<button class="btn quiet block" type="button" data-act="add-ex">+ أضف تمرين</button>';
  if (!s.finishedAt) {
    h += '<button class="btn primary block" type="button" data-act="finish">إنهاء التمرين</button>';
  } else {
    h += summaryCard(s);
    h += '<button class="btn quiet block" type="button" data-act="reopen">رجّع التمرين مفتوح</button>';
  }
  h += '<button class="btn danger block" type="button" data-act="delete-session">حذف هذا التمرين</button>';
  return {
    title: inline ? 'تمرين اليوم' : fmt(F.long, s.date),
    subtitle: s.startedAt ? `${inline ? fmt(F.long, s.date) + ' · ' : ''}بدأ ${fmt(F.time, s.startedAt)}` : '',
    html: h, tabs: inline, back: !inline,
  };
}
function screenSessionPushed() {
  const s = R.get(UI.sessionId);
  if (!live(s)) { UI.screen = UI.stack.pop() || UI.tab; return SCREENS[UI.screen](); }
  return screenSession(s, false);
}

/* ---------- plan ---------- */
function screenPlan() {
  const sch = scheduleRec();
  const rts = routines();
  const tdow = dateOf(todayKey()).getDay();
  const opts = (sel) => '<option value="">راحة</option>' + rts.map((r) => `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  let h = `<div class="sec-title"><h2>جدول الأسبوع</h2><span>يبدأ ${DAY_NAME[prefs().weekStart]}</span></div>
    <section class="card"><ul class="week-plan">
      ${dayOrder().map((d) => `<li class="${d === tdow ? 'today' : ''}"><label class="dname" for="day-${d}">${DAY_NAME[d]}</label><select class="field" id="day-${d}" data-f="day" data-day="${d}">${opts(sch && sch.days[d])}</select></li>`).join('')}
    </ul>
    ${weekChanges().length ? '<p class="fine replan-note">هالأسبوع معدّل بتأجيل، وهذا جدولك الأصلي. أي تغيير هنا يلغي التأجيل. <button class="link" type="button" data-act="plan-reset">رجّع الجدول الأصلي الحين</button></p>' : ''}
    </section>
    <div class="btn-row"><button class="btn quiet" type="button" data-act="plan-share">شارك الجدول</button><button class="btn quiet" type="button" data-act="plan-in-open">استورد جدول</button></div>`;
  h += `<div class="sec-title"><h2>التمارين اليومية</h2><span>${rts.length}</span></div>`;
  h += rts.length ? rts.map((r) => {
    const days = dayOrder().filter((d) => sch && sch.days[d] === r.id).map((d) => DAY_NAME[d]).join('، ');
    return `<button class="card routine-card" type="button" data-act="edit-routine" data-rt="${r.id}">
      <h3>${esc(r.name)}</h3>
      <p>${cnt(r.items.length, 'ex')} · ${cnt(routineSets(r), 'set')}${days ? ' · ' + days : ''}</p>
    </button>`;
  }).join('') : '<p class="empty">ما عندك تمارين يومية للحين. سوّ أول واحد وحطه في الجدول.</p>';
  h += '<button class="btn quiet block" type="button" data-act="new-routine">+ تمرين يومي جديد</button>';
  const all = exercises();
  h += `<div class="sec-title"><h2>مكتبة التمارين</h2><span>${all.length}</span></div><section class="card">`;
  for (const m of GROUPS) {
    const list = all.filter((e) => e.muscle === m);
    if (!list.length) continue;
    h += `<details class="lib-group"><summary><h3>${esc(m)} <span class="muted">(${list.length})</span></h3></summary><ul>
      ${list.map((e) => `<li><span>${esc(e.name)}${kindTag(e)}</span>${e.builtin ? '' : `<button class="link del" type="button" data-act="del-ex" data-ex="${e.id}">حذف</button>`}</li>`).join('')}
    </ul></details>`;
  }
  h += '</section><button class="btn quiet block" type="button" data-act="new-ex">+ أضف تمرين للمكتبة</button>';
  return { title: 'الجدول', subtitle: 'جدول الأسبوع والتمارين اليومية', html: h, tabs: true };
}

/* ---------- sharing a plan ---------- */
// A plan travels inside a link, …/#plan=<base64url of JSON>, so it needs no server. The JSON is
// { v: 1, r: [[name, [[exercise, sets, reps, rest?], …]], …], d: { weekday: index in r }, x: [[name, muscle, kind], …] }.
// An exercise is a built-in id without its b_, or a number: an index into x, the sharer's own exercises
// (kind 1 = Olympic bar, 2 = bodyweight). Weights, notes and workouts stay on the sharer's phone.
function toB64u(s) {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const fromB64u = (c) => new TextDecoder().decode(Uint8Array.from(atob(c.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0)));
// What the share screen shares: one routine, or the week (its routines in week order, with their days).
// With no day set in the weekly schedule, every routine goes, without days.
function shareSubject() {
  const w = UI.shareWhat || { kind: 'plan' };
  if (w.kind === 'routine') { const rt = R.get(w.id); return live(rt) && rt.type === 'routine' ? { rts: [rt], days: false } : null; }
  const rts = [];
  for (const d of dayOrder()) { const rt = routineOnDay(d); if (rt && !rts.includes(rt)) rts.push(rt); }
  if (rts.length) return { rts, days: true };
  return routines().length ? { rts: routines(), days: false } : null;
}
const linkOf = (code) => `${location.origin}${location.pathname}#plan=${code}`;
function planLink(sub) {
  const x = [], xi = new Map();
  const ref = (id) => {
    if (BUILTIN_MAP.has(id)) return id.slice(2);
    const e = R.get(id);
    if (!live(e) || e.type !== 'exercise') return null; // a deleted exercise isn't shared
    if (!xi.has(id)) { xi.set(id, x.length); x.push([e.name, e.muscle, e.bar ? 1 : e.bw ? 2 : e.hold ? 3 : e.cardio ? 4 : 0]); }
    return xi.get(id);
  };
  const p = { v: 1, r: sub.rts.map((rt) => [rt.name, rt.items.map((it) => [ref(it.ex), it.sets, it.reps || 0, ...(it.rest ? [it.rest] : [])]).filter((it) => it[0] != null)]) };
  if (sub.days) { p.d = {}; for (const d of dayOrder()) { const i = sub.rts.indexOf(routineOnDay(d)); if (i >= 0) p.d[d] = i; } }
  if (x.length) p.x = x;
  return linkOf(toB64u(JSON.stringify(p)));
}
// The message that goes with the link, readable on its own. The marks around 4×8 keep it in that order
// inside an Arabic line in any chat app.
function shareText(sub, link) {
  const lines = [];
  if (sub.days) {
    lines.push('جدولي في «تماريني» 💪');
    for (const d of dayOrder()) { const rt = routineOnDay(d); lines.push(`${DAY_NAME[d]}: ${rt ? rt.name : 'راحة'}`); }
  } else if (sub.rts.length === 1) {
    lines.push(`تمرين «${sub.rts[0].name}» من «تماريني» 💪`);
    for (const it of sub.rts[0].items) lines.push(`${exInfo(it.ex).name} ⁦${targetPlain(exInfo(it.ex), it.sets, it.reps)}⁩`);
  } else {
    lines.push('تماريني اليومية في «تماريني» 💪');
    for (const rt of sub.rts) lines.push(`• ${rt.name}`);
  }
  return [...lines, '', 'افتح الرابط وضيفه عندك:', link].join('\n');
}
// Reads a plan out of a link, a whole pasted message, or a bare code. It comes from someone else, so every
// field is checked: { rts: [{ name, items: [{ ex, sets, reps, rest? }] }], days: { weekday: routine } or null,
// lost: exercises it couldn't place, code }. ex is a built-in exercise, or { name, muscle, bar, bw } to add.
function readPlan(text) {
  const m = /plan=([\w-]{8,})/.exec(text) || /^\s*([\w-]{40,})\s*$/.exec(text);
  if (!m || m[1].length > 40000) return null;
  let p = null;
  try { p = JSON.parse(fromB64u(m[1])); } catch (e) { return null; }
  if (!p || p.v !== 1 || !Array.isArray(p.r)) return null;
  const str = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 60);
  const own = (Array.isArray(p.x) ? p.x : []).slice(0, 100).map((e) => (Array.isArray(e) && str(e[0]) && GROUPS.includes(e[1]) ? { name: str(e[0]), muscle: e[1], bar: e[2] === 1, bw: e[2] === 2, hold: e[2] === 3, cardio: e[2] === 4 } : null));
  let lost = 0;
  const all = p.r.slice(0, 14).map((r) => {
    if (!Array.isArray(r) || !Array.isArray(r[1]) || !str(r[0])) return null;
    const items = [];
    for (const it of r[1].slice(0, 40)) {
      const ex = !Array.isArray(it) ? null : typeof it[0] === 'number' ? own[it[0]] : BUILTIN_MAP.get('b_' + it[0]);
      if (!ex) { lost++; continue; }
      // The target's cap by its unit: reps, seconds held, cardio minutes.
      const o = { ex, sets: Math.min(20, Math.max(1, Math.round(toNum(it[1])))), reps: Math.min(ex.hold ? 3600 : ex.cardio ? 600 : 200, Math.round(toNum(it[2]))) };
      const rest = Math.round(toNum(it[3]));
      if (rest > 0 && rest <= 900) o.rest = rest;
      items.push(o);
    }
    return items.length ? { name: str(r[0]), items } : null;
  });
  const rts = all.filter(Boolean);
  if (!rts.length) return null;
  let days = null;
  if (p.d && typeof p.d === 'object') {
    for (let d = 0; d < 7; d++) { const rt = Number.isInteger(p.d[d]) ? all[p.d[d]] : null; if (rt) (days = days || {})[d] = rt; }
  }
  return { rts, days, lost, code: m[1] };
}
// Adds a shared plan's routines, and the sharer's own exercises they use. withDays also makes its week the
// weekly schedule, and clears away the starter routines that were never touched or used. A routine that's
// already here, same name and exercises, isn't added twice. Returns how many routines are new.
function addSharedPlan(plan, withDays) {
  const mine = exercises();
  const idOf = (e) => {
    if (e.id) return e.id;
    let hit = mine.find((m) => norm(m.name) === norm(e.name) && m.muscle === e.muscle && kindOfEx(m) === kindOfEx(e) && !!m.bar === e.bar);
    if (!hit) {
      hit = { id: uid('ex'), type: 'exercise', name: e.name, muscle: e.muscle, bar: e.bar, bw: e.bw, ...(e.hold ? { hold: true } : e.cardio ? { cardio: true } : {}) };
      save(hit); mine.push(hit);
    }
    return hit.id;
  };
  const sig = (name, items) => `${norm(name)}|${items.map((it) => `${it.ex}:${it.sets}:${it.reps || 0}:${it.rest || 0}`).join(',')}`;
  const have = routines(), ids = new Map();
  let added = 0;
  plan.rts.forEach((r, i) => {
    const items = r.items.map((it) => ({ ex: idOf(it.ex), sets: it.sets, reps: it.reps, weight: 0, ...(it.rest ? { rest: it.rest } : {}) }));
    let rec = have.find((o) => sig(o.name, o.items) === sig(r.name, items));
    if (!rec) { rec = { id: uid('rt'), type: 'routine', name: r.name, createdAt: Date.now() + i, items }; save(rec); added++; }
    ids.set(r, rec.id);
  });
  if (withDays && plan.days) {
    const kept = new Set(ids.values()), used = new Set(sessions().map((s) => s.routine));
    for (const o of have) if (o.updatedAt === 1 && !kept.has(o.id) && !used.has(o.id)) { o.deleted = true; save(o); }
    const sch = scheduleRec() || { id: 'schedule', type: 'schedule', days: {} };
    sch.days = {};
    for (let d = 0; d < 7; d++) sch.days[d] = plan.days[d] ? ids.get(plan.days[d]) : null;
    save(sch);
    dropPostponed();
  }
  return added;
}
// it.ex is an exercise id here, or a shared plan's exercise itself.
const exRows = (items, name, cls = '') => `<ul class="plan-list ${cls}">${items.map((it) => `<li><span>${esc(name(it))}</span>${targetHTML(typeof it.ex === 'string' ? exInfo(it.ex) : it.ex, it.sets, it.reps)}</li>`).join('')}</ul>`;
function screenPlanShare() {
  const sub = shareSubject();
  if (!sub) return { title: 'شارك الجدول', html: '<p class="empty">ما فيه شي تشاركه للحين. سوّ تمرين يومي أول من «الجدول».</p>', back: true };
  const one = !sub.days && sub.rts.length === 1;
  const body = sub.days ? `<ul class="plan-list names">${dayOrder().map((d) => { const rt = routineOnDay(d); return `<li><span>${DAY_NAME[d]}</span><span>${rt ? esc(rt.name) : 'راحة'}</span></li>`; }).join('')}</ul>`
    : one ? `<h3>${esc(sub.rts[0].name)}</h3>${exRows(sub.rts[0].items, (it) => exInfo(it.ex).name)}`
    : `<ul class="plan-list names">${sub.rts.map((rt) => `<li><span>${esc(rt.name)}</span><span>${cnt(rt.items.length, 'ex')}</span></li>`).join('')}</ul>`;
  const h = `<section class="card share-what">
      <p class="eyebrow">${sub.days ? 'بتشارك جدول أسبوعك' : one ? 'بتشارك هذا التمرين اليومي' : 'بتشارك تمارينك اليومية'}</p>
      ${body}
      <p class="fine">اللي يفتح الرابط يشوف ${sub.days ? 'الجدول وتمارينه' : 'التمارين'} بجولاتها وعدّاتها، ويضيفها في تطبيقه بضغطة. أوزانك وملاحظاتك وسجل تمارينك ما ينرسلون.</p>
    </section>
    ${navigator.share ? '<button class="btn primary block" type="button" data-act="plan-send">شارك</button>' : ''}
    <button class="btn ${navigator.share ? 'quiet' : 'primary'} block" type="button" data-act="plan-copy">انسخ الرابط</button>
    <section class="card form"><label for="share-link">الرابط
      <textarea class="field" id="share-link" rows="4" readonly>${esc(planLink(sub))}</textarea></label></section>`;
  return { title: sub.days ? 'شارك الجدول' : 'شارك التمرين', subtitle: one ? sub.rts[0].name : 'برابط يفتحه صاحبك', html: h, back: true };
}
// Safari on iPhone keeps its own storage, apart from the app on the home screen: a plan added in Safari never
// reaches the installed app. So a plan link opened in Safari says how to carry it over.
const inIosBrowser = () => (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
  && navigator.standalone !== true && !matchMedia('(display-mode: standalone)').matches;
const iosLinkNote = () => (inIosBrowser() && UI.planIn
  ? '<div class="banner"><span>على الآيفون: اللي ينضاف هنا في Safari ما يوصل «تماريني» اللي على شاشتك الرئيسية. انسخ الرابط، وافتح التطبيق من أيقونته، ومن «الجدول» اضغط «استورد جدول» والصقه. ولو ما ثبّته للحين: زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».</span><button type="button" data-act="plan-copy-in">انسخ الرابط</button></div>' : '');
// «استورد جدول»: a field to paste the link into, then what the link holds, with the buttons that add it.
function screenPlanIn() {
  const p = UI.planIn;
  if (!p) {
    return { title: 'استورد جدول', subtitle: 'من رابط وصلك', back: true, html: `<section class="card form">
      <label for="plan-link">الصق الرابط اللي وصلك
        <textarea class="field" id="plan-link" data-f="plan-link" rows="4" placeholder="https://…#plan=…" autocapitalize="off" autocomplete="off" spellcheck="false">${esc(UI.planDraft)}</textarea></label>
      ${navigator.clipboard && navigator.clipboard.readText ? '<button class="btn quiet block" type="button" data-act="plan-paste">الصق اللي نسخته</button>' : ''}
      <button class="btn primary block" type="button" data-act="plan-read">اعرض الجدول</button>
      <p class="msg err" role="status">${esc(UI.planErr)}</p>
      <p class="fine">صاحبك يضغط «شارك الجدول» في تبويب «الجدول» عنده ويرسل لك الرابط. الصق الرسالة كلها، أو الرابط لحاله.</p>
    </section>` };
  }
  const one = !p.days && p.rts.length === 1;
  let h = iosLinkNote();
  const lost =p.lost ? `<p class="fine">بعض تمارين الرابط ما عرفناها (${p.lost})، فما انضافت. حدّث التطبيق عندك وجرّب الرابط مرة ثانية.</p>` : '';
  const add = lost + (p.days
    ? `<button class="btn primary block" type="button" data-act="plan-add" data-days="1">ضيفه وخلّه جدولي</button>
       <button class="btn quiet block" type="button" data-act="plan-add">ضيف التمارين اليومية بس</button>
       <p class="fine">«خلّه جدولي» يغيّر أيام أسبوعك لهذا الجدول. سجلّك ما يتغيّر، وتمارينك اليومية تبقى في «الجدول»، إلا الجاهزة اللي ما لمستها ولا تمرّنت عليها.</p>`
    : `<button class="btn primary block" type="button" data-act="plan-add">${one ? 'ضيفه لتماريني اليومية' : 'ضيفهم لتماريني اليومية'}</button>
       <p class="fine">${one ? 'بعد الإضافة تلقاه في «الجدول» تحت «التمارين اليومية»، وتحطه في اليوم اللي تبيه من «جدول الأسبوع».' : 'بعد الإضافة تلقاهم في «الجدول» تحت «التمارين اليومية»، وتوزّعهم على الأيام من «جدول الأسبوع».'}</p>`);
  // A week's buttons come right under its days: the routines below can be a long scroll.
  if (p.days) h += `<section class="card"><p class="eyebrow">جدول الأسبوع</p><ul class="plan-list names flush">${dayOrder().map((d) => `<li><span>${DAY_NAME[d]}</span><span>${p.days[d] ? esc(p.days[d].name) : 'راحة'}</span></li>`).join('')}</ul></section>${add}`;
  h += `<div class="sec-title"><h2>${one ? 'التمرين اليومي' : 'التمارين اليومية'}</h2><span>${p.rts.length}</span></div>`;
  for (const r of p.rts) h += `<section class="card shared-rt"><h3>${esc(r.name)}</h3><p class="sub">${cnt(r.items.length, 'ex')} · ${cnt(r.items.reduce((a, it) => a + it.sets, 0), 'set')}</p>${exRows(r.items, (it) => it.ex.name, 'flush')}</section>`;
  if (!p.days) h += add;
  return { title: 'جدول وصلك', subtitle: p.days ? 'جدول أسبوع كامل' : one ? p.rts[0].name : 'تمارين يومية', html: h, back: true };
}
function openPlanIn() {
  UI.tab = 'plan'; UI.stack = ['plan']; UI.screen = 'planin';
  render();
  window.scrollTo(0, 0);
}
// A shared plan arrives as …/#plan=<code>. The address is cleaned, so a reload doesn't bring it back.
function takePlanLink() {
  const m = /[#&]plan=([\w-]+)/.exec(location.hash);
  if (!m) return false;
  // window.history: in this file `history` is the exercise's history.
  try { window.history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  const p = readPlan('plan=' + m[1]);
  if (!p) { toast('رابط الجدول ناقص أو خربان. اطلب من صاحبك يرسله مرة ثانية.'); return false; }
  UI.planIn = p;
  return true;
}

/* ---------- routine editor ---------- */
function openRoutine(id) {
  const r = id ? R.get(id) : null;
  UI.draft = r
    ? { id: r.id, name: r.name, items: r.items.map((it) => ({ ...it })), isNew: false, changed: false }
    : { id: uid('rt'), name: '', items: [], isNew: true, changed: false };
  push('routine');
}
function commitDraft(silent) {
  const d = UI.draft;
  if (!d || !d.changed) return true;
  // Leaving the editor keeps the exercises even if the name was left empty.
  const name = d.name.trim() || (silent && d.items.length ? 'تمرين يومي جديد' : '');
  if (!name || !d.items.length) {
    if (!silent) toast(!name ? 'اكتب اسم للتمرين اليومي' : 'أضف تمرين واحد على الأقل');
    return false;
  }
  const rec = R.get(d.id) || { id: d.id, type: 'routine', createdAt: Date.now() };
  rec.name = name;
  rec.items = d.items.map((it) => ({ ex: it.ex, sets: Math.max(1, Math.round(it.sets) || 1), reps: Math.round(it.reps) || 0, weight: round2(it.weight || 0), ...(it.rest ? { rest: it.rest } : {}) }));
  rec.deleted = false;
  save(rec);
  d.changed = false;
  d.isNew = false;
  toast('انحفظ');
  return true;
}
function screenRoutine() {
  const d = UI.draft;
  let h = `<section class="card form"><label for="rt-name">اسم التمرين اليومي
    <input class="field" id="rt-name" data-f="rt-name" value="${esc(d.name)}" placeholder="مثلًا: صدر وتراي" enterkeyhint="done" autocomplete="off"></label></section>`;
  h += `<ol class="rt-items">${d.items.map((it, i) => `<li class="card rt-item">
    <div class="rt-item-head"><h3>${esc(exInfo(it.ex).name)}</h3>
      <div class="rt-tools">
        <button class="icon-btn" type="button" data-act="rt-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="انقله فوق">${ICON.up}</button>
        <button class="icon-btn" type="button" data-act="rt-down" data-i="${i}" ${i === d.items.length - 1 ? 'disabled' : ''} aria-label="انقله تحت">${ICON.down}</button>
        <button class="icon-btn" type="button" data-act="rt-remove" data-i="${i}" aria-label="شيل التمرين">${ICON.x}</button>
      </div>
    </div>
    <div class="rt-fields">
      <label>الجولات<input class="field" data-f="rt-sets" data-i="${i}" inputmode="numeric" value="${it.sets || ''}" autocomplete="off"></label>
      <label>${{ hold: 'الثواني', cardio: 'الدقايق' }[kindOf(it.ex)] || 'العدّات'}<input class="field" data-f="rt-reps" data-i="${i}" inputmode="numeric" value="${it.reps || ''}" autocomplete="off"></label>
      ${isTimed(kindOf(it.ex)) ? '' : `<label>الوزن (كجم)<input class="field" data-f="rt-weight" data-i="${i}" dir="ltr" inputmode="decimal" value="${exInfo(it.ex).bw ? bw2s(it.weight) : w2s(it.weight)}" placeholder="${exInfo(it.ex).bw ? 'وزن الجسم' : '–'}" autocomplete="off"></label>`}
      <label class="rt-rest">الراحة بعد كل جولة<select class="field" data-f="rt-rest" data-i="${i}">
        <option value="">حسب الإعدادات (${prefs().rest ? mmss(prefs().rest * 1000) : 'بدون مؤقت'})</option>
        ${REST_CHOICES.map((v) => `<option value="${v}" ${it.rest === v ? 'selected' : ''}>${mmss(v * 1000)}</option>`).join('')}
      </select></label>
    </div>
  </li>`).join('')}</ol>`;
  if (!d.items.length) h += '<p class="empty">أضف التمارين اللي تسويها في هذا اليوم.</p>';
  h += '<button class="btn quiet block" type="button" data-act="rt-add-ex">+ أضف تمرين</button>';
  h += '<button class="btn primary block" type="button" data-act="rt-save">حفظ</button>';
  if (!d.isNew) h += '<button class="btn quiet block" type="button" data-act="rt-copy">انسخه</button>';
  if (!d.isNew) h += '<button class="btn quiet block" type="button" data-act="rt-share">شارك هذا التمرين اليومي</button>';
  if (!d.isNew) h += '<button class="btn danger block" type="button" data-act="rt-delete">حذف هذا التمرين اليومي</button>';
  h += '<p class="fine">الوزن هنا للبداية بس. لما تتمرّن، التطبيق يعبّي وزن آخر مرة تلقائيًا.</p>';
  return { title: d.isNew ? 'تمرين يومي جديد' : 'تعديل التمرين اليومي', subtitle: d.name, html: h, back: true };
}

/* ---------- exercise picker ---------- */
const kindTag = (e) => (e.bar ? '<span class="bar-tag">بار</span>' : e.bw ? '<span class="bar-tag">وزن الجسم</span>' : e.hold ? '<span class="bar-tag">بالوقت</span>' : e.cardio && e.muscle !== 'كارديو' ? '<span class="bar-tag">كارديو</span>' : '');
// Swapping an exercise lists the same muscle first, without the one being swapped.
function pickListHTML() {
  const q = norm(UI.pickQuery);
  const swap = UI.pickFor && UI.pickFor.kind === 'swap' ? UI.pickFor : null;
  const all = exercises().filter((e) => (!q || norm(e.name).includes(q)) && (!swap || e.id !== swap.ex));
  if (!all.length) return '<p class="empty">ما لقينا تمرين بهالاسم. أضفه من الزر تحت.</p>';
  const group = (title, list) => `<div class="pick-group"><h3>${title}</h3>${list.map((e) => `<button class="pick" type="button" data-act="pick" data-ex="${e.id}"><span>${esc(e.name)}</span>${kindTag(e)}</button>`).join('')}</div>`;
  let h = '';
  const same = swap && !q ? exInfo(swap.ex).muscle : '';
  if (same) {
    const list = all.filter((e) => e.muscle === same);
    if (list.length) h += group(`بدائل لنفس العضلة: ${esc(same)}`, list);
  }
  for (const m of GROUPS) {
    if (m === same) continue;
    const list = all.filter((e) => e.muscle === m);
    if (list.length) h += group(esc(m), list);
  }
  return h;
}
function screenPick() {
  const p = UI.pickFor;
  const h = `<input class="field" id="pick-q" data-f="pick-q" type="search" placeholder="دوّر على تمرين" value="${esc(UI.pickQuery)}" autocomplete="off" enterkeyhint="search">
    <div id="pick-list" class="pick-list">${pickListHTML()}</div>
    <button class="btn quiet block" type="button" data-act="new-ex">+ تمرين مو موجود؟ أضفه</button>`;
  const subtitle = p && p.kind === 'swap' ? `بدال ${exInfo(p.ex).name}` : p && p.kind === 'routine' ? 'يضاف للتمرين اليومي' : 'يضاف لتمرين اليوم';
  return { title: p && p.kind === 'swap' ? 'بدّل التمرين' : 'اختر تمرين', subtitle, html: h, back: true };
}
function pickExercise(exId) {
  const p = UI.pickFor;
  let swapped = -1;
  if (p && p.kind === 'session') {
    const s = R.get(p.sid);
    if (live(s)) { s.items.push(itemFromTarget(exId, 0, 0, 0, s)); save(s); }
  } else if (p && p.kind === 'swap') {
    // The same number of sets as on screen, the same target and rest; the weights come from the new exercise's last time.
    const s = R.get(p.sid), old = live(s) ? s.items[p.i] : null;
    if (old && old.ex === p.ex && !old.sets.some((x) => x.done)) {
      const t = old.target;
      const n = t ? t.sets : prefs().specials === 'extra' ? old.sets.filter((x) => !x.t).length : old.sets.length;
      s.items[p.i] = itemFromTarget(exId, n, t ? t.reps : 0, 0, s, old.rest);
      if (t) s.items[p.i].target = t;
      UI.setPanel = null;
      save(s);
      swapped = p.i;
      toast(`بدّلنا ${exInfo(p.ex).name} بـ ${exInfo(exId).name}`);
    }
  } else if (p && p.kind === 'routine' && UI.draft) {
    const k = kindOf(exId);
    UI.draft.items.push({ ex: exId, sets: k === 'cardio' ? 1 : 3, reps: k === 'hold' ? 30 : k === 'cardio' ? 20 : 10, weight: 0 });
    UI.draft.changed = true;
  }
  UI.pickQuery = '';
  back();
  if (swapped >= 0) { const c = main.querySelectorAll('.ex-card')[swapped]; if (c) c.scrollIntoView({ block: 'center' }); }
  else window.scrollTo(0, document.body.scrollHeight);
}

/* ---------- new exercise ---------- */
function screenNewEx() {
  const h = `<section class="card form">
    <label for="ne-name">اسم التمرين<input class="field" id="ne-name" placeholder="مثلًا: بنش هاك سكوات" autocomplete="off" enterkeyhint="done"></label>
    <label for="ne-muscle">العضلة<select class="field" id="ne-muscle">${GROUPS.map((m) => `<option>${esc(m)}</option>`).join('')}</select></label>
    <label for="ne-kind">النوع<select class="field" id="ne-kind">
      <option value="">أوزان عادية (دمبل، جهاز، كيبل)</option>
      <option value="bar">بالبار الأولمبي، ويحسب لك الصفائح</option>
      <option value="bw">بوزن الجسم (عقلة، ضغط، ديبس…)</option>
      <option value="hold">بالوقت (بلانك، تعليق…)</option>
      <option value="cardio">كارديو: وقت ومسافة (مشي، دراجة…)</option>
    </select></label>
    <button class="btn primary block" type="button" data-act="ne-save">أضف التمرين</button>
  </section>`;
  return { title: 'تمرين جديد', subtitle: 'يضاف لمكتبة التمارين', html: h, back: true };
}

/* ---------- progress ---------- */
function niceRange(min, max) {
  const floor0 = min >= 0;
  if (min === max) { const p = Math.max(2.5, Math.abs(min) * 0.1); min -= p; max += p; }
  const raw = (max - min) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  let lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  if (floor0 && lo < 0) lo = 0;
  return { lo, hi, step };
}
// `goal` (optional) draws a flat dotted line at that value and keeps it in view.
// y is the main line; y2 is a dashed average, or with `pair` a second line of its own (left beside right).
function lineChart(pts, label, goal = 0, pair = false) {
  const W = 340, H = 200, L = 40, RR = 16, T = 18, B = 26;
  const iw = W - L - RR, ih = H - T - B;
  const xs = pts.map((p) => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
  const yv = pts.flatMap((p) => [p.y, p.y2]).filter((v) => v != null).concat(goal ? [goal] : []);
  const { lo, hi, step } = niceRange(Math.min(...yv), Math.max(...yv));
  const sx = (x) => (x1 === x0 ? L + iw / 2 : L + ((x - x0) / (x1 - x0)) * iw);
  const sy = (y) => T + (1 - (y - lo) / (hi - lo)) * ih;
  const num = (v) => String(round2(v)).replace('-', '−'); // an assisted lift goes below 0
  let g = '';
  for (let v = lo; v <= hi + 1e-9; v += step) {
    const y = sy(v).toFixed(1);
    g += `<line class="grid" x1="${L}" x2="${W - RR}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${(+y + 3.5).toFixed(1)}" text-anchor="end">${num(v)}</text>`;
  }
  if (goal) {
    const gy = sy(goal).toFixed(1);
    g += `<line class="goal" x1="${L}" x2="${W - RR}" y1="${gy}" y2="${gy}"/><text class="goal-t" x="${L + 4}" y="${(+gy - 4).toFixed(1)}" text-anchor="start">الهدف ${round2(goal)}</text>`;
  }
  const line = (k) => pts.filter((p) => p[k] != null).map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p[k]).toFixed(1)}`).join('');
  const base = (T + ih).toFixed(1);
  const ys = pts.filter((p) => p.y != null), lastP = ys[ys.length - 1];
  const area = ys.length > 1 ? `${line('y')}L${sx(lastP.x).toFixed(1)},${base}L${sx(ys[0].x).toFixed(1)},${base}Z` : '';
  const dot = (p, k, c) => `<circle class="pt ${c}" cx="${sx(p.x).toFixed(1)}" cy="${sy(p[k]).toFixed(1)}" r="${c === 'pr' ? 4.5 : 3.2}"/>`;
  const dots = ys.map((p) => dot(p, 'y', p.pr ? 'pr' : '')).join('') + (pair ? pts.filter((p) => p.y2 != null).map((p) => dot(p, 'y2', 'b')).join('') : '');
  const endY = Math.max(T - 4, sy(lastP.y) - 9);
  const endX = Math.min(W - RR, Math.max(L + 10, sx(lastP.x)));
  let xl = `<text x="${sx(x0).toFixed(1)}" y="${H - 6}" text-anchor="${x1 === x0 ? 'middle' : 'start'}">${fmt(F.dm, x0)}</text>`;
  if (x1 !== x0) xl += `<text x="${sx(x1).toFixed(1)}" y="${H - 6}" text-anchor="end">${fmt(F.dm, x1)}</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
    ${g}${area ? `<path class="area" d="${area}"/>` : ''}<path class="${pair ? 'l1 b' : 'l2'}" d="${line('y2')}"/><path class="l1" d="${line('y')}"/>${dots}
    <text class="end" x="${endX.toFixed(1)}" y="${endY.toFixed(1)}" text-anchor="end">${num(lastP.y)}</text>${xl}
  </svg>`;
}
function attendanceCard() {
  const t = todayKey(), ws0 = weekStart(t), trained = trainedDates(), planned = plannedDays();
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const ws = addDays(ws0, -7 * w);
    let c = 0;
    for (let i = 0; i < 7; i++) if (trained.has(addDays(ws, i))) c++;
    weeks.push({ ws, c, cur: w === 0 });
  }
  const full = weeks.slice(4, 7);
  const avg = round1((full.reduce((a, b) => a + b.c, 0) + weeks[3].c) / 4);
  const max = 7;
  return `<section class="card">
    <div class="sec-title flush"><h2>أيام النادي</h2><span class="num">المعدل ${avg} بالأسبوع</span></div>
    <div class="bars" role="img" aria-label="أيام التمرين في آخر 8 أسابيع، والمخطط ${planned} بالأسبوع">
      ${planned ? `<span class="target" style="bottom:${(planned / max) * 100}%"></span>` : ''}
      ${weeks.map((w) => `<div class="col ${w.cur ? 'cur' : ''}"><b style="bottom:calc(${(w.c / max) * 100}% + 2px)">${w.c}</b><i style="height:${(w.c / max) * 100}%"></i></div>`).join('')}
    </div>
    <div class="bars-x">${weeks.map((w) => `<span>${w.cur ? 'هالأسبوع' : fmt(F.dm, w.ws).replace(' ', '<br>')}</span>`).join('')}</div>
    <div class="legend"><span><i></i>أيام تمرّنت فيها</span>${planned ? `<span><i class="d"></i>المخطط: ${cnt(planned, 'day')}</span>` : ''}</div>
    ${streakLine()}
  </section>`;
}

/* ---------- streaks and badges ---------- */
// Weeks in a row with at least the planned number of training days (one day when there's no plan).
// This week joins the streak once it's met, and only breaks it after it ends.
function streaks(keep) {
  const trained = trainedDates(keep);
  if (!trained.size) return { cur: 0, best: 0 };
  const need = plannedDays() || 1;
  const ws0 = weekStart(todayKey());
  let run = 0, best = 0, cur = 0;
  for (let ws = weekStart([...trained].sort()[0]); ws <= ws0; ws = addDays(ws, 7)) {
    let c = 0;
    for (let i = 0; i < 7; i++) if (trained.has(addDays(ws, i))) c++;
    if (ws === ws0) { cur = c >= need ? run + 1 : run; best = Math.max(best, cur); break; }
    run = c >= need ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { cur, best };
}
function streakLine() {
  const st = streaks();
  if (!st.best) return '';
  return `<p class="fine streak">${st.cur ? `🔥 سلسلتك ${ofCnt(st.cur, 'week')} متتالية` : 'السلسلة وقفت. التزم بجدولك هالأسبوع وتبدأ من جديد'}${st.best > st.cur ? `، وأطول سلسلة ${ofCnt(st.best, 'week')}` : ''}.</p>`;
}
// Everything the badges look at, from the workouts keep() lets through (all of them by default).
function badgeStats(keep = () => true) {
  const ss = sessions().filter((s) => doneSets(s) > 0 && keep(s));
  let sets = 0, kgs = 0;
  for (const s of ss) { kgs += volume(s); for (const it of s.items) sets += working(it.sets).length; }
  let prs = 0;
  for (const [sid, list] of prsBySession()) { const s = R.get(sid); if (s && keep(s)) prs += list.length; }
  // A bodyweight lift done with no help after needing the machine's help on it before.
  const helped = new Set();
  let unassisted = false;
  for (const s of ss.sort((a, b) => (a.date === b.date ? (a.startedAt || 0) - (b.startedAt || 0) : a.date < b.date ? -1 : 1))) {
    for (const it of s.items) if (isBw(it.ex)) for (const x of working(it.sets)) { if (x.w < 0) helped.add(it.ex); else if (helped.has(it.ex)) unassisted = true; }
  }
  const pf = profile(), ws = weighIns();
  const dir = pf.goalKg && ws.length ? Math.sign(pf.goalKg - ws[0].kg) : 0;
  const goal = !!dir && ws.slice(1).some((r) => (dir > 0 ? r.kg >= pf.goalKg - 0.3 : r.kg <= pf.goalKg + 0.3));
  return { workouts: ss.length, sets, kgs, prs, streak: streaks(keep).best, unassisted, goal };
}
// [id, icon, name, how to earn it, (stats) => [have, need], what's left to say]
const BADGES = [
  ['w1', '🏁', 'أول تمرين', 'خلّص أول تمرين', (b) => [b.workouts, 1], (n) => ofCnt(n, 'ex')],
  ['w10', '💪', '10 تمارين', 'تمرّن 10 مرات', (b) => [b.workouts, 10], (n) => ofCnt(n, 'ex')],
  ['w50', '🏋️', '50 تمرين', 'تمرّن 50 مرة', (b) => [b.workouts, 50], (n) => ofCnt(n, 'ex')],
  ['w100', '🏆', '100 تمرين', 'تمرّن 100 مرة', (b) => [b.workouts, 100], (n) => ofCnt(n, 'ex')],
  ['s100', '🔁', '100 جولة', 'خلّص 100 جولة', (b) => [b.sets, 100], (n) => ofCnt(n, 'set')],
  ['s1000', '⚙️', '1000 جولة', 'خلّص 1000 جولة', (b) => [b.sets, 1000], (n) => ofCnt(n, 'set')],
  ['car', '🚗', 'وزن سيارة', 'ارفع 1.5 طن في المجموع', (b) => [b.kgs, 1500], (n) => kg(n)],
  ['elephant', '🐘', 'وزن فيل', 'ارفع 6 أطنان في المجموع', (b) => [b.kgs, 6000], (n) => kg(n)],
  ['bus', '🚌', 'وزن باص', 'ارفع 12 طن في المجموع', (b) => [b.kgs, 12000], (n) => kg(n)],
  ['plane', '✈️', 'وزن طيارة', 'ارفع 40 طن في المجموع', (b) => [b.kgs, 40000], (n) => kg(n)],
  ['pr1', '⭐', 'أول رقم قياسي', 'اكسر رقمك في أي تمرين', (b) => [b.prs, 1], (n) => cnt(n, 'pr')],
  ['pr10', '🌟', '10 أرقام قياسية', 'اكسر رقمك 10 مرات', (b) => [b.prs, 10], (n) => cnt(n, 'pr')],
  ['pr50', '💫', '50 رقم قياسي', 'اكسر رقمك 50 مرة', (b) => [b.prs, 50], (n) => cnt(n, 'pr')],
  ['st4', '🔥', 'سلسلة 4 أسابيع', 'التزم بجدولك 4 أسابيع ورا بعض', (b) => [b.streak, 4], (n) => ofCnt(n, 'week')],
  ['st12', '☄️', 'سلسلة 12 أسبوع', 'التزم بجدولك 12 أسبوع ورا بعض', (b) => [b.streak, 12], (n) => ofCnt(n, 'week')],
  ['free', '🦅', 'بدون مساعدة', 'سوّ جولة بدون مساعدة في تمرين كنت تحتاج فيه مساعدة', (b) => [b.unassisted ? 1 : 0, 1], null],
  ['goal', '🎯', 'وصلت هدفك', 'وصّل وزن جسمك للوزن المستهدف', (b) => [b.goal ? 1 : 0, 1], null],
];
const earnedBadges = (b) => BADGES.filter((x) => { const [have, need] = x[4](b); return have >= need; }).map((x) => x[0]);
// The badges a workout earned: the ones true with it and everything before it, but not without it.
function badgesFrom(s) {
  const upTo = (o) => o.id === s.id || isBefore(o, s);
  const before = new Set(earnedBadges(badgeStats((o) => isBefore(o, s))));
  return earnedBadges(badgeStats(upTo)).filter((id) => !before.has(id)).map((id) => BADGES.find((x) => x[0] === id));
}
function badgesCard() {
  const b = badgeStats();
  const got = new Set(earnedBadges(b));
  return `<div class="sec-title"><h2>شاراتك</h2><span class="num">${got.size} من ${BADGES.length}</span></div>
  <section class="card"><ul class="badges">${BADGES.map(([id, icon, name, how, prog, left]) => {
    const [have, need] = prog(b), on = got.has(id);
    const sub = on ? 'حصّلتها ✓' : left && have > 0 ? `باقي ${left(Math.max(0, Math.ceil(need - have)))}` : how;
    return `<li class="${on ? 'on' : ''}"><span class="b-icon" aria-hidden="true">${icon}</span><b>${name}</b><small>${sub}</small></li>`;
  }).join('')}</ul></section>`;
}

/* ---------- muscles, weekly volume, records ---------- */
// Fatigue per muscle from the last 4 days: a working set counts 1 right after it, fading to 0 at 96 hours.
const RECOVER_H = 96;
function muscleLoad() {
  const now = Date.now(), load = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  for (const s of sessions()) {
    const hrs = (now - (s.finishedAt || s.startedAt || dateOf(s.date).getTime())) / 3600e3;
    if (hrs < 0 || hrs >= RECOVER_H) continue;
    for (const it of s.items) {
      const m = exInfo(it.ex).muscle;
      if (m in load) load[m] += working(it.sets).length * (1 - hrs / RECOVER_H);
    }
  }
  return load;
}
const muscleState = (v) => (v >= 6 ? 'tired' : v >= 2 ? 'mid' : 'ready');
const STATE_NAME = { tired: 'متعبة', mid: 'تتعافى', ready: 'جاهزة' };
// A plain figure from the front (right) and the back (left). Each muscle group is a set of shapes.
function bodySVG(st) {
  const c = (m) => `m-${st[m]}`;
  const fig = (cx, front) => `
    <circle class="m-base" cx="${cx}" cy="16" r="10"/>
    <rect class="m-base" x="${cx - 4}" y="25" width="8" height="7"/>
    <rect class="m-base" x="${cx - 20}" y="32" width="40" height="56" rx="10"/>
    <rect class="m-base" x="${cx - 36}" y="73" width="9" height="24" rx="4"/><rect class="m-base" x="${cx + 27}" y="73" width="9" height="24" rx="4"/>
    <ellipse class="${c('أكتاف')}" cx="${cx - 25}" cy="40" rx="9" ry="8"/><ellipse class="${c('أكتاف')}" cx="${cx + 25}" cy="40" rx="9" ry="8"/>
    <rect class="${c(front ? 'بايسبس' : 'ترايسبس')}" x="${cx - 34}" y="48" width="10" height="23" rx="5"/><rect class="${c(front ? 'بايسبس' : 'ترايسبس')}" x="${cx + 24}" y="48" width="10" height="23" rx="5"/>
    ${front
      ? `<ellipse class="${c('صدر')}" cx="${cx - 9}" cy="47" rx="10" ry="8"/><ellipse class="${c('صدر')}" cx="${cx + 9}" cy="47" rx="10" ry="8"/>
         <rect class="${c('بطن')}" x="${cx - 9}" y="58" width="18" height="27" rx="4"/>`
      : `<path class="${c('ظهر')}" d="M${cx - 18} 34 L${cx + 18} 34 L${cx + 15} 80 Q${cx} 86 ${cx - 15} 80 Z"/>`}
    <rect class="${front ? 'm-base' : c('أرجل')}" x="${cx - 18}" y="86" width="36" height="12" rx="5"/>
    <rect class="${c('أرجل')}" x="${cx - 17}" y="99" width="15" height="42" rx="6"/><rect class="${c('أرجل')}" x="${cx + 2}" y="99" width="15" height="42" rx="6"/>
    <rect class="${c('أرجل')}" x="${cx - 15}" y="144" width="11" height="32" rx="5"/><rect class="${c('أرجل')}" x="${cx + 4}" y="144" width="11" height="32" rx="5"/>`;
  return `<svg class="body-map" viewBox="0 0 240 180" role="img" aria-label="${MUSCLES.map((m) => `${m} ${STATE_NAME[st[m]]}`).join('، ')}">${fig(180, true)}${fig(60, false)}</svg>`;
}
function musclesCard() {
  const load = muscleLoad();
  const st = Object.fromEntries(MUSCLES.map((m) => [m, muscleState(load[m])]));
  const by = (k) => MUSCLES.filter((m) => st[m] === k);
  const line = ['tired', 'mid', 'ready'].filter((k) => by(k).length).map((k) => `<span class="ms-${k}">${STATE_NAME[k]}: ${by(k).join('، ')}</span>`).join(' · ');
  return `<div class="sec-title"><h2>عضلاتك</h2><span>آخر 4 أيام</span></div>
  <section class="card muscles">
    <div class="map-wrap">${bodySVG(st)}<div class="map-x"><span>ورا</span><span>قدّام</span></div></div>
    <p class="ms-line">${line}</p>
    <div class="legend"><span><i class="sw m-tired"></i>متعبة</span><span><i class="sw m-mid"></i>تتعافى</span><span><i class="sw m-ready"></i>جاهزة</span></div>
    <p class="fine">تقدير من عدد جولاتك، وكل جولة يخف أثرها مع الوقت لين تختفي بعد 4 أيام. مو قياس طبي.</p>
  </section>`;
}
// Kilos lifted per week (weight × reps of the working sets) over the last 12 weeks, in tonnes.
function volumeCard() {
  const ws0 = weekStart(todayKey());
  const weeks = [];
  for (let w = 11; w >= 0; w--) weeks.push({ ws: addDays(ws0, -7 * w), kg: 0, cur: w === 0 });
  for (const s of sessions()) {
    const wk = weeks.find((x) => s.date >= x.ws && s.date < addDays(x.ws, 7));
    if (wk) wk.kg += volume(s);
  }
  if (!weeks.some((w) => w.kg)) return '';
  const max = Math.max(...weeks.map((w) => w.kg));
  const full = weeks.slice(0, -1).filter((w) => w.kg);
  const avg = full.length ? full.reduce((a, w) => a + w.kg, 0) / full.length : 0;
  const t = (v) => round1(v / 1000);
  return `<div class="sec-title"><h2>الحجم الأسبوعي</h2><span class="num">هالأسبوع ${t(weeks[11].kg)} طن</span></div>
  <section class="card">
    <div class="bars w12" role="img" aria-label="الطن اللي رفعته كل أسبوع، آخر 12 أسبوع">
      ${weeks.map((w) => `<div class="col ${w.cur ? 'cur' : ''}"><b style="bottom:calc(${(w.kg / max) * 100}% + 2px)">${w.kg ? t(w.kg) : ''}</b><i style="height:${(w.kg / max) * 100}%"></i></div>`).join('')}
    </div>
    <div class="bars-x w12">${weeks.map((w, k) => `<span>${w.cur ? 'هالأسبوع' : k % 3 === 2 ? fmt(F.dm, w.ws).replace(' ', '<br>') : ''}</span>`).join('')}</div>
    <p class="fine">مجموع الوزن × العدّات في جولاتك بالطن، بدون الإحماء ووزن جسمك${avg ? `. معدلك ${t(avg)} طن بالأسبوع` : ''}.</p>
  </section>`;
}
// Every exercise's best set and the day it was first done, newest record first.
function recordsCard(list) {
  const rows = [];
  for (const { e } of list) {
    const rl = rulesFor(e.id);
    let best = null, date = '';
    for (const h of history(e.id)) if (!best || rl.top(h.top, best)) { best = h.top; date = h.date; }
    if (best) rows.push({ e, best, date, k: rl.k });
  }
  if (!rows.length) return '';
  rows.sort((a, b) => (a.date < b.date ? 1 : -1));
  const shown = UI.recAll ? rows : rows.slice(0, 8);
  return `<div class="sec-title"><h2>أرقامك القياسية</h2><span>${cnt(rows.length, 'ex')}</span></div>
  <section class="card">
    <ul class="hist rec-list">${shown.map((r) => `<li><button class="link" type="button" data-act="rec-pick" data-ex="${r.e.id}">${esc(r.e.name)}</button><span class="sets-txt"><bdi dir="${dirOf(r.k)}">${setTxt(r.best, r.k)}</bdi> · ${fmtDay(r.date)}</span></li>`).join('')}</ul>
    ${rows.length > 8 ? `<div><button class="link" type="button" data-act="rec-all">${UI.recAll ? 'اعرض أقل' : 'اعرض الكل'}</button></div>` : ''}
  </section>`;
}
/* ---------- body ---------- */
const bodyDraftFor = (date) => (UI.bodyDraft && UI.bodyDraft.date === date ? UI.bodyDraft.vals : {});
const RANGES =[[30, 'شهر'], [90, '3 شهور'], [365, 'سنة'], [0, 'الكل']];
const sgn = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(round1(n))}`;
const fmtDay = (k) => fmt(k.slice(0, 4) === todayKey().slice(0, 4) ? F.dm : F.dmy, k);
const kgPerWeek = (slope) => `<bdi dir="ltr">${sgn(slope * 7)}</bdi> كجم بالأسبوع`;
// Every body input carries data-body="<field>"; «سجّل» saves the ones on screen into that day's record.
function bodyForm(date, t) {
  const rec = R.get('body_' + date), cur = live(rec) ? rec : null;
  const last = weighIns().slice(-1)[0];
  const dv = bodyDraftFor(date);
  const val = (k) => (k in dv ? esc(dv[k]) : cur && cur[k] ? round2(cur[k]) : '');
  return `<div class="body-entry">
      <label>التاريخ<input class="field" type="date" id="body-date" data-f="body-date" value="${date}" max="${t}"></label>
      <label>الوزن (كجم)<input class="field" data-body="kg" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${val('kg')}" placeholder="${last ? round1(last.kg) : '0'}"></label>
      <button class="btn primary" type="button" data-act="body-save">${cur ? 'حدّث' : 'سجّل'}</button>
    </div>
    <div class="measures" id="body-measures" ${UI.bodyMore ? '' : 'hidden'}>${MEASURES.map((m) => {
      const head = m.fields.length > 1 && m === MEASURES.find((x) => x.fields.length > 1) ? `<span></span>${SIDES.map(([, side]) => `<span class="m-side">${side}</span>`).join('')}` : '';
      return `${head}<span class="m-name">${m.name}</span>${m.fields.map(([f, side]) => `<input class="field ${side ? '' : 'wide'}" data-body="${f}" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${val(f)}" placeholder="${m.unit}" aria-label="${m.name}${side ? ' ' + side : ''} (${m.unit === '%' ? '%' : 'بالسنتيمتر'})">`).join('')}`;
    }).join('')}</div>
    <div><button class="link" type="button" data-act="body-more">${UI.bodyMore ? 'أخفِ المقاسات' : '+ مقاسات الجسم'}</button></div>`;
}
function bmiHTML(kgV, cm) {
  const b = bmiInfo(kgV, cm);
  const pos = Math.min(100, Math.max(0, ((b.v - 15) / 20) * 100)); // the bar runs from 15 to 35
  return `<div class="bmi">
    <div class="bmi-top"><span>مؤشر كتلة الجسم (BMI)</span><b><bdi dir="ltr">${b.v}</bdi> · ${b.cat}</b></div>
    <div class="bmi-bar" role="img" aria-label="BMI ${b.v}، ${b.cat}"><i class="u"></i><i class="n"></i><i class="o"></i><i class="ob"></i><b style="left:${pos.toFixed(1)}%"></b></div>
    <div class="bmi-x"><span style="left:17.5%">18.5</span><span style="left:50%">25</span><span style="left:75%">30</span></div>
    <p class="fine">تقريبي، وما يفرّق بين العضل والدهون. لو جسمك عضلي، يطلع رقمك أعلى من الحقيقة.</p>
  </div>`;
}
function bodyCard() {
  const t = todayKey();
  const date = UI.bodyDate && UI.bodyDate <= t ? UI.bodyDate : t;
  const ws = weighIns(), pf = profile(), goal = pf.goalKg;
  let h = `<div class="sec-title"><h2>وزن جسمك</h2>${ws.length ? `<span>${cnt(ws.length, 'entry')}</span>` : ''}</div>
    <section class="card body-card">${bodyForm(date, t)}`;
  if (!ws.length) {
    h += '<p class="fine">وزّن نفسك مرة بالأسبوع على الأقل، الصبح قبل الأكل، عشان تكون الأرقام قابلة للمقارنة.</p>';
  } else {
    const last = ws[ws.length - 1];
    const from = UI.bodyRange ? addDays(t, -UI.bodyRange) : '0000';
    const start = (ws.find((r) => r.date >= from) || last).date;
    const first = ws.find((r) => r.date === start);
    const delta = round1(last.kg - first.kg);
    const week = ws.filter((r) => r.date > addDays(t, -7));
    const avg7 = week.length ? round1(week.reduce((a, r) => a + r.kg, 0) / week.length) : null;
    const pts = ws.map((r) => ({ date: r.date, v: r.kg }));
    const ma = movingAvg(pts, 7), slope = trend(pts, 28);
    const left = goal ? round1(goal - last.kg) : 0;
    const reached = goal && Math.abs(left) < 0.3;
    const toward = goal && delta && Math.sign(delta) === Math.sign(goal - first.kg);
    const kgs = ws.map((r) => r.kg);
    h += `<div class="stats">
      <div class="stat"><span>الحالي · ${last.date === t ? 'اليوم' : fmt(F.dm, last.date)}</span><b>${round1(last.kg)} <small>كجم</small></b></div>
      <div class="stat"><span>التغيّر في الفترة</span><b class="${toward ? 'up' : ''}" dir="ltr">${sgn(delta)} <small>كجم</small></b></div>
      <div class="stat"><span>معدل آخر 7 أيام</span><b>${avg7 == null ? '–' : `${avg7} <small>كجم</small>`}</b></div>
      ${goal ? `<div class="stat"><span>باقي على هدفك (${round1(goal)})</span><b>${reached ? 'وصلت 🎉' : `${Math.abs(left)} <small>كجم ${left < 0 ? 'تنزّلها' : 'تزيدها'}</small>`}</b></div>`
        : `<div class="stat"><span>أقل وأعلى</span><b dir="ltr">${round1(Math.min(...kgs))}–${round1(Math.max(...kgs))} <small>كجم</small></b></div>`}
    </div>`;
    let note = '';
    if (reached) note = 'وصلت هدفك! حط هدف جديد من «الهدف والطول» تحت.';
    else if (goal) {
      if (slope == null) note = 'سجّل وزنك أكثر من مرة على أسبوعين، ونقدّر لك متى توصل هدفك.';
      else if (Math.abs(slope * 7) < 0.1) note = 'وزنك ثابت تقريبًا آخر 4 أسابيع.';
      else if (Math.sign(slope) !== Math.sign(left)) note = `وزنك ماشي عكس هدفك آخر 4 أسابيع (${kgPerWeek(slope)}).`;
      else {
        const days = Math.round(left / slope);
        note = days > 730 ? `على سرعتك آخر 4 أسابيع (${kgPerWeek(slope)})، بتاخذ أكثر من سنتين توصل هدفك.`
          : `على سرعتك آخر 4 أسابيع (${kgPerWeek(slope)})، توصل هدفك تقريبًا ${fmtDay(addDays(last.date, days))}.`;
      }
    } else if (slope != null) note = `سرعتك آخر 4 أسابيع: ${kgPerWeek(slope)}.`;
    if (note) h += `<p class="fine">${note}</p>`;
    if (pf.height) h += bmiHTML(last.kg, pf.height);
    const cpts = ws.map((r, i) => ({ date: r.date, x: dateOf(r.date).getTime(), y: round1(r.kg), y2: ma[i] })).filter((p) => p.date >= start);
    h += `<div class="seg" role="group" aria-label="الفترة">${RANGES.map(([r, l]) => `<button type="button" data-act="body-range" data-r="${r}" aria-pressed="${UI.bodyRange === r}">${l}</button>`).join('')}</div>
      ${lineChart(cpts, 'وزن جسمك في كل تسجيل', goal)}
      <div class="legend"><span><i></i>وزنك</span>${cpts.some((p) => p.y2 != null) ? '<span><i class="d"></i>معدل 7 أيام</span>' : ''}${goal ? '<span><i class="g"></i>الهدف</span>' : ''}</div>`;
  }
  h += UI.bodyProfile
    ? `<div class="form profile-form">
        <div class="two"><label>الوزن المستهدف (كجم)<input class="field" id="pf-goal" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${goal ? round2(goal) : ''}" placeholder="مثلًا 75"></label>
        <label>الطول (سم)<input class="field" id="pf-height" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${pf.height || ''}" placeholder="مثلًا 175"></label></div>
        <div class="btn-row"><button class="btn primary" type="button" data-act="profile-save">احفظ</button><button class="btn quiet" type="button" data-act="body-profile">إلغاء</button></div>
      </div>`
    : `<div><button class="link" type="button" data-act="body-profile">${goal || pf.height ? `الهدف: ${goal ? round1(goal) + ' كجم' : '–'} · الطول: ${pf.height ? pf.height + ' سم' : '–'} · عدّل` : 'حدّد هدفك وطولك'}</button></div>`;
  return h + '</section>' + measuresCard() + bodyHistCard();
}
// One measure at a time; a two-sided one shows right and left side by side, and as two lines.
function measuresCard() {
  const recs = bodyRecs();
  const withM = ALL_MEASURES.filter((m) => m.fields.some(([f]) => recs.some((r) => r[f] > 0)));
  if (!withM.length) return '';
  const m = withM.find((x) => x.key === UI.bodyMeasure) || withM[0];
  const sides = m.fields.filter(([f]) => recs.some((r) => r[f] > 0));
  const ms = recs.filter((r) => sides.some(([f]) => r[f] > 0));
  const stats = sides.map(([f, side]) => {
    const xs = ms.filter((r) => r[f] > 0), first = xs[0], last = xs[xs.length - 1];
    return [`<div class="stat"><span>${side || 'الحالي'} · ${fmt(F.dm, last.date)}</span><b>${round1(last[f])} <small>${m.unit}</small></b></div>`,
      xs.length > 1 ? `<div class="stat"><span>${side ? `${side} من أول قياس` : `من أول قياس، ${fmt(F.dm, first.date)}`}</span><b dir="ltr">${sgn(last[f] - first[f])} <small>${m.unit}</small></b></div>`
        : `<div class="stat"><span>${side ? `${side}: التغيّر` : 'التغيّر'}</span><b>–</b><small class="muted">قِسه مرة ثانية وتشوفه</small></div>`];
  });
  const [a, b] = sides.map(([f]) => f);
  const pts = ms.map((r) => ({ x: dateOf(r.date).getTime(), y: r[a] > 0 ? round1(r[a]) : null, y2: b && r[b] > 0 ? round1(r[b]) : null }));
  return `<section class="card">
    <div class="sec-title flush"><h2>مقاساتك</h2><span>${cnt(ms.length, 'entry')}</span></div>
    <label class="form"><span class="sr">المقاس</span><select class="field" data-f="body-m" aria-label="اختر المقاس">${withM.map((x) => `<option value="${x.key}" ${x === m ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label>
    <div class="stats" style="margin-top:12px">${stats.map((s) => s[0]).join('')}${stats.map((s) => s[1]).join('')}</div>
    ${lineChart(pts, `${m.name}${b ? ' يمين ويسار' : ''} في كل قياس`, 0, !!b)}
    ${b ? `<div class="legend"><span><i></i>يمين</span><span><i class="b"></i>يسار</span></div>` : ''}
  </section>`;
}
function bodyHistCard() {
  const recs = bodyRecs(), ws = weighIns();
  if (!recs.length) return '';
  const shown = (UI.bodyAll ? recs : recs.slice(-5)).reverse();
  const row = (r) => {
    const parts = [];
    if (r.kg) {
      const prev = ws.filter((o) => o.date < r.date).pop();
      parts.push(`<bdi dir="ltr">${round1(r.kg)}</bdi> كجم${prev ? ` <bdi dir="ltr">(${sgn(r.kg - prev.kg)})</bdi>` : ''}`);
    }
    for (const m of ALL_MEASURES) {
      const vs = m.fields.filter(([f]) => r[f] > 0).map(([f, side]) => `${side ? side + ' ' : ''}<bdi dir="ltr">${round1(r[f])}${m.unit === '%' ? '%' : ''}</bdi>`);
      if (vs.length) parts.push(`${m.name} ${vs.join(' و')}`);
    }
    return `<li><button class="link" type="button" data-act="body-pick" data-d="${r.date}">${fmt(F.dm, r.date)}</button><span class="sets-txt">${parts.join(' · ')}</span><button class="link del" type="button" data-act="body-del" data-id="${r.id}">حذف</button></li>`;
  };
  return `<section class="card">
    <div class="sec-title flush"><h2>تسجيلاتك</h2><span>${cnt(recs.length, 'entry')}</span></div>
    <ul class="hist body-hist">${shown.map(row).join('')}</ul>
    ${recs.length > 5 ? `<div><button class="link" type="button" data-act="body-all">${UI.bodyAll ? 'اعرض أقل' : 'اعرض الكل'}</button></div>` : ''}
  </section>`;
}
// Under the lift's numbers: the best lift as a multiple of body weight, or a bodyweight move's total load.
function strengthLine(all, bw) {
  if (!weighIns().length) return `<p class="fine" style="margin-top:8px">سجّل وزن جسمك فوق، ويطلع لك هنا ${bw ? 'الحمل الكلي: وزن جسمك مع الزايد أو ناقص المساعدة' : 'كم مرة ترفع من وزن جسمك'}.</p>`;
  if (bw) return ''; // the stats above already show the total load
  let x = all[0];
  for (const y of all) if (y.top.w >= x.top.w) x = y;
  if (!x.top.w) return '';
  const b = bodyKgOn(x.date).kg;
  return `<p class="fine" style="margin-top:8px">أعلى وزن <bdi dir="ltr">${round2(x.top.w)}</bdi> كجم = <b><bdi dir="ltr">${round2(x.top.w / b)}×</bdi></b> وزن جسمك (كان ${round1(b)} كجم).</p>`;
}

// One exercise's numbers, chart and last sessions, in «التقدّم» (head is the exercise picker) and on its own
// page from a workout. The exercise has at least one session with a working set.
function exProgressHTML(exId, head = '') {
  const all = history(exId);
  const from = UI.progRange ? addDays(todayKey(), -UI.progRange) : '0000';
  let hs = all.filter((x) => x.date >= from);
  if (!hs.length) hs = all.slice(-1);
  const k = kindOf(exId);
  if (isTimed(k)) return timedProgressHTML(exId, k, all, hs, head);
  const bw = isBw(exId);
  // A bodyweight lift with a weigh-in shows its total load: the body that day plus what's added, or minus the
  // machine's help. «العدّات» switches it to reps. Without a weigh-in it shows the added weight, or reps if none.
  const hasBody = bw && weighIns().length > 0;
  const byReps = hasBody ? UI.progMetric === 'reps' : all.every((x) => !x.top.w);
  const load = hasBody && !byReps;
  if (load) for (const x of all) { x.body = round1(bodyKgOn(x.date).kg); x.load = round1(x.body + x.top.w); }
  const val = (x) => (byReps ? x.reps : load ? x.load : x.top.w);
  const bestX = all.reduce((a, x) => (val(x) >= val(a) ? x : a));
  const best = val(bestX);
  const maxReps = Math.max(...all.map((x) => x.reps));
  const helped = bw && all.some((x) => x.top.w < 0);
  const lineName = byReps ? 'أكثر عدّات' : load ? 'الحمل الكلي' : bw ? (helped ? 'الزايد، والمساعدة بالسالب' : 'أعلى وزن زايد') : 'أعلى وزن';
  const bestName = byReps ? 'أكثر عدّات' : load ? 'أعلى حمل كلي' : bw ? (best < 0 ? 'أقل مساعدة' : 'أعلى وزن زايد') : 'أعلى وزن';
  const bestE1X = all.reduce((a, x) => (x.e1 > a.e1 ? x : a));
  const bestE1 = bestE1X.e1;
  const last = all[all.length - 1];
  const first = hs[0];
  const delta = round2(val(last) - val(first));
  // The word after a number: 3–10 take the plural (8 عدّات), the rest the singular (12 عدّة).
  const repWord = (n) => (Math.abs(n) % 100 >= 3 && Math.abs(n) % 100 <= 10 ? 'عدّات' : 'عدّة');
  const unitFor = (n) => (byReps ? repWord(n) : 'كجم');
  const numFor = (n) => (byReps || load || !bw ? round2(n) : bw2s(n) || '0');
  // Under a total load: what it was made of that day.
  const parts = (x) => `<small>جسمك ${x.body} كجم${x.top.w > 0 ? ` + ${round2(x.top.w)} زايد` : x.top.w < 0 ? ` − ${round2(-x.top.w)} مساعدة` : ''}</small>`;
  const pts = hs.map((x) => ({ x: dateOf(x.date).getTime(), y: val(x), y2: load ? x.body : byReps || bw ? null : round1(x.e1), pr: x.pr }));
  const hint = !bw ? '' : hasBody ? 'تمرين بوزن الجسم: الحمل الكلي هو وزن جسمك يومها، مع الوزن الزايد أو ناقص مساعدة الجهاز.'
    : 'تمرين بوزن الجسم: الرقم لحاله عدد العدّات، و«+» وزن زايد فوق وزن جسمك، و«−» مساعدة الجهاز.';
  return `<section class="card">
    ${head}
    ${hasBody ? `<div class="seg" role="group" aria-label="وش يعرض" style="margin-top:12px">${[['load', 'الحمل الكلي'], ['reps', 'العدّات']].map(([m, l]) => `<button type="button" data-act="prog-metric" data-m="${m}" aria-pressed="${(m === 'reps') === byReps}">${l}</button>`).join('')}</div>` : ''}
    ${hint ? `<p class="fine" style="margin-top:8px">${hint}</p>` : ''}
    <div class="stats" style="margin-top:12px">
      <div class="stat"><span>${bestName}</span><b dir="ltr">${bestName === 'أقل مساعدة' ? round2(-best) : numFor(best)} <small>${unitFor(best)}</small></b>${load ? parts(bestX) : ''}</div>
      ${byReps ? `<div class="stat"><span>آخر مرة</span><b>${last.reps} <small>${repWord(last.reps)}</small></b></div>`
        : bw ? `<div class="stat"><span>أكثر عدّات</span><b>${maxReps} <small>${repWord(maxReps)}</small></b></div>`
        : `<div class="stat"><span>أقصى وزن لعدّة وحدة (تقدير)</span><b>${Math.round(bestE1)} <small>كجم</small></b><small>من <bdi dir="ltr">${setTxt(bestE1X.e1Set, false)}</bdi> · ${fmtDay(bestE1X.date)}</small></div>`}
      ${byReps ? `<div class="stat"><span>عدد الجلسات</span><b>${all.length}</b></div>`
        : `<div class="stat"><span>آخر مرة</span><b dir="ltr" class="num">${load ? `${last.load}×${last.top.r}` : setTxt(last.top, bw)}</b>${load ? parts(last) : ''}</div>`}
      <div class="stat"><span>التغيّر في الفترة</span><b class="${delta > 0 ? 'up' : ''}" dir="ltr">${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)} <small>${unitFor(delta)}</small></b></div>
    </div>
    ${strengthLine(all, bw)}
    ${rangeSegHTML()}
    ${lineChart(pts, `${exInfo(exId).name}: ${lineName} في كل تمرين`)}
    <div class="legend"><span><i></i>${lineName}</span>${load ? '<span><i class="d"></i>وزن جسمك يومها</span>' : byReps || bw ? '' : '<span><i class="d"></i>أقصى وزن تقديري لعدّة وحدة</span>'}<span><i class="p"></i>رقم جديد</span></div>
  </section>
  ${lastSessionsHTML(all, k)}`;
}
const rangeSegHTML = () => `<div class="seg" role="group" aria-label="الفترة" style="margin-top:14px">${RANGES.map(([r, l]) => `<button type="button" data-act="range" data-r="${r}" aria-pressed="${UI.progRange === r}">${l}</button>`).join('')}</div>`;
const lastSessionsHTML = (all, k) => `<section class="card">
    <div class="sec-title flush"><h2>آخر الجلسات</h2><span>${cnt(all.length, 'sess')}</span></div>
    <ul class="hist">${all.slice(-10).reverse().map((x) => `<li${x.note ? ' class="has-note"' : ''}><span>${fmt(F.dm, x.date)} ${x.pr ? '<span class="pr-chip">رقم جديد</span>' : ''}</span><span class="sets-txt">${setsHTML(x.sets, k)}</span>${x.note ? `<p class="hist-note">${esc(x.note)}</p>` : ''}</li>`).join('')}</ul>
  </section>`;
// A held or cardio exercise: its longest hold, or its farthest distance (or longest time) in each workout.
// With distances, «المسافة / الوقت» picks which one the numbers and the chart follow.
function timedProgressHTML(exId, k, all, hs, head) {
  const hasKm = k === 'cardio' && all.some((x) => x.top.km > 0);
  const byKm = hasKm && UI.progMetric !== 'time';
  const val = (x) => (byKm ? x.top.km || 0 : k === 'cardio' ? round1((x.top.sec || 0) / 60) : x.top.sec || 0);
  const show = (v) => (k === 'hold' && !byKm ? mmss(Math.abs(v) * 1000) : `${round2(Math.abs(v))} <small>${byKm ? 'كم' : 'دقيقة'}</small>`);
  const bestX = all.reduce((a, x) => (val(x) >= val(a) ? x : a));
  const last = all[all.length - 1];
  const delta = round2(val(last) - val(hs[0]));
  const lineName = byKm ? 'أبعد مسافة بالكيلو' : k === 'hold' ? 'أطول وقت بالثواني' : 'أطول وقت بالدقايق';
  const pts = hs.map((x) => ({ x: dateOf(x.date).getTime(), y: val(x), y2: null, pr: x.pr }));
  return `<section class="card">
    ${head}
    ${hasKm ? `<div class="seg" role="group" aria-label="وش يعرض" style="margin-top:12px">${[['dist', 'المسافة'], ['time', 'الوقت']].map(([m, l]) => `<button type="button" data-act="prog-metric" data-m="${m}" aria-pressed="${(m === 'dist') === byKm}">${l}</button>`).join('')}</div>` : ''}
    <div class="stats" style="margin-top:12px">
      <div class="stat"><span>${byKm ? 'أبعد مسافة' : 'أطول وقت'}</span><b dir="ltr">${show(val(bestX))}</b><small>${fmtDay(bestX.date)}</small></div>
      <div class="stat"><span>آخر مرة</span><b dir="${dirOf(k)}" class="num">${setTxt(last.top, k)}</b></div>
      <div class="stat"><span>التغيّر في الفترة</span><b class="${delta > 0 ? 'up' : ''}" dir="ltr">${delta > 0 ? '+' : delta < 0 ? '−' : ''}${show(delta)}</b></div>
      <div class="stat"><span>عدد الجلسات</span><b>${all.length}</b></div>
    </div>
    ${rangeSegHTML()}
    ${lineChart(pts, `${exInfo(exId).name}: ${lineName} في كل تمرين`)}
    <div class="legend"><span><i></i>${lineName}</span><span><i class="p"></i>رقم جديد</span></div>
  </section>
  ${lastSessionsHTML(all, k)}`;
}
// An exercise's progress on its own page, opened from its name in a workout. A rest that's running shows on top.
function screenExProg() {
  const exId = UI.exProg, act = activeToday();
  let h = act && UI.rest && UI.rest.sid === act.id ? `<div class="wk-top">${restBox(act)}</div>` : '';
  h += history(exId).length ? exProgressHTML(exId) : '<section class="card"><p class="empty">خلّص جولة في هذا التمرين، وبيطلع لك تقدّمه هنا.</p></section>';
  return { title: exInfo(exId).name, subtitle: 'تقدّمه', html: h, back: true };
}
function screenProgress() {
  let h = bodyCard() + attendanceCard();
  const withData = [];
  for (const e of [...BUILTIN, ...[...R.values()].filter((r) => r.type === 'exercise')]) {
    const hs = history(e.id);
    if (hs.length) withData.push({ e, last: hs[hs.length - 1].date });
  }
  withData.sort((a, b) => (a.last < b.last ? 1 : -1));
  if (!withData.length) {
    h += '<div class="sec-title"><h2>تقدّم الأوزان</h2></div><section class="card"><p class="empty">خلّص أول تمرين وبيطلع لك هنا رسم يوضح كيف أوزانك تزيد.</p></section>';
    h += badgesCard();
    return { title: 'التقدّم', subtitle: 'جسمك وأوزانك وأيام النادي', html: h, tabs: true };
  }
  h += musclesCard();
  const exId = withData.some((w) => w.e.id === UI.progEx) ? UI.progEx : withData[0].e.id;
  const pick = `<label class="form"><span class="sr">التمرين</span><select class="field" id="prog-ex" data-f="prog-ex" aria-label="اختر التمرين">${withData.map((w) => `<option value="${w.e.id}" ${w.e.id === exId ? 'selected' : ''}>${esc(w.e.name)}</option>`).join('')}</select></label>`;
  h += `<div class="sec-title"><h2>تقدّم الأوزان</h2></div>${exProgressHTML(exId, pick)}`;
  h += recordsCard(withData) + volumeCard() + badgesCard();
  return { title: 'التقدّم', subtitle: 'جسمك وأوزانك وأيام النادي', html: h, tabs: true };
}

/* ---------- month recap ---------- */
const monthOf = (k) => k.slice(0, 7);
const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 15); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthName = (m) => fmt(F.mo, `${m}-15`);
// Everything a month's summary shows, from the workouts dated in it (by training day).
function monthStats(m) {
  const ss = sessions().filter((s) => monthOf(s.date) === m && doneSets(s) > 0)
    .sort((a, b) => (a.date === b.date ? (a.startedAt || 0) - (b.startedAt || 0) : a.date < b.date ? -1 : 1));
  const st = { m, workouts: ss.length, days: new Set(ss.map((s) => s.date)).size, sets: 0, kgs: 0, mins: 0, km: 0, cardioMin: 0, muscles: {}, prs: [], prCount: 0, badges: [], topEx: null };
  const times = new Map();
  for (const s of ss) {
    st.kgs += volume(s);
    st.mins += sessionMins(s);
    for (const it of s.items) {
      const w = working(it.sets);
      if (!w.length) continue;
      st.sets += w.length;
      const e = exInfo(it.ex);
      if (e.cardio) for (const x of w) { st.km += x.km || 0; st.cardioMin += (x.sec || 0) / 60; }
      else if (MUSCLES.includes(e.muscle)) st.muscles[e.muscle] = (st.muscles[e.muscle] || 0) + w.length;
      times.set(it.ex, (times.get(it.ex) || 0) + 1);
    }
  }
  for (const [ex, n] of times) if (!st.topEx || n > st.topEx.n) st.topEx = { ex, n };
  // Records, one line per exercise: the best reached this month, and the best before the month.
  const prs = prsBySession(), byEx = new Map();
  for (const s of ss) for (const p of prs.get(s.id) || []) {
    st.prCount++;
    if (byEx.has(p.ex)) byEx.get(p.ex).top = p.top; else byEx.set(p.ex, { ...p });
  }
  st.prs = [...byEx.values()];
  // The badges earned with this month's workouts: true up to its end, but not before it began.
  if (ss.length) {
    const before = new Set(earnedBadges(badgeStats((o) => monthOf(o.date) < m)));
    st.badges = earnedBadges(badgeStats((o) => monthOf(o.date) <= m)).filter((id) => !before.has(id)).map((id) => BADGES.find((x) => x[0] === id));
  }
  return st;
}
// The numbers at the top, each with the change from the month before (when that month had workouts).
function monthTiles(st) {
  const t = [['التمارين', st.workouts, 'workouts'], ['أيام النادي', st.days, 'days'], ['الجولات', st.sets, 'sets'], ['الطن', round1(st.kgs / 1000), 'kgs'], ['الدقايق', st.mins, 'mins']];
  if (st.km) t.push(['الكيلومترات', round1(st.km), 'km']);
  if (st.cardioMin) t.push(['دقايق الكارديو', Math.round(st.cardioMin), 'cardioMin']);
  return t;
}
function screenMonth() {
  const m = UI.month, st = monthStats(m), pv = monthStats(addMonths(m, -1));
  const now = monthOf(todayKey()), name = monthName(m), year = m.slice(0, 4);
  const nav = `<div class="month-nav">
    <button class="btn quiet" type="button" data-act="month-go" data-d="-1">‹ ${monthName(addMonths(m, -1))}</button>
    ${m < now ? `<button class="btn quiet" type="button" data-act="month-go" data-d="1">${monthName(addMonths(m, 1))} ›</button>` : '<span></span>'}
  </div>`;
  const out = { title: `ملخص ${name}`, subtitle: `${year}${m === now ? ' · الشهر للحين ما خلص' : ''}`, back: true };
  if (!st.workouts) return { ...out, html: `<section class="card"><p class="empty">ما فيه تمارين في ${name}.</p></section>${nav}` };
  // The change from the month before, once this month is over.
  const scale = { kgs: (v) => round1(v / 1000), cardioMin: Math.round, km: round1 };
  const compare = pv.workouts > 0 && m < now;
  const diff = (key, v) => {
    if (!compare) return '';
    const d = round1(v - (scale[key] ? scale[key](pv[key]) : pv[key]));
    return `<small class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}" dir="ltr">${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)}</small>`;
  };
  let h = `<section class="card">
    <div class="month-tiles">${monthTiles(st).map(([label, v, key]) => `<div><b class="num">${v.toLocaleString('en-US')}</b><span>${label}</span>${diff(key, v)}</div>`).join('')}</div>
    ${compare ? `<p class="fine">الأرقام الصغيرة: الفرق عن ${monthName(pv.m)}.</p>` : ''}
  </section>`;
  if (st.prs.length) {
    h += `<div class="sec-title"><h2>أرقامك الجديدة</h2><span>${cnt(st.prCount, 'pr')}</span></div>
    <section class="card"><ul class="plan-list pr-list">${st.prs.map((p) => `<li><span>${esc(exInfo(p.ex).name)}</span><span class="num">${prText(p)}</span></li>`).join('')}</ul></section>`;
  }
  const mus = Object.entries(st.muscles).sort((a, b) => b[1] - a[1]);
  if (mus.length) {
    const max = mus[0][1];
    h += `<div class="sec-title"><h2>أكثر العضلات شغل</h2><span>بعدد الجولات</span></div>
    <section class="card"><div class="mbars">${mus.map(([mu, n]) => `<div class="mbar"><span>${esc(mu)}</span><i><b style="width:${Math.round((n / max) * 100)}%"></b></i><span class="num">${n}</span></div>`).join('')}</div>
    ${st.topEx ? `<p class="fine">أكثر تمرين سويته: ${esc(exInfo(st.topEx.ex).name)}، ${st.topEx.n === 1 ? 'مرة وحدة' : st.topEx.n === 2 ? 'مرتين' : `${st.topEx.n} ${st.topEx.n % 100 >= 3 && st.topEx.n % 100 <= 10 ? 'مرات' : 'مرة'}`}.</p>` : ''}</section>`;
  }
  if (st.badges.length) {
    h += `<div class="sec-title"><h2>شارات هالشهر</h2></div>
    <section class="card"><ul class="plan-list badge-list">${st.badges.map(([, icon, bname]) => `<li><span>${bname}</span><span aria-hidden="true">${icon}</span></li>`).join('')}</ul></section>`;
  }
  h += `<button class="btn quiet block" type="button" data-act="share-month" data-m="${m}">شارك الملخص كصورة</button>${nav}`;
  return { ...out, html: h };
}
// In the first week of a month, on «اليوم»: last month's summary is ready (if it had workouts) until «تمام».
function recapCard() {
  const t = todayKey();
  if (+t.slice(8) > 7) return '';
  const m = addMonths(monthOf(t), -1);
  if (meta.recapSeen === m) return '';
  const n = sessions().filter((s) => monthOf(s.date) === m && doneSets(s) > 0).length;
  if (!n) return '';
  return `<section class="card recap">
    <div class="sec-title flush"><h2>ملخص ${monthName(m)} جاهز</h2></div>
    <p class="fine">${n === 1 ? 'تمرين واحد' : n === 2 ? 'تمرينين' : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? 'تمارين' : 'تمرين'}`} في ${monthName(m)}. شوف أرقامك وشاركها.</p>
    <div class="btn-row"><button class="btn primary" type="button" data-act="open-month" data-m="${m}">شوفه</button><button class="btn quiet" type="button" data-act="recap-ok" data-m="${m}">تمام</button></div>
  </section>`;
}
// The month's picture: the numbers in two rows of tiles, records, new badges, the muscles worked most.
function drawMonth(m) {
  const st = monthStats(m);
  const pic = sharePic(`ملخص ${monthName(m)}`, m.slice(0, 4));
  // Six tiles at most: with cardio, its kilometers (or minutes) take the last place.
  const tiles = monthTiles(st).map(([label, v]) => [label, v.toLocaleString('en-US')]);
  pic.tiles(tiles.slice(0, 3));
  pic.tiles(tiles.slice(3, 6));
  pic.gap(60);
  if (st.prs.length) {
    pic.head('أرقام جديدة 🔥', '#EBBC4D');
    for (const p of st.prs.slice(0, 4)) { const k = kindOf(p.ex); pic.line(exInfo(p.ex).name, setTxt(p.top, k), dirOf(k)); }
    pic.gap(20);
  }
  pic.badges(st.badges);
  const mus = Object.entries(st.muscles).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (mus.length && pic.room(220)) {
    pic.head('أكثر العضلات شغل', '#7FA2F6');
    for (const [mu, n] of mus) { if (!pic.room(100)) break; pic.line(mu, cnt(n, 'set'), 'rtl'); }
  }
  return pic.done();
}
const monthKey = (m) => `month:${m}:${sessions().reduce((a, s) => Math.max(a, s.updatedAt || 0), 0)}`;
const prepareMonth = (m) => preparePic(monthKey(m), () => drawMonth(m), `tamarini-${m}.jpg`);

/* ---------- log ---------- */
function syncCard() {
  const st = syncState();
  let h = `<section class="card sync-card">
    <div class="sec-title flush"><h2>النسخ الاحتياطي</h2></div>
    <div class="sync-state" data-s="${st.s}" role="status"><i></i><span>${esc(st.long)}</span></div>`;
  if (meta.sync && !UI.linkEdit) {
    h += `<p class="fine">كل تغيير يرتفع لجدولك في Google Sheets أول ما يكون فيه إنترنت. لو حذفت التطبيق، ثبّته من جديد والصق نفس الرابط، وترجع بياناتك كلها.</p>
      <div class="btn-row"><button class="btn primary" type="button" data-act="sync-now">ارفع الحين</button><button class="btn quiet" type="button" data-act="copy-link">انسخ رابط المزامنة</button></div>
      <div><button class="link" type="button" data-act="edit-link">غيّر الرابط</button></div>`;
  } else {
    h += `<p class="fine">${meta.sync ? 'الصق الرابط الجديد. كل اللي على الجوال بيرتفع له.' : 'تقدمك محفوظ على هذا الجوال بس. الصق رابط المزامنة عشان تنحفظ نسخة في Google Sheets.'}</p>
      <div class="form">
        <label for="sync-link">رابط المزامنة<textarea class="field" id="sync-link" data-f="link" rows="3" placeholder="https://script.google.com/macros/s/…/exec#…" autocapitalize="off" autocomplete="off" spellcheck="false">${esc(UI.linkDraft)}</textarea></label>
        <button class="btn primary block" type="button" data-act="connect">اربط</button>
        <p class="msg" id="link-msg" role="status"></p>
        <div><a class="link" href="help.html">ما عندك رابط؟ هذي طريقة تسويه</a></div>
        ${UI.linkEdit ? '<button class="link" type="button" data-act="cancel-link">إلغاء</button>' : ''}
      </div>`;
  }
  h += `<p class="fine">وللاحتياط الزيادة، احفظ ملف نسخة في «الملفات» على iCloud Drive كل فترة.</p>
    <div class="btn-row"><button class="btn quiet" type="button" data-act="export">احفظ ملف نسخة</button><button class="btn quiet" type="button" data-act="import">رجّع من ملف</button></div>
    <input type="file" id="import-file" accept=".json,application/json" hidden>
  </section>`;
  return h;
}
function screenLog() {
  let h = syncCard();
  h += '<button class="choice" type="button" data-act="open-settings"><span>الإعدادات</span><span>مؤقت الراحة، البار، المظهر…</span></button>';
  const list = sessionsDesc();
  const prs = prsBySession();
  h += `<div class="sec-title"><h2>التمارين السابقة</h2><span>${list.length}</span></div>`;
  if (!list.length) h += '<p class="empty">ما فيه تمارين للحين. ابدأ أول تمرين من تبويب «اليوم».</p>';
  let month = '';
  let open = false;
  for (const s of list) {
    const m = s.date.slice(0, 7);
    if (m !== month) {
      if (open) h += '</div>';
      h += `<div class="month-row"><h3 class="month-h">${fmt(F.my, s.date)}</h3><button class="link" type="button" data-act="open-month" data-m="${m}">ملخص الشهر</button></div><div>`;
      month = m;
      open = true;
    }
    h += `<button class="sess" type="button" data-act="open-session" data-sid="${s.id}">
      <div><h3>${esc(s.name)}</h3><p class="num">${cnt(doneSets(s), 'set')} · ${loadTxt(s)} ${prs.has(s.id) ? '<span class="pr-chip">رقم جديد</span>' : ''}${s.finishedAt ? '' : ' · مفتوح'}</p></div>
      <span class="when">${fmt(F.wd, s.date)}<br>${fmt(F.dm, s.date)}</span>
    </button>`;
  }
  if (open) h += '</div>';
  return { title: 'السجل', subtitle: 'تمارينك والنسخ الاحتياطي', html: h, tabs: true };
}

const SCREENS = {
  setup: screenSetup, today: screenToday, plan: screenPlan, progress: screenProgress, log: screenLog,
  session: screenSessionPushed, routine: screenRoutine, pick: screenPick, newex: screenNewEx, settings: screenSettings,
  planshare: screenPlanShare, planin: screenPlanIn, exprog: screenExProg, month: screenMonth,
};

/* ============================== actions ============================== */
// The rest last picked for this exercise, so a free workout keeps it too.
function lastRestFor(exId) {
  for (const s of sessionsDesc()) {
    const it = s.items.find((i) => i.ex === exId && i.rest);
    if (it) return it.rest;
  }
  return 0;
}
// The sets of an exercise in a new workout, from last time's done sets. n is the plan's set count; with none
// (0), last time's sets come back as they were, or 3 sets the first time. Last time's warm-ups at the start and
// its drop and failure sets at the end come back in their places with their numbers; the working sets between
// take last time's working weights and the plan's reps.
// Settings «من ضمنها» (specials 'in'): n counts every set, so those sets take working sets' places, keeping one
// working set at least (the warm-ups give way first). «زيادة عليها» ('extra'): n working sets, the others on top.
// unit: for a timed exercise, the seconds in one unit of its target (1 held, 60 cardio); 0 for weights.
function layoutSets(n, reps, weight, last, unit = 0) {
  const done = last ? last.sets : [];
  let a = 0, b = done.length;
  while (a < b && done[a].t === 'w') a++;
  while (b > a && (done[b - 1].t === 'd' || done[b - 1].t === 'f')) b--;
  let warm = done.slice(0, a), end = done.slice(b);
  const mid = done.slice(a, b);
  let work;
  if (!n) work = done.length ? Math.max(1, mid.length) : unit === 60 ? 1 : 3;
  else if (prefs().specials === 'extra') work = n;
  else {
    while (warm.length + end.length > n - 1 && warm.length) warm = warm.slice(1);
    while (warm.length + end.length > n - 1 && end.length) end = end.slice(1);
    work = n - warm.length - end.length;
  }
  const again = (x) => { const o = { w: x.w, r: x.r, done: false, t: x.t }; if (x.sec) o.sec = x.sec; if (x.km) o.km = x.km; return o; };
  return [
    ...warm.map(again),
    ...Array.from({ length: work }, (_, j) => {
      const ls = mid.length ? mid[Math.min(j, mid.length - 1)] : null;
      if (unit) {
        const o = { w: 0, r: 0, done: false }, sec = reps ? reps * unit : ls && ls.sec;
        if (sec) o.sec = sec;
        if (ls && ls.km) o.km = ls.km;
        return o;
      }
      return { w: (ls && ls.w) || weight || 0, r: reps || (ls && ls.r) || 0, done: false };
    }),
    ...end.map(again),
  ];
}
// A set's amount in the unit a routine's target uses for this exercise.
const targetOf = (ex, x) => { const u = UNIT_SEC[kindOf(ex)]; return !x ? 0 : u ? Math.round((x.sec || 0) / u) : x.r || 0; };
// A new exercise in a workout, as planned (sets × reps from a routine) or as last time (sets 0).
function itemFromTarget(ex, sets, reps, weight, s, rest) {
  const it = { ex, target: sets && reps ? { sets, reps } : null, sets: layoutSets(sets, reps, weight, lastSetsFor(ex, s), UNIT_SEC[kindOf(ex)] || 0) };
  const r = rest || lastRestFor(ex);
  if (r) it.rest = r;
  return it;
}
function startSession(rtId) {
  const rt = rtId ? R.get(rtId) : null;
  const s = {
    id: uid('ss'), type: 'session', date: todayKey(),
    routine: live(rt) ? rt.id : null, name: live(rt) ? rt.name : 'تمرين حر',
    startedAt: Date.now(), finishedAt: null, items: [],
  };
  if (live(rt)) s.items = rt.items.map((it) => itemFromTarget(it.ex, it.sets, it.reps, it.weight, s, it.rest));
  save(s);
  go('today');
}

const actions = {
  go: (b) => go(b.dataset.to),
  start: (b) => startSession(b.dataset.rt),
  'open-session': (b) => { UI.sessionId = b.dataset.sid; push('session'); },
  'open-month': (b) => { UI.month = b.dataset.m; push('month'); },
  'month-go': (b) => { UI.month = addMonths(UI.month, +b.dataset.d); render(); window.scrollTo(0, 0); },
  'recap-ok': async (b) => { await setMeta('recapSeen', b.dataset.m); render(); },
  'ex-prog': (b) => { UI.exProg = b.dataset.ex; UI.exProgY = window.scrollY; push('exprog'); },

  // «أجّل الجدول»: what was missed comes first, from today (from tomorrow once today has a workout in it).
  'missed-shift': () => {
    const miss = openMisses(); if (!miss.length) return;
    const t = todayKey(), from = trainedDates().has(t) ? addDays(t, 1) : t;
    const { days, dropped } = pushWeek(miss.map((m) => m.rt), from);
    saveDayPlan((p) => { Object.assign(p.days, days); for (const m of miss) p.skipped[m.date] = 2; });
    UI.cantToday = false;
    render();
    toast(`تأجّل الجدول. تمرين ${from === t ? 'اليوم' : 'بكرة'}: ${miss[0].rt.name}${dropped.length ? `. وما بقى مكان هالأسبوع لـ ${dropped.map((r) => r.name).join('، ')}` : ''}`);
  },
  'missed-skip': () => {
    const miss = openMisses(); if (!miss.length) return;
    saveDayPlan((p) => { for (const m of miss) p.skipped[m.date] = 1; });
    render();
    toast('تمام، تخطّيناه. كمّل على جدولك');
  },
  'cant-today': () => { UI.cantToday = !UI.cantToday; render(); },
  'today-postpone': () => {
    const t = todayKey(), rt = routineFor(t); if (!rt) return;
    const { days, dropped } = pushWeek([rt], addDays(t, 1));
    saveDayPlan((p) => { p.days[t] = ''; Object.assign(p.days, days); });
    UI.cantToday = false;
    render();
    toast(`أجّلناه لبكرة${dropped.length ? `. وما بقى مكان هالأسبوع لـ ${dropped.map((r) => r.name).join('، ')}` : '، واليوم راحة'}`);
  },
  'today-rest': () => {
    saveDayPlan((p) => { p.days[todayKey()] = ''; });
    UI.cantToday = false;
    render();
    toast('خلّينا اليوم راحة');
  },
  'plan-reset': () => {
    dropPostponed(true);
    UI.cantToday = false;
    render();
    toast('رجع جدول الأسبوع مثل ما هو');
  },

  'w+': (b) => tapStep(b),
  'w-': (b) => tapStep(b),
  'r+': (b) => tapStep(b),
  'r-': (b) => tapStep(b),
  's+': (b) => tapStep(b),
  's-': (b) => tapStep(b),
  'm+': (b) => tapStep(b),
  'm-': (b) => tapStep(b),
  'k+': (b) => tapStep(b),
  'k-': (b) => tapStep(b),
  toggle: (b) => {
    const s = curSession(); if (!s) return;
    const it = s.items[+b.dataset.i], x = it && it.sets[+b.dataset.j];
    if (!x) return;
    x.done = !x.done;
    const key = `${s.id}:${b.dataset.i}:${b.dataset.j}`;
    if (x.done) {
      // An empty set takes the target; the next set takes this one's weight (or time).
      const k = kindOf(it.ex), timed = isTimed(k), goal = it.target && it.target.reps;
      if (timed) { if (!x.sec && goal) x.sec = goal * UNIT_SEC[k]; } else if (!x.r && goal) x.r = goal;
      const nx = it.sets[+b.dataset.j + 1];
      if (nx && !nx.done) { if (timed) { if (!nx.sec && x.sec) nx.sec = x.sec; } else if (!nx.w) nx.w = x.w; }
      if (coachOn() && !s.finishedAt) {
        const line = lineAfterSet(s, +b.dataset.i, +b.dataset.j);
        UI.coach = { sid: s.id, text: line.text };
        if (line.pr) toast(line.text);
      }
      startRest(s, it);
      // With effort on, the set's panel opens right away to ask how hard it was.
      const e = prefs().effort;
      if ((e === 'rpe' || e === 'rir') && x.t !== 'w') UI.setPanel = key;
    } else if (UI.setPanel === key) UI.setPanel = null;
    save(s);
    render();
  },
  // Opened and closed in place, so numbers being typed elsewhere on the card stay.
  'set-panel': (b) => {
    const s = curSession(); if (!s) return;
    const i = +b.dataset.i, j = +b.dataset.j, key = `${s.id}:${i}:${j}`;
    const open = main.querySelector('.set-panel');
    const wasThis = open && open.dataset.sp === `${i}:${j}`;
    if (open) open.remove();
    for (const o of main.querySelectorAll('[data-act="set-panel"][aria-expanded="true"]')) o.setAttribute('aria-expanded', 'false');
    if (!meta.setHintSeen) { setMeta('setHintSeen', true); const h = main.querySelector('.set-hint'); if (h) h.remove(); }
    if (wasThis) { UI.setPanel = null; return; }
    UI.setPanel = key;
    b.closest('.set-row').insertAdjacentHTML('afterend', setPanelHTML(s.items[i], i, j));
    b.setAttribute('aria-expanded', 'true');
  },
  'set-type': (b) => {
    const s = curSession(); if (!s) return;
    const x = s.items[+b.dataset.i] && s.items[+b.dataset.i].sets[+b.dataset.j]; if (!x) return;
    if (b.dataset.t) x.t = b.dataset.t; else delete x.t;
    save(s);
    render();
  },
  // Tapping the chosen value again clears it. Picking one closes the panel.
  'set-effort': (b) => {
    const s = curSession(); if (!s) return;
    const x = s.items[+b.dataset.i] && s.items[+b.dataset.i].sets[+b.dataset.j]; if (!x) return;
    const k = prefs().effort === 'rir' ? 'rir' : 'rpe', v = +b.dataset.v;
    if (x[k] === v) delete x[k];
    else { x[k] = v; UI.setPanel = null; }
    save(s);
    render();
  },
  'apply-suggest': (b) => {
    const s = curSession(); if (!s) return;
    const it = s.items[+b.dataset.i]; if (!it) return;
    const sug = suggestFor(s, it); if (!sug || sug.w == null) return;
    for (const x of it.sets) if (!x.done && x.t !== 'w') x.w = sug.w;
    save(s);
    render();
    toast(`حطّينا ${isBw(it.ex) ? extraTxt(sug.w) : round2(sug.w) + ' كجم'} في الجولات الباقية`);
  },
  'swap-ex': (b) => {
    const s = curSession(); if (!s) return;
    const i = +b.dataset.i, it = s.items[i]; if (!it) return;
    if (it.sets.some((x) => x.done)) { toast('خلّصت جولات في هذا التمرين. أضف التمرين الجديد بدال ما تبدّله.'); return; }
    UI.pickFor = { kind: 'swap', sid: s.id, i, ex: it.ex };
    UI.pickQuery = '';
    push('pick');
  },
  'add-set': (b) => {
    const s = curSession(); if (!s) return;
    const it = s.items[+b.dataset.i]; if (!it) return;
    const lastSet = it.sets[it.sets.length - 1], k = kindOf(it.ex), goal = (it.target && it.target.reps) || 0;
    const nx = { w: lastSet ? lastSet.w : 0, r: lastSet ? lastSet.r : isTimed(k) ? 0 : goal, done: false };
    if (isTimed(k)) {
      const sec = lastSet ? lastSet.sec : goal * UNIT_SEC[k];
      if (sec) nx.sec = sec;
      if (lastSet && lastSet.km) nx.km = lastSet.km;
    }
    it.sets.push(nx);
    save(s);
    render();
  },
  // One tap, and «تراجع» in the message puts it back.
  'del-set': (b) => {
    const s = curSession(); if (!s) return;
    const it = s.items[+b.dataset.i]; if (!it || !it.sets.length) return;
    const undo = snapshot(s);
    it.sets.pop();
    UI.setPanel = null;
    save(s);
    render();
    toast('انحذفت الجولة', () => { undo(); render(); });
  },
  'remove-ex': (b) => {
    const s = curSession(); if (!s) return;
    const it = s.items[+b.dataset.i]; if (!it) return;
    const undo = snapshot(s);
    s.items.splice(+b.dataset.i, 1);
    UI.setPanel = null;
    save(s);
    render();
    toast(`شلنا ${exInfo(it.ex).name}`, () => { undo(); render(); });
  },
  'add-ex': () => {
    const s = curSession(); if (!s) return;
    UI.pickFor = { kind: 'session', sid: s.id };
    UI.pickQuery = '';
    push('pick');
  },
  finish: () => {
    const s = curSession(); if (!s) return;
    flushPending();
    UI.rest = null;
    s.finishedAt = Date.now();
    save(s);
    Sync.run();
    UI.tab = 'today';
    UI.stack = ['today'];
    UI.sessionId = s.id;
    UI.screen = 'session';
    UI.setPanel = null;
    render();
    window.scrollTo(0, document.body.scrollHeight);
    const nb = badgesFrom(s);
    toast(nb.length ? `عافية عليك! شارة جديدة: ${nb[0][1]} ${nb[0][2]}${nb.length > 1 ? `، و${nb.length - 1} غيرها في الملخص` : ''}` : 'عافية عليك! انحفظ التمرين');
  },
  reopen: () => {
    const s = curSession(); if (!s) return;
    s.finishedAt = null;
    save(s);
    if (s.date === todayKey()) go('today'); else render();
  },
  'delete-session': (b) => {
    const s = curSession(); if (!s) return;
    if (!armed(b, 'متأكد؟ اضغط مرة ثانية للحذف')) return;
    const undo = snapshot(s), pushed = UI.screen === 'session';
    s.deleted = true;
    s.items = [];
    save(s);
    if (pushed) back(); else render();
    // Back where it was: opened again if it was opened from the log, or in «اليوم» if it's today's.
    toast('انحذف التمرين', () => {
      undo();
      if (pushed && UI.screen !== 'session') { UI.sessionId = s.id; push('session'); } else render();
    });
  },

  'edit-routine': (b) => openRoutine(b.dataset.rt),
  // A free workout as a new routine: the same exercises in order, the sets done (only the plain ones with
  // «زيادة عليها»), the first plain set's reps and weight, and the rest. Saved once it has a name and «حفظ».
  'save-as-rt': (b) => {
    const s = R.get(b.dataset.sid); if (!live(s)) return;
    const extra = prefs().specials === 'extra';
    const items = s.items.filter((it) => it.sets.length).map((it) => {
      const done = it.sets.filter((x) => x.done), sets = done.length ? done : it.sets;
      const first = sets.find((x) => !x.t) || sets[0];
      return { ex: it.ex, sets: Math.max(1, extra ? sets.filter((x) => !x.t).length : sets.length), reps: targetOf(it.ex, first), weight: first.w || 0, ...(it.rest ? { rest: it.rest } : {}) };
    });
    UI.draft = { id: uid('rt'), name: '', items, isNew: true, changed: false };
    push('routine');
    const n = $('#rt-name'); if (n) n.focus();
    toast('اكتب له اسم، واضغط «حفظ»');
  },
  // A copy of the routine on screen (saved first), named «… (نسخة)». It isn't put in the weekly schedule.
  'rt-copy': () => {
    const d = UI.draft;
    if (!commitDraft(true)) { toast('أضف تمرين واحد على الأقل'); return; }
    UI.draft = { id: uid('rt'), name: `${d.name.trim() || 'تمرين يومي'} (نسخة)`, items: d.items.map((it) => ({ ...it })), isNew: true, changed: true };
    render();
    window.scrollTo(0, 0);
    toast('هذي النسخة. عدّل فيها، وتنحفظ لما تضغط «حفظ» أو ترجع');
  },
  'new-routine': () => openRoutine(null),
  'rt-up': (b) => moveItem(+b.dataset.i, -1),
  'rt-down': (b) => moveItem(+b.dataset.i, 1),
  'rt-remove': (b) => {
    const d = UI.draft, i = +b.dataset.i, it = d.items[i]; if (!it) return;
    d.items.splice(i, 1);
    d.changed = true;
    render();
    toast(`شلنا ${exInfo(it.ex).name}`, () => {
      if (UI.draft !== d) return; // the editor was closed and saved without it
      d.items.splice(Math.min(i, d.items.length), 0, it);
      d.changed = true;
      if (UI.screen === 'routine') render();
    });
  },
  'rt-add-ex': () => { UI.pickFor = { kind: 'routine' }; UI.pickQuery = ''; push('pick'); },
  'rt-save': () => {
    if (!UI.draft.changed && !UI.draft.isNew) { back(); return; }
    UI.draft.changed = true;
    if (commitDraft(false)) { UI.screen = UI.stack.pop() || UI.tab; render(); }
  },
  'rt-delete': (b) => {
    if (!armed(b, 'متأكد؟ اضغط مرة ثانية للحذف')) return;
    const rec = R.get(UI.draft.id);
    const sch = scheduleRec();
    const undo = rec ? snapshot(rec, sch) : null;
    if (rec) { rec.deleted = true; save(rec); }
    if (sch) {
      let touched = false;
      for (const d of Object.keys(sch.days)) if (sch.days[d] === UI.draft.id) { sch.days[d] = null; touched = true; }
      if (touched) save(sch);
    }
    UI.draft = null;
    UI.screen = UI.stack.pop() || UI.tab;
    render();
    // Undo brings back the routine and its days in the weekly schedule.
    toast('انحذف التمرين اليومي', undo && (() => { undo(); render(); }));
  },

  'plan-share': () => { UI.shareWhat = { kind: 'plan' }; push('planshare'); },
  // The routine is saved first, so the link carries what's on screen.
  'rt-share': () => {
    if (!commitDraft(true)) { toast('أضف تمرين واحد على الأقل، وبعدها شاركه'); return; }
    UI.shareWhat = { kind: 'routine', id: UI.draft.id };
    push('planshare');
  },
  'plan-send': async () => {
    const sub = shareSubject(); if (!sub) return;
    try { await navigator.share({ text: shareText(sub, planLink(sub)) }); }
    catch (e) { if (!e || e.name !== 'AbortError') actions['plan-copy'](); }
  },
  'plan-copy': async () => {
    const sub = shareSubject(); if (!sub) return;
    try { await navigator.clipboard.writeText(planLink(sub)); toast('نسخنا الرابط. الصقه لصاحبك'); }
    catch (e) { const el = $('#share-link'); if (el) { el.focus(); el.select(); } toast('انسخ الرابط من الخانة تحت'); }
  },
  'plan-in-open': () => { UI.planIn = null; UI.planDraft = ''; UI.planErr = ''; push('planin'); },
  // Fills the field from the clipboard and reads it right away. The phone may ask before it lets the app paste.
  'plan-paste': async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch (e) { toast('ما قدرنا نقرأ اللي نسخته. الصقه في الخانة بنفسك'); return; }
    const el = $('#plan-link');
    if (!el) return;
    el.value = text;
    actions['plan-read']();
  },
  'plan-read': () => {
    const el = $('#plan-link');
    if (el) UI.planDraft = el.value;
    const p = readPlan(UI.planDraft);
    UI.planErr = p ? '' : UI.planDraft.trim() ? 'ما قدرنا نقرأ الرابط. تأكد إنك نسخته كامل، من https إلى آخر حرف.' : 'الصق الرابط أول.';
    UI.planIn = p;
    render();
    if (p) window.scrollTo(0, 0);
  },
  'plan-copy-in': async () => {
    if (!UI.planIn) return;
    try { await navigator.clipboard.writeText(linkOf(UI.planIn.code)); toast('نسخنا الرابط. الصقه داخل التطبيق'); }
    catch (e) { toast('ما قدرنا ننسخ. انسخ الرابط من الرسالة اللي وصلتك'); }
  },
  'plan-add': (b) => {
    const p = UI.planIn; if (!p) return;
    const withDays = b.dataset.days === '1';
    const added = addSharedPlan(p, withDays);
    UI.planIn = null;
    go('plan');
    toast(withDays ? 'صار جدولك. تمرين اليوم تلقاه في «اليوم»' : added ? `انضاف ${cnt(added, 'ex')} لتمارينك اليومية` : 'موجود عندك من قبل، فما كرّرناه');
  },

  pick: (b) => pickExercise(b.dataset.ex),
  'new-ex': () => { UI.newExFor = UI.screen === 'pick' ? UI.pickFor : null; push('newex'); },
  'ne-save': () => {
    const name = $('#ne-name').value.trim();
    if (!name) { toast('اكتب اسم التمرين'); return; }
    const kind = $('#ne-kind').value;
    const rec = { id: uid('ex'), type: 'exercise', name, muscle: $('#ne-muscle').value, bar: kind === 'bar', bw: kind === 'bw', ...(kind === 'hold' ? { hold: true } : kind === 'cardio' ? { cardio: true } : {}) };
    save(rec);
    const forPick = UI.newExFor;
    UI.screen = UI.stack.pop() || UI.tab;
    if (forPick && UI.screen === 'pick') { UI.pickFor = forPick; pickExercise(rec.id); }
    else { render(); toast('انضاف للمكتبة'); }
  },
  'del-ex': (b) => {
    if (!armed(b, 'متأكد؟')) return;
    const rec = R.get(b.dataset.ex); if (!rec) return;
    const undo = snapshot(rec);
    rec.deleted = true;
    save(rec);
    render();
    toast(`انحذف ${rec.name}`, () => { undo(); render(); });
  },

  range: (b) => { UI.progRange = +b.dataset.r; render(); },
  'prog-metric': (b) => { UI.progMetric = b.dataset.m; render(); },
  'rec-all': () => { UI.recAll = !UI.recAll; render(); },
  // The picture is usually ready from when the summary showed; without the share sheet it downloads.
  'share-sum': async (b) => {
    const s = R.get(b.dataset.sid); if (!live(s)) return;
    await shareFile(await prepareShare(s).catch(() => null));
  },
  'share-month': async (b) => { await shareFile(await prepareMonth(b.dataset.m).catch(() => null)); },
  // A record picks its exercise in «تقدّم الأوزان» above and scrolls up to it.
  'rec-pick': (b) => {
    UI.progEx = b.dataset.ex;
    render();
    const sel = $('#prog-ex');
    if (sel) sel.closest('.card').scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  // Opened in place (no render), so a weight or reps being typed on the card stays.
  note: (b) => {
    const box = $(`#note-${b.dataset.i}`);
    if (!box) return;
    box.hidden = false;
    b.hidden = true;
    box.querySelector('textarea').focus();
  },

  'body-save': () => {
    const t = todayKey(), dEl = $('#body-date');
    const date = dEl && /^\d{4}-\d{2}-\d{2}$/.test(dEl.value) && dEl.value <= t ? dEl.value : t;
    const vals = {};
    for (const el of main.querySelectorAll('[data-body]')) vals[el.dataset.body] = round2(toNum(el.value));
    for (const [k, v] of Object.entries(vals)) {
      const [lo, hi, name, unit] = bodyLimits(k);
      if (v && (v < lo || v > hi)) { toast(`${name} لازم ${k === 'fat' ? 'تكون' : 'يكون'} بين ${lo} و${hi}${unit === '%' ? '%' : ' ' + unit}`); return; }
    }
    const old = R.get('body_' + date);
    const rec = live(old) ? old : { id: 'body_' + date, type: 'body', date };
    // Only the fields on screen change, so saving the weight alone keeps that day's measurements.
    const next = Object.assign({}, rec, vals);
    if (!BODY_KEYS.some((k) => next[k] > 0)) { toast(live(old) ? 'لمسح هذا اليوم، اضغط «حذف» في تسجيلاتك' : 'اكتب وزنك أول'); return; }
    Object.assign(rec, vals, { deleted: false });
    save(rec);
    UI.bodyDraft = null;
    toast(date === t ? (UI.screen === 'today' ? 'انحفظ وزنك. تشوف تقدّمه في «التقدّم»' : 'انحفظ') : `انحفظ ${fmt(F.dm, date)}`);
    render();
  },
  // Shown and hidden in place (no render), so a weight typed but not saved yet stays in its field.
  'body-more': (b) => {
    UI.bodyMore = !UI.bodyMore;
    $('#body-measures').hidden = !UI.bodyMore;
    b.textContent = UI.bodyMore ? 'أخفِ المقاسات' : '+ مقاسات الجسم';
  },
  'body-range': (b) => { UI.bodyRange = +b.dataset.r; render(); },
  'body-profile': () => { UI.bodyProfile = !UI.bodyProfile; render(); },
  'body-all': () => { UI.bodyAll = !UI.bodyAll; render(); },
  'body-pick': (b) => {
    UI.bodyDate = b.dataset.d;
    render();
    $('#body-date').scrollIntoView({ block: 'center', behavior: 'smooth' });
  },
  'body-del': (b) => {
    if (!armed(b, 'متأكد؟')) return;
    const rec = R.get(b.dataset.id); if (!rec) return;
    const undo = snapshot(rec);
    rec.deleted = true;
    save(rec);
    render();
    toast(`انحذف تسجيل ${fmt(F.dm, rec.date)}`, () => { undo(); render(); });
  },
  'body-snooze': async () => { await setMeta('bodySnooze', addDays(todayKey(), 3)); render(); },
  'profile-save': () => {
    const goal = round2(toNum($('#pf-goal').value));
    let height = toNum($('#pf-height').value);
    if (height > 0 && height < 3) height *= 100; // typed in meters
    height = Math.round(height);
    if (goal && (goal < 20 || goal > 400)) { toast('الهدف لازم يكون بين 20 و400 كجم'); return; }
    if (height && (height < 100 || height > 250)) { toast('الطول لازم يكون بين 100 و250 سم'); return; }
    const old = R.get('profile');
    const rec = live(old) ? old : { id: 'profile', type: 'profile' };
    Object.assign(rec, { goalKg: goal, height, deleted: false });
    save(rec);
    UI.bodyProfile = false;
    toast('انحفظ');
    render();
  },

  'setup-connect': async (b) => {
    b.disabled = true;
    const res = await connect($('#sync-link').value);
    b.disabled = false;
    if (!res) return;
    const seeded = await seedIfEmpty();
    await setMeta('setup', true);
    go('today');
    toast(res.got && !seeded ? `رجّعنا ${ofCnt(res.got, 'rec')}` : 'انربط. جهّزنا لك جدول تقدر تعدّل عليه');
    if (UI.planIn) openPlanIn(); // the plan from the link that brought them here
  },
  'setup-skip': async () => {
    await seedIfEmpty();
    await setMeta('setup', true);
    go('today');
    if (UI.planIn) openPlanIn();
  },
  connect: async (b) => {
    b.disabled = true;
    const res = await connect($('#sync-link').value);
    b.disabled = false;
    if (!res) return;
    UI.linkEdit = false;
    render();
    toast(res.got ? `انربط ورجّعنا ${ofCnt(res.got, 'rec')}` : 'انربط. كل تغيير بيرتفع للجدول');
  },
  'sync-now': () => Sync.run({ pull: true }),
  'edit-link': () => { UI.linkEdit = true; render(); },
  'cancel-link': () => { UI.linkEdit = false; render(); },
  'copy-link': async () => {
    const text = `${meta.sync.url}#${meta.sync.key}`;
    try { await navigator.clipboard.writeText(text); toast('نسخنا الرابط. احفظه في الملاحظات'); }
    catch (e) { toast('ما قدرنا ننسخ. تلقى الرابط في جدولك: قائمة تماريني ثم رابط المزامنة'); }
  },
  export: () => exportBackup(),
  import: () => $('#import-file').click(),

  'open-settings': () => push('settings'),
  pref: (b) => {
    const k = b.dataset.k;
    setPref(k, TEXT_PREFS.has(k) ? b.dataset.v : Number(b.dataset.v));
    if (k === 'dayEnd') redateSessions();
    render();
  },
  'reset-prefs': (b) => {
    if (!armed(b, 'متأكد؟ اضغط مرة ثانية')) return;
    const r = R.get('prefs');
    if (r) { r.values = {}; save(r); }
    redateSessions();
    applyTheme();
    render();
    toast('رجعت الإعدادات الافتراضية');
  },
  'rest-skip': () => { UI.rest = null; tickRest(); },
};
// One step of a + or − button (data-act w± weight, r± reps, s± seconds held, m± cardio minutes, k± km).
// Returns the session it changed.
function stepSet(b) {
  const s = curSession(); if (!s) return null;
  const i = +b.dataset.i, j = +b.dataset.j, f = b.dataset.act[0];
  const x = s.items[i] && s.items[i].sets[j];
  if (!x) return null;
  const sign = b.dataset.act[1] === '+' ? 1 : -1;
  if (f === 's' || f === 'm' || f === 'k') {
    const key = f === 'k' ? 'km' : 'sec';
    const v = Math.max(0, round2((x[key] || 0) + sign * (f === 's' ? 5 : f === 'm' ? 60 : 0.1)));
    if (v) x[key] = v; else delete x[key];
    const el = main.querySelector(`input[data-f="${f === 's' ? 'sec' : f === 'm' ? 'min' : 'km'}"][data-i="${i}"][data-j="${j}"]`);
    if (el) el.value = !x[key] ? '' : f === 'm' ? minTxt(x.sec) : x[key];
    return s;
  }
  const d = sign * (f === 'w' ? prefs().step : 1);
  // On a bodyweight lift − keeps going below 0, into the machine's help.
  const bw = f === 'w' && isBw(s.items[i].ex);
  x[f] = Math.max(bw ? -500 : 0, round2((x[f] || 0) + d));
  const el = main.querySelector(`input[data-f="${f}"][data-i="${i}"][data-j="${j}"]`);
  if (el) el.value = f === 'w' ? (bw ? bw2s(x.w) : w2s(x.w)) : x.r || '';
  if (f === 'w') updatePlates(s, i);
  return s;
}
// Holding + or − keeps stepping, faster the longer it's held. The workout is saved once, on release.
const STEP_ACTS = new Set(['w+', 'w-', 'r+', 'r-', 's+', 's-', 'm+', 'm-', 'k+', 'k-']);
const hold = { b: null, timer: 0, n: 0, skipClickUntil: 0 };
function tapStep(b) {
  if (Date.now() < hold.skipClickUntil) return; // the click that ends a hold
  const s = stepSet(b);
  if (s) { save(s); render(); }
}
function holdTick() {
  stepSet(hold.b);
  hold.n++;
  hold.timer = setTimeout(holdTick, hold.n < 5 ? 150 : hold.n < 15 ? 80 : 40);
}
function holdEnd() {
  if (!hold.b) return;
  clearTimeout(hold.timer);
  hold.b = null;
  if (!hold.n) return; // a short tap: its click does the step
  hold.skipClickUntil = Date.now() + 400;
  const s = curSession();
  if (s) { save(s); render(); }
}
function moveItem(i, d) {
  const items = UI.draft.items, j = i + d;
  if (j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  UI.draft.changed = true;
  render();
}
function updatePlates(s, i) {
  const el = main.querySelector(`[data-plates="${i}"]`);
  const it = s.items[i];
  if (!el || !it) return;
  const cur = it.sets.find((x) => !x.done) || it.sets[it.sets.length - 1];
  el.innerHTML = exInfo(it.ex).bar && cur ? platesHTML(cur.w) : '';
}

/* ============================== events ============================== */
main.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || !main.contains(b) || b.disabled) return;
  const fn = actions[b.dataset.act];
  if (fn) fn(b);
});
// A touch that turns into a scroll is cancelled before the hold starts, so scrolling never changes a number.
main.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || e.button !== 0 || !STEP_ACTS.has(b.dataset.act)) return;
  holdEnd();
  Object.assign(hold, { b, n: 0, timer: setTimeout(holdTick, 400) });
});
for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, holdEnd);
main.addEventListener('pointerout', (e) => { if (e.target === hold.b) holdEnd(); });
// «Done» on the keyboard saves the body form it's in.
main.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const el = e.target;
  if (el.dataset && el.dataset.body) { e.preventDefault(); actions['body-save'](); }
  else if (el.id === 'pf-goal' || el.id === 'pf-height') { e.preventDefault(); actions['profile-save'](); }
});
main.addEventListener('input', (e) => {
  const el = e.target, f = el.dataset.f;
  if (el.dataset.body) {
    const dEl = $('#body-date'), date = dEl ? dEl.value : todayKey();
    if (!UI.bodyDraft || UI.bodyDraft.date !== date) UI.bodyDraft = { date, vals: {} };
    UI.bodyDraft.vals[el.dataset.body] = el.value;
    return;
  }
  if (!f) return;
  const i = +el.dataset.i, j = +el.dataset.j;
  if (f === 'w' || f === 'r') {
    const s = curSession();
    const x = s && s.items[i] && s.items[i].sets[j];
    if (!x) return;
    x[f] = f === 'w' ? (isBw(s.items[i].ex) ? toSigned(el.value) : toNum(el.value)) : Math.round(toNum(el.value));
    save(s, { soon: true });
    if (f === 'w') updatePlates(s, i);
  } else if (f === 'sec' || f === 'min' || f === 'km') {
    const s = curSession();
    const x = s && s.items[i] && s.items[i].sets[j];
    if (!x) return;
    const v = toNum(el.value);
    if (f === 'km') { const km = Math.min(500, round2(v)); if (km > 0) x.km = km; else delete x.km; }
    else { const sec = Math.min(86400, Math.round(f === 'min' ? v * 60 : v)); if (sec > 0) x.sec = sec; else delete x.sec; }
    save(s, { soon: true });
  } else if (f === 'note') {
    const s = curSession();
    const it = s && s.items[i];
    if (!it) return;
    it.note = el.value.slice(0, 500);
    save(s, { soon: true });
  } else if (f === 'rt-name') {
    UI.draft.name = el.value; UI.draft.changed = true;
  } else if (f === 'rt-sets' || f === 'rt-reps' || f === 'rt-weight') {
    const it = UI.draft.items[i]; if (!it) return;
    const k = f.slice(3);
    it[k] = k === 'weight' ? (exInfo(it.ex).bw ? toSigned(el.value) : toNum(el.value)) : Math.round(toNum(el.value));
    UI.draft.changed = true;
  } else if (f === 'link') {
    UI.linkDraft = el.value;
  } else if (f === 'plan-link') {
    UI.planDraft = el.value;
  } else if (f === 'pick-q') {
    UI.pickQuery = el.value;
    $('#pick-list').innerHTML = pickListHTML();
  }
});
main.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'import-file') { const file = el.files && el.files[0]; el.value = ''; if (file) importBackup(file); return; }
  if (el.id === 'ne-kind' && el.value === 'cardio') { $('#ne-muscle').value = 'كارديو'; return; }
  if (el.dataset.f === 'day') {
    const sch = scheduleRec() || { id: 'schedule', type: 'schedule', days: {} };
    sch.days = Object.assign({}, sch.days, { [el.dataset.day]: el.value || null });
    save(sch);
    dropPostponed();
    render();
  } else if (el.dataset.f === 'prog-ex') {
    UI.progEx = el.value;
    render();
  } else if (el.dataset.f === 'body-date') {
    UI.bodyDate = el.value || null;
    UI.bodyDraft = null; // the fields fill with the picked day's values
    render();
  } else if (el.dataset.f === 'body-m') {
    UI.bodyMeasure = el.value;
    render();
  } else if (el.dataset.f === 'ex-rest') {
    // A rest already counting down keeps going; the new one starts after the next set.
    const s = curSession();
    const it = s && s.items[+el.dataset.i];
    if (!it) return;
    if (+el.value) it.rest = +el.value; else delete it.rest;
    save(s);
  } else if (el.dataset.f === 'rt-rest') {
    const it = UI.draft && UI.draft.items[+el.dataset.i];
    if (!it) return;
    if (+el.value) it.rest = +el.value; else delete it.rest;
    UI.draft.changed = true;
  } else if (el.dataset.pref) {
    setPref(el.dataset.pref, el.checked);
    render();
  }
});
main.addEventListener('focusout', () => {
  setTimeout(() => { if (UI.dirtyRender && !isField(document.activeElement)) render(); }, 0);
});
$('#back').addEventListener('click', back);
$('#syncDot').addEventListener('click', () => go('log'));
$('#gear').addEventListener('click', () => push('settings'));
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) { if (UI.screen === 'routine') commitDraft(true); go(b.dataset.tab); }
});
// A plan link opened while the app is already open in this tab.
window.addEventListener('hashchange', () => {
  if (!takePlanLink()) return;
  if (UI.screen === 'routine') commitDraft(true);
  if (UI.screen === 'setup') render(); else openPlanIn();
});
window.addEventListener('online', () => Sync.run());
window.addEventListener('offline', renderSyncState);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    holdEnd();
    flushPending();
    // Mid-workout the phone gets locked between every set; the 10-minute upload covers that.
    if (outbox.size && !activeToday()) Sync.run({ keepalive: true });
  } else {
    if (Sync.conf && (Sync.error || Date.now() - Sync.lastPullAt > PULL_EVERY_MS)) Sync.run({ pull: true });
    else if (outbox.size && !activeToday()) Sync.run();
    safeRender();
  }
  syncWakeLock();
});
setInterval(renderSyncState, 60000);

/* ============================== boot ============================== */
async function boot() {
  try { await openDB(); await loadAll(); } catch (e) { storageBroken = true; }
  if (meta.sync && meta.sync.url) {
    Sync.conf = { url: meta.sync.url, key: meta.sync.key };
    Sync.lastPull = meta.sync.lastPull || 0;
  }
  if (meta.prefs && meta.prefs.coach === false && !R.get('prefs')) setPref('coach', false);
  if (!storageBroken) redateSessions();
  applyTheme();
  UI.screen = meta.setup || storageBroken ? 'today' : 'setup';
  // Opened from a shared plan's link: show the plan. A first-timer sets up first, then sees it.
  if (takePlanLink() && UI.screen === 'today') { UI.tab = 'plan'; UI.stack = ['plan']; UI.screen = 'planin'; }
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (Sync.conf) Sync.run({ pull: true });
}
boot();
})();
