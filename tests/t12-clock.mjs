// 記録の境界だけを仮想時計で検査。ゲームや実機の性能値には一切使用しない。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { device, makePage } from './t12-page.mjs';

makePage();
const page = fs.readFileSync(device + '/index.html', 'utf8');
const collector = page.match(/<script>\(function install\(config\)[\s\S]+?<\/script>/)[0].slice(8, -9);
function fixture() {
  let time = 0;
  const buttons = [], events = {};
  const app = { screens: { cur: 'title' }, settings: {}, diagnostics: {}, canvas: { width: 844, height: 390 },
    dyn: { i: 0 }, startWar(opts) { assert.equal(this._seed(), 7); assert.equal(opts.size, 'medium'); } };
  const dom = { body: { append() {} }, addEventListener(type, listener) { events[type] = listener; },
    createElement() { return { style: {}, dataset: {}, append(b) { buttons.push(b); }, replaceChildren() {} }; } };
  const scope = { document: dom, performance: { now: () => time }, navigator: {}, __app: app,
    innerWidth: 844, innerHeight: 390, devicePixelRatio: 1 };
  scope.window = scope;
  vm.runInNewContext(collector, scope);
  buttons[0].onclick();
  const m = scope.__t12;
  const g = { app, p: { alive: true }, hud: {}, w: { boxes: [] }, S: { actors: [], m: {}, items: [], t: 0 } };
  function tick(ms) {
    m.begin(g);
    const t = time;
    time += ms;
    g.S.t++;
    m.take(time);
    if (!g.hud.deployOn) { app.diagnostics.drawnAt = time; m.drawn(time); }
    m.frame(g, t, 0, 0);
  }
  return { m, g, dom, events, tick };
}

{
  const { m, g, tick } = fixture();
  g.hud.deployOn = true;
  tick(1000);
  assert.equal(m.report().session, undefined);
  g.hud.deployOn = false;
  tick(1000);
  m.press();
  tick(1000);
  assert.equal(m.report().buckets[0].samples.pressToTakeMs.n, 1);
  for (let i = 2; i < 1800; ++i) tick(1000);
  const r = m.report();
  assert.equal(r.end.reason, 'duration');
  assert.equal(r.buckets.length, 30);
  assert.ok(r.buckets.every(b => b.ms === 60000 && b.steps === 60 && b.draws === 60));
  assert.equal(r.buckets.reduce((n, b) => n + b.samples.drawGapMs.n, 0), 1799);
  assert.equal(r.buckets[0].samples.damageCallMs.mean, null);
  assert.equal(r.session.internalMemoryBytes, null);
  tick(500);
  assert.deepEqual(m.report(), r);
}
{
  const { m, g, dom, events, tick } = fixture();
  tick(100);
  dom.visibilityState = 'hidden';
  events.visibilitychange();
  g.hud.deployOn = true;
  tick(100);
  m.stop('match-end');
  const r = m.report();
  assert.equal(r.events[0].state, 'hidden');
  assert.equal(r.end.reason, 'match-end');
  assert.equal(r.buckets[0].deployFrames, 1);
  assert.equal(r.buckets[0].draws, 1);
  assert.equal(r.buckets[0].ms, 200);
}
console.log('T12 仮想時計で30区間の集計・途中終了・背景化を確認。性能計測の対象外。');
