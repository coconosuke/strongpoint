// T21。端末側の安全領域と実際の表示位置をステージ側の計算から独立に照合。
import fs from 'node:fs';
import path from 'node:path';
import { INIT, ROOT, launch, openPage, touchControls, waitTitle } from './lib/browser.mjs';
import { layoutCheck } from './lib/layout.mjs';

const SIZES = [
  { id: 'iphone14-横', w: 844, h: 390, insets: { l: 47, r: 47, b: 21 }, orient: 90 },
  { id: 'iphone14-縦', w: 390, h: 844, insets: { t: 47, b: 34 }, orient: 0 },
  { id: 'iphoneSE-横', w: 667, h: 375, insets: {}, orient: -90 },
  { id: 'iphoneSE-縦', w: 375, h: 667, insets: { t: 20 }, orient: 0 },
  { id: 'proMax-横', w: 932, h: 430, insets: { l: 59, r: 59, b: 21 }, orient: -90 },
  { id: 'proMax-縦', w: 430, h: 932, insets: { t: 59, b: 34 }, orient: 0 },
  { id: 'mini-横', w: 812, h: 375, insets: { l: 50, r: 50, b: 21 }, orient: 90 },
  { id: '小さい-横', w: 568, h: 320, insets: {}, orient: 90 },
  { id: 'iPad-横', w: 1180, h: 820, insets: { b: 20 }, orient: 90 },
  { id: 'PC', w: 1280, h: 720, insets: {}, orient: null },
  { id: 'island-left', w: 932, h: 430, insets: { l: 62, r: 17, b: 21 }, orient: 90 },
  { id: 'island-right', w: 932, h: 430, insets: { l: 17, r: 62, b: 21 }, orient: -90 },
  { id: 'notch-right', w: 844, h: 390, insets: { r: 47, b: 21 }, orient: -90 },
  { id: 'hole-left', w: 812, h: 375, insets: { l: 38, b: 16 }, orient: 90 },
  { id: 'hole-top', w: 844, h: 390, insets: { t: 28, b: 16 }, orient: 0 },
  { id: 'hole-portrait', w: 390, h: 844, insets: { t: 34, r: 18, b: 34, l: 12 }, orient: 0 },
  { id: 'home-portrait', w: 430, h: 932, insets: { t: 34, b: 59 }, orient: 180 },
  { id: 'rounded', w: 812, h: 375, insets: { l: 22, r: 22, t: 12, b: 20 }, orient: null },
];
const base = path.join(ROOT, 'test-results/T21');
fs.mkdirSync(base, { recursive: true });
const dir = fs.mkdtempSync(path.join(base, 'run-'));
console.log(dir);
const report = { complete: false, runs: [] };
function save() { fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(report, null, 2)); }

// 外接矩形の角だけが交差する丸ボタンを区別。
function overlaps(a, b) {
  const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
  if (a.circle && b.circle) return Math.hypot(dx, dy) < a.rx + b.rx;
  if (!a.circle && !b.circle) return dx < a.rx + b.rx && dy < a.ry + b.ry;
  const [c, q] = a.circle ? [a, b] : [b, a];
  return Math.hypot(Math.max(0, dx - q.rx), Math.max(0, dy - q.ry)) < c.rx;
}

