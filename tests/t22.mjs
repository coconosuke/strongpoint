// T22。配布物の編集操作と、同じ専用プロファイルで再起動したChromiumでの実寸を照合する。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { tmpdir } from 'node:os';
import { startServer } from '../tools/server.mjs';
import { openPage, ROOT, waitTitle } from './lib/browser.mjs';
import { VEH } from '../src/war/vehicles.js';
import { vehOv, BTN, INFO } from '../src/ui/hudlayout.js';
import { Match } from '../src/app/game.js';

// 実装の編集可否判定とは独立した期待表。乗ると降りるは同じidでも別の配置。
const both = 'fire fireL ads spot comm pause loadout i_minimap i_squad i_compass i_obj i_feed i_vitals'.split(' ');
const passenger = 'reload nade gad heal fmode zoom light wpn1 wpn2 i_ammo'.split(' ');
const vehicle = 'veh view i_vehp i_seats'.split(' ');
const arrows = ['vL','vR','vF','vB'];
const expected = {
  inf: [...both, ...passenger, 'stick','crouch','breath','vault','jump','melee','leanL','leanR','pick','rally','call','veh','i_board'],
  'g.d': [...both, ...vehicle, 'stick', ...arrows],
  'g.p': [...both, ...vehicle, ...passenger],
};
const dir = path.join(ROOT, 'test-results/T22');
mkdirSync(dir, { recursive: true });
const out = mkdtempSync(path.join(dir, 'run-'));
console.log(out);
const report = { complete: false, expected, routes: [], edits: [], bulk: [], errors: [] };
const save = () => writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2));

function harness({ expected, control }) {
  const a = window.__app, h = a.hud, s = a.settings;
  const bar = () => h.editBar;
  const el = id => id === 'stick' ? h.stickEl : id.startsWith('i_') ? h.info[id.slice(2)] : h.btn[id];
  const event = (node, type, x = 0, y = 0) => node.dispatchEvent(new PointerEvent(type,
    { bubbles: true, pointerId: 22, clientX: x, clientY: y, pointerType: 'touch' }));
  const tap = node => { event(node, 'pointerdown'); event(node, 'pointerup'); };
  const action = k => tap(bar().querySelector('[data-a="' + k + '"]'));
  const change = (node, v, name) => { node.value = v; node.dispatchEvent(new Event(name, { bubbles: true })); };
  const pick = id => change(bar().querySelector('select.nm'), id, 'change');
  const slider = (k, v) => change(bar().querySelector('[data-k="' + k + '"]'), v, 'input');
  const rect = id => {
    const e = el(id), q = e.getBoundingClientRect();
    return { x: q.left + q.width/2, y: q.top + q.height/2, w: q.width, h: q.height, o: +getComputedStyle(e).opacity };
  };
  const group = p => p === 'inf' ? s.hud : s.hudVeh[p];
  const ids = p => expected[p].filter(id => p !== 'g.d' || (control === 'arrows' ? id !== 'stick' : !['vL','vR','vF','vB'].includes(id)));
  const open = () => a.editHud(() => {});
  const go = p => {
    for (let i = 0; i < 3 && h.editProf !== p; i++) tap(bar().querySelector('.prof'));
    if (h.editProf !== p) throw Error('profile ' + h.editProf + ' / ' + p);
    const names = [...bar().querySelectorAll('select.nm option')].map(o => o.value).filter(Boolean);
    if (names.sort().join() !== ids(p).sort().join()) throw Error('targets ' + p + ' ' + names.join());
  };
  const key = 'hardentry.v1.settings';
  const saved = () => JSON.parse(localStorage.getItem(key));
  const drag = (id, dx, dy) => {
    const r = rect(id);
    event(el(id), 'pointerdown', r.x, r.y);
    event(h.root, 'pointermove', r.x+dx, r.y+dy);
    event(h.root, 'pointerup', r.x+dx, r.y+dy);
  };
  const check = (ok, label) => { if (!ok) throw Error(label); };
  window.t22 = { a, h, s, ids, el, bar, tap, action, change, pick, slider, rect, group, open, go, saved, drag, check };
}