function audit({ size, screen }) {
  const a = window.__app, hud = a.hud;
  const { t = 0, l = 0, r = 0, b = 0 } = size.insets;
  const safe = [l, t, size.w - r, size.h - b];
  const issues = [], items = [];
  const rect = e => {
    const q = e.getBoundingClientRect();
    return [q.left, q.top, q.right, q.bottom];
  };
  const visible = e => e && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility === 'visible';
  const check = (box, id) => {
    const d = Math.max(safe[0] - box[0], safe[1] - box[1], box[2] - safe[2], box[3] - safe[3]);
    if (d > 0.05) issues.push(['unsafe', id, +d.toFixed(2)]);
  };
  if (screen === 'HUD') {
    function add(e, id, circle = false) {
      if (!visible(e)) return;
      const box = rect(e);
      check(box, id);
      const [x1, y1, x2, y2] = box;
      const obj = { id, circle, x: (x1 + x2) / 2, y: (y1 + y2) / 2, rx: (x2 - x1) / 2, ry: (y2 - y1) / 2 };
      for (const other of items) {
        if (id.split('.')[0] !== other.id.split('.')[0] && overlaps(obj, other)) issues.push(['overlap', other.id, id]);
      }
      items.push(obj);
    }
    for (const [id, e] of Object.entries(hud.btn)) {
      add(e, id, !e.classList.contains('hb-wpn'));
      add(e.querySelector('.ct'), id + '.count', true);
    }
    add(hud.info.minimap, 'map', true);
    add(hud.stickEl, 'stick', true);
    for (const [id, selector] of Object.entries({ score: '.hud-obj .wb', compass: '.hud-compass', hp: '.hud-vitals .hp',
      points: '.hud-vitals .sqp', 'ammo.mode': '.hud-ammo .mode', 'ammo.count': '.hud-ammo .cnt', 'ammo.mags': '.hud-ammo .mags' })) {
      add(hud.root.querySelector(selector), id);
    }
    const required = ['fire','fireL','nade.count','gad.count','heal.count','ads','reload','crouch','vault','melee','leanL','leanR','nade','heal','gad','fmode','light','pause',
      'spot','comm','rally','call','wpn1','wpn2','map','stick','score','compass','hp','points','ammo.mode','ammo.count','ammo.mags'];
    for (const id of required) if (!items.some(e => e.id === id)) issues.push(['missing', id]);
    if (hud.btn.call.textContent.trim() !== '' || hud.info.vitals.querySelector('.sqp b').textContent !== '1234567')
      issues.push(['missing', 'points value']);
  }
  // 操作部と文字の実表示範囲。スクロール先の未表示部分はスクロール枠との交差で判定する。
  const root = screen === 'HUD' ? hud.root : screen.startsWith('deploy') ? document.querySelector('.hud-deploy.on') : document.querySelector('.screen.on');
  if (!root) issues.push(['missing', screen]);
  const checked = new Set();
  for (const e of root?.querySelectorAll('*') || []) {
    if (e.closest('svg,.hud-compass') || !visible(e)) continue;
    const text = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
    if (!text.length && !e.matches('button,input,textarea,.track,[role=button]')) continue;
    const clip = e.closest('.scroller,.scroll');
    const label = (e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 16);
    if (clip) {
      if (!checked.has(clip)) check(rect(clip), 'scroll ' + clip.className);
      checked.add(clip); continue;
    }
    if (e.matches('button,input,textarea,.track,[role=button]')) check(rect(e), label);
    for (const n of text) {
      const range = document.createRange();
      range.selectNodeContents(n);
      if (range.getBoundingClientRect().width) check(rect(range), label);
    }
  }
  return { issues, items };
}
// ステージ上の四隅に1つずつ印を置き、実際のCanvas変換後の文字範囲を端末の余白と照合。
function markers({ size, items }) {
  const { hud, stage } = window.__app, { w, h } = stage;
  const { l = 0, r = 0, t = 0, b = 0 } = size.insets;
  const bounds = stage.rotated ? [t, r, w - b, h - l] : [l, t, w - r, h - b];
  const c = hud.ovCtx, issues = [], matrix = [];
  const original = { fillText: c.fillText, arc: c.arc, moveTo: c.moveTo };
  const hints = ['flag','spot','ping','downm','req','callm','squad','sign'];
  const saved = hud.S;
  // 本人指定。投影位置とともに移動する文字の交差は固定HUD同士の不具合と分けて記録。
  const crossings = [];
  let mark, scale, count = 0, anchors = 0;
  const point = (x, y) => {
    const q = c.getTransform().transformPoint(new DOMPoint(x, y));
    return [q.x / Math.min(devicePixelRatio, 2), q.y / Math.min(devicePixelRatio, 2)];
  };
  c.fillText = function (text, x, y) {
    count++;
    const m = c.measureText(text);
    const [x1,y1] = point(x - m.actualBoundingBoxLeft, y - m.actualBoundingBoxAscent);
    const [x2,y2] = point(x + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent);
    const over = Math.max(bounds[0]-x1, bounds[1]-y1, x2-bounds[2], y2-bounds[3]);
    if (over > 0.05) issues.push(['label', mark.k, text, +over.toFixed(2)]);
    const cx = (x1+x2)/2, cy = (y1+y2)/2, rx = (x2-x1)/2, ry = (y2-y1)/2;
    const box = stage.rotated ? { x: size.w-cy, y: cx, rx: ry, ry: rx } : { x: cx, y: cy, rx, ry };
    const hits = items.filter(e => overlaps(box, e)).map(e => e.id);
    if (hits.length) crossings.push({ kind: mark.k, x: mark.x, y: mark.y, scale, text, box, hits });
    original.fillText.call(c, text, x, y);
  };
  function anchor(x, y) {
    const [px,py] = point(x,y);
    anchors++;
    if (Math.hypot(px - mark.x, py - mark.y) > 0.05) issues.push(['anchor', mark.k]);
  }
  c.arc = function (x, y, ...args) {
    if (mark.k === 'flag' || mark.k === 'downm') anchor(x, y);
    original.arc.call(c, x, y, ...args);
  };
  c.moveTo = function (x, y) {
    if (mark.k === 'spot' || mark.k === 'ping') anchor(x, y + (mark.k === 'spot' ? 6 : 9));
    original.moveTo.call(c, x, y);
  };
  try {
    for (scale of [0.7, 1, 1.6]) {
      hud.S = { ...saved, nameSize: 16, markSize: scale, flagMarkSize: scale };
      for (const k of hints) for (const x of [2, w-2]) for (const y of [2, h-2]) {
        mark = { k, x, y, col: '#ff8a24', t: k === 'flag' ? 'A' : 'アルファ1', goal: '攻撃', d: 21 };
        const n = count;
        hud.warMarks([mark]);
        if (count === n) issues.push(['missing', k]);
      }
      matrix.push({ scale, count, anchors });
    }
  } finally {
    Object.assign(c, original); hud.S = saved; hud.warMarks([]);
  }
  if (count !== 156 || anchors !== 96) issues.push(['missing', count, anchors]);
  return { count, anchors, matrix, issues, crossings };
}