async function individual() {
  const { s, h, ids, open, go, pick, action, group, rect, drag, slider, saved, check } = window.t22;
  const result = [];
  open();
  for (const [n,p] of ['inf','g.d','g.p'].entries()) {
    go(p);
    for (const id of ids(p)) {
      pick(id);
      check(h.sel === id, 'selection ' + id);
      if (p !== 'inf') {
        const label = () => h.editBar.querySelector('[data-a=sync]').textContent;
        if (label() === '歩兵と同期') action('sync');
        check(label() === '乗り物で同期', id + ' shared');
        action('sync');
        check(label() === 'この組だけ', id + ' own');
      }
      const before = rect(id), scale = 0.8 + 0.1*n, opacity = 0.4 + 0.1*n;
      const dx = before.x < innerWidth/2 ? 9+n : -9-n, dy = before.y < innerHeight/2 ? 7+n : -7-n;
      drag(id, dx, dy); slider('s',scale); slider('o',opacity);
      if (id === 'stick') await Promise.all(h.stickEl.getAnimations().map(q => q.finished));
      const after = rect(id), v = group(p)[id];
      const err = Math.hypot(after.x-before.x-dx,after.y-before.y-dy);
      check(before.w > 0 && before.h > 0 && after.h > 0 && err <= 1, JSON.stringify({p,id,before,after,err}));
      check(Math.abs(v.s-scale)<1e-6 && Math.abs(v.o-opacity)<1e-6, 'stored '+id);
      check(Math.abs(after.o-opacity)<1e-6, JSON.stringify({p,id,after,opacity}));
      // 自動幅は手動配置へ移ると切り替わるので、同じ座標で等倍を実測する。
      slider('s',1);
      const full = rect(id);
      check(Math.abs(after.w - scale*full.w) < 0.1, JSON.stringify({p,id,after,full,scale}));
      slider('s',scale);
      result.push({ p, id, after, value: { ...v }, err });
    }
  }
  action('done');
  const stored = saved();
  check(JSON.stringify(stored.hud) === JSON.stringify(s.hud) && JSON.stringify(stored.hudVeh) === JSON.stringify(s.hudVeh), 'saved groups');
  return result;
}

async function restore(rows) {
  const { h, group, open, go, rect, action, check } = window.t22;
  open();
  for (const r of rows) {
    go(r.p);
    if (r.id === 'stick') await Promise.all(h.stickEl.getAnimations().map(q => q.finished));
    const q = rect(r.id);
    r.restart = q;
    r.error = Math.hypot(q.x-r.after.x, q.y-r.after.y);
    check(r.error <= 1 && q.w === r.after.w && q.h === r.after.h && q.o === r.after.o, JSON.stringify(r));
    check(JSON.stringify(group(r.p)[r.id]) === JSON.stringify(r.value), r.p + r.id + ' settings');
  }
  action('done');
  h.show(true);
  h.feed('アルファ1　M4A1　オスカー1');
  for (const r of rows.filter(r => r.id === 'i_feed')) {
    h.vehProf = r.p === 'inf' ? null : r.p; h.layout();
    const q = rect(r.id);
    check(h.info.feed.firstChild?.textContent.includes('オスカー1') && q.o === r.after.o &&
      q.w === r.after.w && q.x === r.after.x && q.y === r.after.y, 'live log ' + r.p);
    r.live = q;
  }
  h.vehProf = null;
  return rows;
}

function bulk({ from, exclusive, axes }) {
  const { s, h, open, go, pick, group, ids, rect, action, check, saved } = window.t22;
  const profiles = ['g.d','g.p'], V = s.hudVeh;
  // 同期対象外の組・操作方式・廃止項目・個別指定にも値を入れて保護を確認。
  for (const p of profiles) {
    const H = group(p);
    H.i_subs = { x: 92, o: 0.3 }; H.drone = { s: 0.75 }; H.unknown = { x: -15 };
    H.fire.hide = true; H.i_feed.hide = false;
    if (p === 'g.d') {
      H.reload = { x: 99 }; H.i_ammo = { o: 0.45 };
      if (s.vehCtl === 'stick') H.vL = { x: 72 };
      else H.stick = { x: 84, o: 0.9 };
      H.stick.spr = 1.69;
    } else { H.stick = { s: 1.1 }; H.vL = { x: 11 }; }
  }
  V['a.d'] = { fire: { x: 288 } }; V['a.p'] = { i_feed: { y: 52 } };
  V._all = { ...V._all, i_vehp: { x: 42, y: 76, s: 1.15, o: 0.8, ax0: 'c' }, i_subs: { o: 0.7 } };
  const before = structuredClone(s);
  const layout = ['x','y','s','o','ay','preset','ax0'];
  const extract = x => Object.fromEntries(layout.filter(k => x?.[k] != null).map(k => [k,x[k]]));
  // 独立した期待表から、設定全体の書き換え可能な部分だけを組み立てる。
  const want = structuredClone(before);
  const checks = [];
  for (const p of profiles) for (const id of ids(p)) {
    const local = want.hudVeh[p][id];
    const veh = exclusive.includes(id);
    for (const k of layout) delete local[k];
    if (veh) {
      delete local.sync; local.vsync = true;
      if (!Object.keys(extract(want.hudVeh._all[id])).length) {
        const source = id.startsWith('v') && id !== 'veh' && id !== 'view' ? 'g.d' : from;
        want.hudVeh._all[id] = extract(before.hudVeh[source][id]);
      }
    } else { local.sync = true; delete local.vsync; }
    checks.push({ p, id, ref: veh ? '_all' : 'inf' });
  }
  open(); go(from);
  action('syncAll');
  check(JSON.stringify(before) === JSON.stringify(s), 'first tap');
  action('syncAll');
  for (const test of checks) {
    const { p, id, ref } = test;
    go(p); pick(id);
    const label = h.editBar.querySelector('[data-a=sync]').textContent;
    check(label === (ref === 'inf' ? '歩兵と同期' : '乗り物で同期'), p + id + label);
    const src = ref === 'inf' ? s.hud[id] : V._all[id];
    const box = rect(id);
    const [ax, ay] = axes[id];
    const x = ax === 'l' ? 47+src.x : ax === 'r' ? 844-47-src.x : 422+src.x;
    const y = ay === 'b' ? 390-21-src.y : 6+src.y;
    const error = Math.hypot(box.x-x, box.y-y);
    test.error = error;
    check(box.w > 0 && box.h > 0 && error <= 1, JSON.stringify({p,id,box,x,y,error}));
    const val = k => +h.editBar.querySelector('[data-k='+k+']').value;
    check(val('o') === src.o && val('s') === src.s, 'slider ' + p + id);
  }
  action('done');
  return { want, actual: saved(), checks };
}