function custom() {
  const { hud, settings } = window.__app;
  const saved = settings.hud, issues = [];
  const layout = { fireL: { x: 100, y: 188, o: 0.62, s: 0.9 }, i_ammo: { x: 125, y: 70 }, stick: { x: 132, y: 92 },
    nade: { x: 106, y: 221 }, melee: { x: 243, y: 45 }, ads: { x: 172, y: 89 }, rally: { hide: true } };
  const before = JSON.stringify(layout);
  try {
    settings.hud = layout; hud.layout();
    const { w, h, safe } = hud.stage, k = hud.k();
    for (const [id, ov] of Object.entries(layout)) {
      const e = id === 'stick' ? hud.stickEl : id === 'i_ammo' ? hud.info.ammo : hud.btn[id];
      const q = e.getBoundingClientRect();
      if (ov.hide) { if (!e.classList.contains('hidden')) issues.push(id); continue; }
      const [x,y] = hud.stage.toStage(q.x + q.width/2, q.y + q.height/2);
      const tx = id === 'i_ammo' ? w/2 + ov.x*k : id === 'stick' || id === 'fireL' ? safe.l + ov.x*k : w - safe.r - ov.x*k;
      if (Math.abs(x - tx) > 0.1 || Math.abs(y - (h - Math.max(4,safe.b) - ov.y*k)) > 0.1) issues.push([id, x, y]);
      if (ov.s && (Math.abs(q.width - 58*ov.s*k) > 0.1 || +e.style.opacity !== ov.o)) issues.push(id);
    }
    if (before !== JSON.stringify(settings.hud)) issues.push('mutated');
  } finally { settings.hud = saved; hud.layout(); }
  return issues;
}