function regression() {
  const { h, s, open, go, pick, tap, action, bar, slider, rect, check } = window.t22;
  const V = s.hudVeh;
  s.hud.gear = { x: 100, y: 211 }; delete s.hud.nade;
  delete s.hud.i_feed;
  open();
  const base = rect('i_feed');
  pick('i_feed');
  tap(bar().querySelector('[data-n=l]'));
  const step = rect('i_feed');
  check(Math.abs(base.x-step.x-1)<0.01 && step.y===base.y,'feed nudge');
  pick('nade'); slider('o',0.3);
  check(s.hud.nade.x === 100 && s.hud.nade.y === 211 && !s.hud.gear.o, 'gear fallback');
  action('done'); open();
  tap(bar().querySelector('.prof'));
  check(h.editProf === 'g.d','reopened profile');
  pick('i_feed'); slider('o',0.65);
  check(s.hud.i_feed.o === 0.65, 'edit from vehicle');
  delete V._all.i_feed;
  action('sync'); slider('o',0.7);
  go('g.p'); pick('i_feed');
  check(rect('i_feed').o === 0.65, 'isolate infantry');
  action('sync');
  check(rect('i_feed').o === 0.7, 'join vehicles');
  action('sync'); slider('o',0.55);
  go('g.d'); pick('i_feed'); slider('o',0.6);
  check(s.hud.i_feed.o === 0.65 && V._all.i_feed.o === 0.6 && V['g.p'].i_feed.o === 0.55, 'detach');
  go('g.p'); pick('i_feed'); action('sync');
  check(rect('i_feed').o === 0.65, 'rejoin infantry');
  action('done');
  // 初期化の直後に保存ボタンが移動すると、編集を終えるタップがゲームに届かない。
  open(); pick('i_feed');
  const grip = bar().querySelector('.grip');
  const pointer = (type, x) => grip.dispatchEvent(new PointerEvent(type,
    { bubbles: true, pointerId: 53, clientX: x, clientY: 130 }));
  pointer('pointerdown', 350); pointer('pointermove', 180); pointer('pointerup', 180);
  const done = () => bar().querySelector('[data-a=done]').getBoundingClientRect();
  const pos = done();
  const result = { nudge: base.x-step.x, driver: V._all.i_feed.o, passenger: s.hud.i_feed.o };
  action('resetAll'); check(s.hud.i_feed.o === 0.65, 'confirm reset');
  action('resetAll'); check(!s.hud.i_feed, 'reset');
  result.saveShift = Math.hypot(pos.x-done().x, pos.y-done().y);
  check(result.saveShift === 0, 'save moved on reset');
  action('done');
  return result;
}

function routes() {
  for (const [type, d] of Object.entries(VEH)) {
    const m = Object.create(Match.prototype);
    m.app = { settings: { vehCtl: 'arrows' } };
    m.S = { war: true, veh: [{ id: 1, type, hp: 100, hp0: 100, spd: 0, seats: [] }] };
    for (const [i, seat] of d.seats.entries()) {
      m.p = { alive: true, veh: { id: 1, seat: i } };
      const v = m._vehView();
      assert.equal(v.prof, i === 0 ? 'g.d' : 'g.p');
      assert.equal(v.arrows, i === 0);
      assert.equal(v.seat, seat.nm);
      report.routes.push({ type, name: v.name, seat: i+1, role: v.seat, profile: v.prof, view: v.view });
    }
  }
  assert.equal(report.routes.length, 48);
}