function extras(size) {
  const { hud, input, game, stage } = window.__app;
  const { t = 0, l = 0, r = 0, b = 0 } = size.insets;
  const rect = e => e.getBoundingClientRect();
  const issues = [], counts = {};
  const bounds = (e, name) => {
    const q = rect(e);
    const d = Math.max(l-q.left, t-q.top, q.right-size.w+r, q.bottom-size.h+b);
    if (d > 0.05) issues.push(['unsafe', name, +d.toFixed(2)]);
  };
  const overlap = (e1, e2) => {
    const p = rect(e1), q = rect(e2);
    return Math.min(p.right, q.right) > Math.max(p.left, q.left) && Math.min(p.bottom, q.bottom) > Math.max(p.top, q.top);
  };
  for (const id of ['call','comm','nade','gad']) {
    const el = hud.btn[id], pid = 785, p = rect(el);
    const [x,y] = stage.toStage(p.x + p.width/2,p.y + p.height/2);
    input.ptr.set(pid, { kind: 'btn', el, btn: id });
    if (id === 'call') game._callMenu({ pid,x,y });
    else if (id === 'comm') game._commMenu({ pid,x,y });
    else game._slotMenu(id, pid,x,y);
    const radial = input.radial;
    if (!radial) { issues.push(['missing',id]); input.ptr.delete(pid); continue; }
    hud.radial(radial);
    const labels = [...hud.radialEl.querySelectorAll('.ri,.mid')];
    counts[id] = labels.length;
    if (labels.length !== radial.items.filter(Boolean).length + 1) issues.push(['missing',id]);
    for (const [i, e] of labels.entries()) {
      bounds(e, id + ' ' + e.textContent);
      for (const prev of labels.slice(0, i)) if (overlap(e, prev)) issues.push(['overlap', id, e.textContent, prev.textContent]);
    }
    if (Math.hypot(radial.x-x, radial.y-y) > 0.1) issues.push(['origin', id]);
    input.closeRadial(); input.ptr.delete(pid);
  }
  hud.feed('アルファ1　M4A1・頭　オスカー1');
  const line = hud.info.feed.firstChild;
  bounds(line, 'feed');
  for (const e of [hud.info.compass,hud.info.obj.querySelector('.wb'),hud.btn.pause]) {
    if (overlap(line, e)) issues.push(['overlap','feed',e.className]);
  }
  line.remove();
  const prev = game.p.ws.st;
  game._hud(0);
  const usual = hud.info.ammo.querySelector('.mode').textContent;
  if (!usual.startsWith('AUTO')) issues.push(['usual', usual]);
  for (const [state, text] of [['reload','RELOAD'],['consol',usual]]) {
    game.p.ws.st = state;
    game._hud(0);
    const mode = hud.info.ammo.querySelector('.mode');
    if (state === 'consol' ? mode.textContent !== text : !mode.textContent.includes(text)) issues.push(['missing', state]);
    bounds(hud.info.ammo, state);
    for (const id of ['melee', 'crouch', 'ads', 'fire']) {
      if (overlap(mode, hud.btn[id])) issues.push(['overlap', state, id]);
    }
  }
  game.p.ws.st = prev;
  game._hud(0);
  return { issues, counts };
}