// テストごとの空のプロファイルを使用。再起動時にストレージの書き戻しや設定の注入は行わない。
const server = await startServer(ROOT);
const tmp = mkdtempSync(path.join(tmpdir(), 't22-browser-'));
let ctx;
async function editor(control, init) {
  const browser = {
    newContext: async options => {
      ctx = await chromium.launchPersistentContext(path.join(tmp, control), {
        ...options, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
        args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
      });
      return ctx;
    },
  };
  const env = { browser, base: `http://127.0.0.1:${server.port}/` };
  return openPage(env, 'dist/claude/preview.html', { w:844, h:390, mobile:true, touch:true, init,
    safe: { left:47, right:47, bottom:21, top:0 } });
}

async function checkBar(page) {
  await page.evaluate(() => window.t22.open());
  await page.locator('.hud-editbar .prof').tap({ timeout: 60000 });
  await page.locator('.hud-editbar select').selectOption('i_feed');
  report.editor = [];
  for (const [width, height] of [[844,390],[568,320],[390,844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(([w,h]) => innerWidth === w && innerHeight === h && __app.stage.w === Math.max(w,h), [width,height]);
    const r = await page.evaluate(() => {
      const h = __app.hud, b = h.editBar;
      const q = b.getBoundingClientRect();
      return { id:h.sel, p:h.editProf, left:q.left, top:q.top, right:q.right, bottom:q.bottom, overflow:b.scrollWidth-b.clientWidth };
    });
    report.editor.push({ width, height, ...r });
    await page.screenshot({ path:path.join(out, width+'.png') });
    assert.equal(r.id, 'i_feed');
    assert.equal(r.p, 'g.d');
    assert.ok(r.left >= 47 && r.top >= 0 && r.right <= width-47 && r.bottom <= height-21 && r.overflow <= 1, JSON.stringify(r));
  }
}


try {
  routes();
  for (const control of ['stick','arrows']) {
    // 読み直し時は保存値に触れない。
    const init = `if (!localStorage.getItem('hardentry.v1.settings')) localStorage.setItem('hardentry.v1.settings',JSON.stringify({quality:'low',fps:30,jumpBtn:true,vehCtl:'${control}'}))`;
    let { page, logs } = await editor(control, init);
    const ready = async () => {
      await waitTitle(page);
      await page.evaluate(harness, { expected, control });
      report.build = await page.evaluate(() => window.__BUILD);
      assert.equal(await page.evaluate(() => __app.settings.vehCtl),control);
    };
    await ready();
    const rows = await page.evaluate(individual);
    assert.deepEqual(logs.filter(q => q.startsWith('pageerror:')), []);
    await ctx.close();
    ({ page, logs } = await editor(control));
    await ready();
    const edits = await page.evaluate(restore, rows);
    report.edits.push({ control, edits });
    console.log(control, edits.length, 'max px', Math.max(...edits.map(r => r.error)));
    save();
    const original = await page.evaluate(() => window.t22.saved());
    for (const from of ['g.d','g.p']) {
      await page.evaluate(v => { Object.assign(window.__app.settings, v); __app.hud.layout(); }, original);
      const axes = Object.fromEntries([...new Set(Object.values(expected).flat())].map(id => {
        const def = id === 'stick' ? { ax: 'l', ay: 'b' } : id.startsWith('i_') ? INFO[id.slice(2)] : BTN[id];
        return [id, [def.ax, def.ay]];
      }));
      const { want, actual, checks } = await page.evaluate(bulk, { from, exclusive: [...vehicle,...arrows], axes });
      assert.deepEqual(actual, want);
      await page.reload(); await ready();
      const restored = await page.evaluate(() => window.__app.settings);
      assert.deepEqual(restored, want);
      for (const { p, id, ref } of checks) {
        const source = ref === 'inf' ? want.hud[id] : want.hudVeh._all[id];
        const v = vehOv(restored, p, id);
        for (const k of ['x','y','s','o','ay','ax0','preset']) assert.equal(v[k],source[k],p+id+k);
      }
      report.bulk.push({ control, from, checks, outsideChanges: 0 });
      console.log('bulk', control, from, checks.length);
      save();
    }
    report.edits.at(-1).regression = await page.evaluate(regression);
    if (control === 'stick') await checkBar(page);
    assert.deepEqual(logs.filter(q => q.startsWith('pageerror:')), []);
    await ctx.close(); ctx = null;
  }
  report.complete = true;
} catch (err) {
  report.errors.push(String(err.stack));
  throw err;
} finally {
  save();
  await ctx?.close();
  await server.close();
  rmSync(tmp, { recursive: true, force: true });
}