const env = await launch();
try {
  const { page, logs } = await openPage(env, 'dist/claude/preview.html', { ...SIZES[0], touch: true, mobile: true, init: INIT });
  await waitTitle(page);
  report.browser = env.browser.version();
  report.build = await page.evaluate(() => {
    window.__app._seed = () => 7;
    window.__app.startWar({ wmode: 'conquest', size: 'small' });
    return window.__BUILD;
  });
  const { tapAt, center } = await touchControls(page);
  await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
  await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
  await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75);
  await tapAt(await center('#hud .dps-go'), 76);
  await page.waitForFunction(() => window.__app.game.p.alive && window.__app.game.p.ws.st === 'ready' &&
    document.querySelector('#hud [data-btn="call"]').offsetWidth > 0, null, { timeout: 90000 });
  await page.evaluate(async () => { window.__app.freeze = true; await document.fonts.ready; });
  const fakeWar = { pvp: true, war: true, mode: 'war', wmode: 'conquest', why: 'tickets', map: 'riverbend', per: 16, size: 'small', time: 1311, win: 0, myTeam: 0, score: [112, 0],
    rows: Array.from({ length: 32 }, (_, i) => ({ name: i ? (i < 16 ? 'アルファ' : 'オスカー') + ((i % 8) + 1) : 'ブラボー1', team: i < 16 ? 0 : 1, k: 20 - (i % 20), d: i % 7, a: i % 5, me: i === 0, bot: i > 0 })) };
  await page.evaluate(`window.overlaps = ${overlaps}; window.audit = ${audit}; window.layoutCheck = ${layoutCheck};`);
  const cdp = await page.context().newCDPSession(page);
  for (const size of SIZES) {
    const { l = 0, r = 0, t = 0, b = 0 } = size.insets;
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: l, right: r, top: t, bottom: b } });
    await page.setViewportSize({ width: size.w, height: size.h });
    const safe = await page.evaluate(s => {
      const a = window.__app, g = a.game, p = g.p;
      delete window.__testInsets;
      const raw = a.stage.deviceInsets();
      if (Object.keys(raw).some(k => raw[k] !== (s.insets[k] || 0))) throw Error('env ' + JSON.stringify(raw));
      window.__testOrient = s.orient;
      a.screens.hide(); a.hud.show(true); a.hud.deploy(null); a.stage.layout();
      g.S.m.sqp = { [p.team + ':' + p.squad]: 1234567 };
      g._hud(0);
      return a.stage.safe;
    }, size);
    const run = { size, safe, screens: {} };
    report.runs.push(run);
    run.screens = await page.evaluate(({ size, fakeWar }) => {
      const a = window.__app, screens = {};
      const inspect = screen => {
        const res = window.audit({ size, screen });
        const standard = window.layoutCheck();
        const issues = [...res.issues, ...standard.problems.map(p => [p.kind, p.el, p.by])];
        screens[screen] = { ...res, issues };
      };
      inspect('HUD');
      for (const equip of [false, true]) {
        a.game.dlo = equip;
        a.hud.deploy(a.game._warDeployData());
        inspect(equip ? 'deploy-gear' : 'deploy');
      }
      a.game.dlo = false; a.hud.deploy(null); a.hud.show(false);
      for (const [name, arg] of [['pause'], ['tablet'], ['result', fakeWar], ['title'], ['play'],
        ...['ctrl','sens','hud','gfx','snd','etc'].map(t => ['settings', t])]) {
        a.screens.reset(name, arg);
        inspect(name === 'settings' ? name + '-' + arg : name);
      }
      a.screens.hide(); a.hud.show(true); a.hud.layout(); a.game._hud(0);
      return screens;
    }, { size, fakeWar });
    if (Object.values(run.screens).some(v => v.issues.length)) process.exitCode = 1;
    if ([568, 844, 667].includes(size.w) && size.id.includes('横')) await page.screenshot({ path: path.join(dir, size.w + '.png') });
    run.extras = await page.evaluate(extras, size);
    run.custom = await page.evaluate(custom);
    run.marks = await page.evaluate(markers, { size, items: run.screens.HUD.items });
    if (run.extras.issues.length || run.custom.length || run.marks.issues.length) process.exitCode = 1;
    console.log(size.id, run.extras.issues, run.custom.length, run.marks.issues.length, Object.values(run.screens).reduce((n, q) => n + q.issues.length, 0));
    save();
  }
  report.errors = logs.filter(s => s.startsWith('pageerror:'));
  if (report.errors.length) process.exitCode = 1;
  report.complete = true;
} finally { save(); await env.close(); }
