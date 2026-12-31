// 作業20（0.1.158）: 押した 1 回が、かならず「した・覚えて少し後にした・できない合図」のどれかになる（画面なし。src/app/press.js と、走り出し・安全な場所の決まり）
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { curWeapon, curW, magCap } from '../../src/engine/actor.js';
import { canAim } from '../../src/engine/weapon.js';
import { sprintFree, canRise, SPRINT_HOLD } from '../../src/engine/move.js';
import { ceilAt, groundAt } from '../../src/engine/world.js';
import { heightAt } from '../../src/war/world.js';
import { wireAt } from '../../src/engine/deploy.js';
import { PressMemo, already, sceneOf, KEEP } from '../../src/app/press.js';
import { unsafeAt } from '../../src/engine/modes/war.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, low: false, act: null }, o);
// 射撃場に 1 人で立たせ、game.js と同じ順（押した → 送る前 → 1 ステップ → 送った後）で動かす
export function rig(cls, gun) {
  const G = createGame({ map: 'range', mode: 'war', wmode: 'range', size: 'small', seed: 3, roster: [{ pid: 'p1', name: 'P', team: 0, cls, gun }] }), S = G.S;
  const me = S.actors.find(a => a.pid != null); for (let i = 0; i < 400; i++) step(G, { [me.id]: idle(me) });
  if (!me.alive) { step(G, { [me.id]: idle(me, { act: [{ a: 'warDeploy', at: 'auto', cls, gun }] }) }); for (let i = 0; i < 600 && !me.alive; i++) step(G, { [me.id]: idle(me) }); for (let i = 0; i < 200; i++) step(G, { [me.id]: idle(me) }); }
  const g = { G, S, me, cues: [], q: [], ev: [], finger: false, place: null, slow: 1, now: 0 };
  g.M = new PressMemo({ clock: () => g.now, cue: (b) => g.cues.push(b) }); g.M.log = [];
  g.press = (b, act, ok) => { const w = already(me, act); g.said = w; if (w === 'doing' && act.a === 'switch') return; if (w === 'idle') g.cues.push(b); else if (!w) g.M.add(b, act, me, { ok }); g.q.push(act); };
  g.pull = (b = 'fire') => { if (me.ws.slot === 2 && me.ws.cook != null) return; g.M.shoot(b, me); g.finger = true; };
  g.tick = (o = {}) => { const cmd = idle(me, { fire: g.finger, act: g.q.length ? g.q.splice(0) : null, ...o }), sc = () => sceneOf(me, S, g.place); g.M.before(cmd, me, S, sc()); const ev = step(G, { [me.id]: cmd }); g.now += S.dt * 1000 * g.slow; g.M.after(me, S, ev, sc()); g.last = cmd; g.ev.push(...ev.filter(e => e.id === me.id || e.by === me.id).map(e => ({ ...e, t: S.t }))); return ev; };
  g.run = (n, o) => { for (let i = 0; i < n; i++) g.tick(typeof o === 'function' ? o(i) : o); };
  g.raw = (n, o) => { for (let i = 0; i < n; i++) step(G, { [me.id]: idle(me, typeof o === 'function' ? o(i) : o) }); };
  g.all = () => { const n = g.M.n; return n.in === n.did + n.no + n.off && !g.M.busy; };
  return g;
}
const less = (g, k = 5) => { const w = curWeapon(g.me); w.mag = Math.max(1, Math.min(w.mag, magCap(w)) - k); };
// 手がふさがっている状態
const STATES = {
  '何もしていない': g => g.raw(5),
  '走っている': g => g.raw(60, { mz: 1, sprint: true }),
  '持ち替え（しまう途中）': g => { g.raw(1, { act: [{ a: 'switch', slot: 1 }] }); g.raw(6); },
  '持ち替え（出す途中）': g => { g.raw(1, { act: [{ a: 'switch', slot: 1 }] }); for (let i = 0; i < 60 && g.me.ws.st !== 'draw'; i++) g.raw(1); g.raw(6); },
  'リロードの途中': g => { less(g); g.raw(1, { act: [{ a: 'reload' }] }); g.raw(48); },
  'リロードの終わり際': g => { less(g); g.raw(1, { act: [{ a: 'reload' }] }); for (let i = 0; i < 600 && g.me.ws.t > 0.15; i++) g.raw(1); },
  '包帯を巻いている': g => { g.me.hp = 50; g.raw(1, { act: [{ a: 'gear', id: 'bandage' }] }); g.raw(30); },
  '跳んでいる': g => { g.raw(1, { act: [{ a: 'jump' }] }); g.raw(10); },
  '近接を振っている': g => { g.raw(1, { act: [{ a: 'melee' }] }); g.raw(8); },
  '撃った直後': g => { g.raw(1, { fire: true }); g.raw(2); },
};
const ACTS = {
  '射撃（短く）': g => { g.pull(); return 6; }, '射撃（0.6秒押す）': g => { g.pull(); return 36; },
  'リロード': g => g.press('reload', { a: 'reload', fast: false }), '副武器': g => g.press('wpn2', { a: 'switch', slot: 1 }), '主武器': g => g.press('wpn1', { a: 'switch', slot: 0 }),
  '投げ物': g => g.press('nade', { a: 'gear', id: 'frag' }), '包帯': g => g.press('heal', { a: 'gear', id: 'bandage' }), '近接': g => g.press('melee', { a: 'melee' }),
  '跳ぶ': g => g.press('vault', { a: 'vault', jump: 1 }), '射撃モード': g => g.press('fmode', { a: 'mode', zoom: false }), '倍率': g => g.press('zoom', { a: 'zoom' }), 'ライト': g => g.press('light', { a: 'light' }),
};
const GUNS = [['assault', 'm4a1', '連射'], ['recon', 'hk417', '単発'], ['recon', 'at308', 'ボルト'], ['support', 'm249', 'ベルト'], ['engineer', 'm4super', '散弾（1発ずつ）'], ['recon', 'sks', 'クリップ']];

export default async function run() {
  const { check, attempt, done } = suite('20', '押した1回の行き先（0.1.158）');
  await attempt('状態と押し方の全組み合わせ', async () => {
    let n = 0, did = 0, cue = 0, doing = 0, kept = 0; const lost = [], slow = [];
    for (const [cls, gun, lb] of GUNS) for (const [sn, prep] of Object.entries(STATES)) for (const [an, act] of Object.entries(ACTS)) {
      const g = rig(cls, gun); less(g, 3); if (an === '包帯') g.me.hp = 60; prep(g); n++; g.said = null;
      const up = act(g), t0 = g.S.t; for (let i = 0; i < 60; i++) { if (up && i === up) g.finger = false; g.tick(); }
      const L = g.M.log, r = L.length ? L.at(-1).r : g.said;
      if (r === 'did') did++; else if (g.cues.length) cue++; else if (r === 'doing') doing++; else lost.push(`${lb}・${sn}・${an}: ${r}`);
      if (L.some(q => q.kept)) kept++;
      if (!g.all()) slow.push(`${lb}・${sn}・${an}: 残った ${JSON.stringify(g.M.n)}`);
    }
    check('6種の銃 × 手がふさがる10の状態 × 12の押し方: 押した回数と、行き先の決まった回数が同じ（消えた物は0）', !lost.length && !slow.length && did + cue + doing === n, `押した${n} ＝ した${did}（うち少し覚えてから${kept}に関わる）＋できない合図${cue}＋もうしている${doing}・消えた${lost.length}${lost.length ? ': ' + lost.slice(0, 6).join(' / ') : ''}${slow.length ? '・残り: ' + slow.slice(0, 4).join(' / ') : ''}`);
  });

  await attempt('覚える長さ', async () => {
    // ボルトの銃: リロードが終わる何秒前に引いたら撃てるか
    const rows = [];
    for (const left of [0.1, 0.2, 0.28, 0.35, 0.5, 0.8]) for (const hold of [false, true]) {
      const g = rig('recon', 'at308'); less(g, 2); g.raw(1, { act: [{ a: 'reload' }] }); for (let i = 0; i < 900 && g.me.ws.t > left; i++) g.raw(1);
      const sh = g.me.stats.sh, t0 = g.S.t; g.pull(); if (!hold) { g.tick(); g.finger = false; } g.run(120); const s = g.ev.find(e => e.e === 'shot'); rows.push({ left, hold, shots: g.me.stats.sh - sh, at: s ? +((s.t - t0) * g.S.dt).toFixed(2) : null, cue: g.cues.length, all: g.all() });
    }
    check('リロードが終わる 0.28 秒前までに引いた引き金は、終わった時に 1 発だけ出る。それより前に引いた分は、後で勝手に出ず、合図が出る（押したままでも同じ）', rows.every(r => r.all && (r.left <= 0.28 ? r.shots === 1 && !r.cue && r.at <= KEEP + 0.03 : r.shots === 0 && r.cue === 1)), rows.map(r => `${r.left}秒前${r.hold ? '・押したまま' : ''}: ${r.shots}発${r.at != null ? '（' + r.at + '秒後）' : ''}${r.cue ? '・合図' : ''}`));
    // 重い端末: 実際の時間で 0.3 秒を過ぎたら捨てる（試合の時間がゆっくりでも、古い操作が遅れて出ない）
    const g = rig('recon', 'at308'); less(g, 2); g.raw(1, { act: [{ a: 'reload' }] }); for (let i = 0; i < 900 && g.me.ws.t > 0.2; i++) g.raw(1);
    g.slow = 3; const sh = g.me.stats.sh; g.pull(); g.tick(); g.finger = false; g.run(60);
    check('こまが遅くて試合の時間がゆっくりの時も、実際の時間で 0.3 秒を過ぎた引き金は捨てて、合図を出す', g.me.stats.sh === sh && g.cues.length === 1 && g.all(), `発射${g.me.stats.sh - sh}・合図${g.cues.length}`);
  });

  await attempt('捨てる場面', async () => {
    const rows = [];
    const busy = (g) => { less(g); g.raw(1, { act: [{ a: 'gear', id: 'bandage' }] }); g.me.hp = 50; g.raw(1, { act: [{ a: 'gear', id: 'bandage' }] }); g.raw(20); };
    { const g = rig('assault', 'm4a1'); busy(g); g.press('melee', { a: 'melee' }); g.run(3); const w = g.M.waiting; g.me.alive = false; g.tick(); rows.push(['死亡', w === 'melee' && g.M.n.off === 1 && !g.M.busy]); }
    { const g = rig('assault', 'm4a1'); busy(g); g.press('melee', { a: 'melee' }); g.run(3); g.me.down = true; g.tick(); rows.push(['ダウン', g.M.n.off === 1 && !g.M.busy]); }
    { const g = rig('assault', 'm4a1'); busy(g); g.press('melee', { a: 'melee' }); g.run(3); g.place = {}; g.tick(); rows.push(['建てる物を選んだ', g.M.n.off === 1 && !g.M.busy]); }
    { const g = rig('assault', 'm4a1'); busy(g); g.press('melee', { a: 'melee' }); g.run(3); g.M.clear(); rows.push(['メニュー・地図を開いた', g.M.n.off === 1 && !g.M.busy]); }
    { const g = rig('assault', 'm4a1'); busy(g); let on = true; g.press('pick', { a: 'usebox', k: 'supply', id: 9999 }, () => on); g.run(3); const w = g.M.waiting; on = false; g.tick(); rows.push(['相手が無効になった', w === 'usebox' && g.M.n.no === 1 && g.cues.length === 1 && !g.M.busy]); }
    // 武器の切替: 副武器へ持ち替えている途中に押したリロードは、副武器への操作。主武器へ戻したら捨てる
    { const g = rig('assault', 'm4a1'); less(g, 8); const m0 = curWeapon(g.me).mag; curWeapon(g.me); g.me.inv.w[1].mag = 3; g.raw(1, { act: [{ a: 'switch', slot: 1 }] }); g.raw(4); g.press('reload', { a: 'reload', fast: false }); g.run(3); const w = g.M.waiting; g.press('wpn1', { a: 'switch', slot: 0 }); g.run(120); rows.push(['武器を切り替えた（前の銃のリロードは始まらない）', w === 'reload' && !g.ev.some(e => e.e === 'reload') && g.me.inv.w[0].mag === m0 && g.me.ws.slot === 0 && g.cues.includes('reload') && g.all()]); }
    // 引き金も同じ
    { const g = rig('recon', 'at308'); less(g, 2); g.raw(1, { act: [{ a: 'reload' }] }); for (let i = 0; i < 900 && g.me.ws.t > 0.2; i++) g.raw(1); g.pull(); g.tick(); g.finger = false; g.press('wpn2', { a: 'switch', slot: 1 }); const sh = g.me.stats.sh; g.run(120); rows.push(['引いた後に武器を切り替えた（次の銃から弾が出ない）', g.me.stats.sh === sh && g.me.ws.slot === 1 && g.all()]); }
    check('死亡・ダウン・場面の切替・武器の切替・相手がいなくなった時は、覚えた操作を捨てる', rows.every(r => r[1]), rows.map(r => `${r[0]} ${r[1] ? '○' : '×'}`));
    // 1 回分だけ: 続けて別の操作を押したら、最後の 1 つだけが残る
    const g = rig('recon', 'at308'); g.me.hp = 50; g.raw(1, { act: [{ a: 'gear', id: 'bandage' }] }); for (let i = 0; i < 900 && g.me.act && g.me.act.dur - g.me.act.t > 0.2; i++) g.raw(1);
    const n0 = !!g.me.act; g.press('pick', { a: 'usebox', k: 'supply', id: 9999 }); g.tick(); g.press('melee', { a: 'melee' }); g.tick(); const one = g.M.waiting; g.run(60);
    check('覚えるのは 1 回分だけ: 続けて別の操作を押すと、前の物は合図を出して捨て、最後の 1 つだけをする', n0 && one === 'melee' && g.cues.length === 1 && g.ev.filter(e => e.e === 'melee').length === 1 && g.all(), { act: n0, one, cues: g.cues, n: g.M.n });
  });

  await attempt('投げ物', async () => {
    const g = rig('assault', 'm4a1'); g.raw(1, { act: [{ a: 'gear', id: 'frag' }] }); for (let i = 0; i < 90 && g.me.ws.st !== 'draw'; i++) g.raw(1); for (let i = 0; i < 90 && g.me.ws.t > 0.2; i++) g.raw(1);
    const st = g.me.ws.st, n0 = g.me.inv.gear.find(q => q.id === 'frag').n; g.pull(); g.run(30); const pin = g.ev.filter(e => e.e === 'pin').length, thrown = g.ev.filter(e => e.e === 'throw').length;
    g.pull('fireL'); g.run(20); const second = g.ev.filter(e => e.e === 'throw').length; g.finger = false; g.run(5); const end = g.ev.filter(e => e.e === 'throw').length;
    check('投げ物を取り出し終わる 0.2 秒前に押すと、出た時にピンを抜いて握る。握っている間にもう 1 つの射撃ボタンに触れても投げず、離した時に 1 つだけ投げる', st === 'draw' && pin === 1 && thrown === 0 && second === 0 && end === 1 && g.me.inv.gear.find(q => q.id === 'frag').n === n0 - 1 && g.all(), { st, pin, thrown, second, end });
  });

  await attempt('撃つ速さ', async () => {
    // 1 秒に 12 回引く: 弾の間は、その銃の間隔より短くならない。撃った数は引いた数を超えない
    const rows = [];
    for (const [cls, gun, lb] of [['recon', 'hk417', '単発'], ['recon', 'at308', 'ボルト'], ['assault', 'm4a1', '連射']]) {
      const g = rig(cls, gun), W = curW(g.me); g.me.inv.w[0].mag = magCap(g.me.inv.w[0]); if (gun === 'm4a1') g.me.inv.w[0].mode = W.modes.indexOf('auto') < 0 ? 0 : W.modes.indexOf('auto');
      let pulls = 0; for (let i = 0; i < 180; i++) { if (i % 5 === 0) { g.pull(); pulls++; } if (i % 5 === 2) g.finger = false; g.tick(); } g.finger = false; g.run(40);
      const T = g.ev.filter(e => e.e === 'shot').map(e => e.t), gap = Math.min(...T.slice(1).map((t, i) => t - T[i])) * g.S.dt, min = Math.max(60 / W.rpm, 0) - g.S.dt - 1e-6;
      rows.push({ lb, pulls, shots: T.length, gap: +gap.toFixed(3), rpm: +(60 / W.rpm).toFixed(3), ok: gap >= min && T.length <= pulls && g.all() });
    }
    check('速く続けて引いても、弾の間はその銃の間隔より短くならず、撃った数は引いた数を超えない', rows.every(r => r.ok), rows.map(r => `${r.lb}: 引いた${r.pulls}・撃った${r.shots}・いちばん短い間${r.gap}秒（銃の間隔${r.rpm}秒）`));
    // 連射の銃を、持ち替えの途中から引き続ける: 出たら撃ち始めて、引いている間は続く
    const g = rig('assault', 'm4a1'); const wi = g.me.inv.w[0], W = curW(g.me); wi.mode = Math.max(0, W.modes.indexOf('auto')); g.raw(1, { act: [{ a: 'switch', slot: 1 }] }); g.raw(60); g.raw(1, { act: [{ a: 'switch', slot: 0 }] }); for (let i = 0; i < 90 && g.me.ws.st !== 'draw'; i++) g.raw(1); for (let i = 0; i < 90 && g.me.ws.t > 0.15; i++) g.raw(1);
    g.pull(); g.run(60); const T = g.ev.filter(e => e.e === 'shot').map(e => e.t), gaps = T.slice(1).map((t, i) => (t - T[i]) * g.S.dt); g.finger = false; g.run(20);
    check('連射の銃を出し終わる前から引き続けると、出た所から撃ち始め、間をあけずに続く', T.length >= 6 && Math.max(...gaps) <= 60 / W.rpm + 2 * g.S.dt && g.ev.filter(e => e.e === 'shot').length - T.length <= 1, `${T.length}発・間の最大${Math.max(...gaps).toFixed(3)}秒`);
  });

  await attempt('走り出しの決まり', async () => {
    // 走れるかの決まりを 1 つにまとめた。まとめる前の式と、すべての組み合わせで同じ
    const g = rig('assault', 'm4a1'), S = g.S, a = g.me; let n = 0, bad = 0, yes = 0;
    const old = (S, a, inp) => { let mx = inp.mx || 0, mz = inp.mz || 0; const mag = Math.hypot(mx, mz); if (mag > 1) { mx /= mag; mz /= mag; } const reloading = !!a.ws && (a.ws.st === 'reload' || a.ws.st === 'shell' || a.ws.st === 'consol'); const busy = (inp.ads && canAim(a)) || !!inp.lean || (inp.fire ? 0 : a.trigT) < SPRINT_HOLD || reloading;
      return !!(inp.sprint && !busy && mz > 0.55 && !a.down && !a.act && !a.cuffed && !a.comply && !(a.ws && a.ws.slot === 1 && a.inv && a.inv.long === 'shield') && !(S.deps && S.deps.length && wireAt(S, a.x, a.z, a.y)) && !(a.wet > 0.42)); };
    const st0 = a.ws.st, keep = { act: a.act, down: a.down, wet: a.wet, trigT: a.trigT };
    for (const sprint of [true, false]) for (const [mx, mz] of [[0, 1], [0, 0.5], [0, 0.56], [0.9, 0.6], [2, 2], [0, 0], [0, -1], [3, 2]]) for (const ads of [false, true]) for (const lean of [0, 1]) for (const fire of [false, true]) for (const trigT of [0, 0.39, 0.4, 9]) for (const st of ['ready', 'reload', 'shell', 'consol', 'draw']) for (const act of [null, { k: 'bandage' }]) for (const down of [false, true]) for (const wet of [0, 0.42, 0.43]) {
      Object.assign(a, { act, down, wet, trigT }); a.ws.st = st; const inp = { sprint, mx, mz, ads, lean, fire }; n++; const r = sprintFree(S, a, inp); if (r) yes++; if (r !== old(S, a, inp)) bad++;
    }
    Object.assign(a, keep); a.ws.st = st0;
    check('走れるかの決まりは、まとめる前の式と全部の組み合わせで同じ（ボットの走り方は変わらない）', bad === 0 && yes > 0, `${n}通り・走れる${yes}・違い${bad}`);
    // 立ち上がって走り出すまで
    const rows = [];
    for (const [lb, st] of [['しゃがみ', 1], ['伏せ', 2]]) {
      const q = rig('assault', 'm4a1'); q.raw(150, { stance: st }); const s0 = q.me.st; let run = null, top = 0, jump = 0, prev = q.me.st;
      for (let i = 0; i < 150; i++) { q.raw(1, { stance: 0, sprint: true, mz: 1 }); jump = Math.max(jump, Math.abs(q.me.st - prev)); prev = q.me.st; if (q.me.sprint && run == null) run = (i + 1) * q.S.dt; top = Math.max(top, q.me.spd || 0); }
      const u = rig('assault', 'm4a1'); u.raw(150, { stance: st }); u.raw(st === 1 ? 6 : 30, { stance: 0, sprint: true, mz: 1 }); let ran = false; u.raw(90, () => { ran = ran || u.me.sprint; return { stance: 0, mz: 1 }; });
      rows.push({ lb, s0, run: +run.toFixed(2), jump: +jump.toFixed(3), top: +top.toFixed(2), stood: u.me.st < 0.01, ran, spd: +(u.me.spd || 0).toFixed(2) });
    }
    check('立ち上がりは今までの速さのまま（1 こまで切り替わらない）。しゃがみから 0.2 秒、伏せから 1 秒ほどで走り出し、途中でダッシュを離すと、立った後はふつうに歩く', rows.every(r => r.s0 > 0.9 && r.jump < 0.07 && r.stood && !r.ran && r.spd > 1.5 && r.spd < r.top - 0.8) && Math.abs(rows[0].run - 0.2) < 0.05 && Math.abs(rows[1].run - 1.0) < 0.1, rows);
  });

  await attempt('低い天井', async () => {
    // 川の町の建物の中から、立つと頭がつかえる所（床から天井まで 1.3〜1.8m）を探す
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed: 3, roster: [{ pid: 'p1', name: 'P', team: 0 }] }), { S, w } = G, p = S.actors.find(a => a.pid != null); for (let i = 0; i < 10; i++) step(G, {});
    for (const a of S.actors) if (a !== p) { a.ai = null; }
    const low = []; for (const b of w.blds) { const [x0, z0, x1, z1] = b.rect; for (let x = x0 + 0.4; x < x1; x += 0.4) for (let z = z0 + 0.4; z < z1; z += 0.4) for (let k = 0, y = heightAt(w, x, z) + 0.1; k < 8; k++, y += 0.5) { const g = groundAt(w, x, z, y); if (!Number.isFinite(g)) continue; const c = ceilAt(w, x, z, g) - g; if (c > 1.27 && c < 1.78 && !low.some(q => Math.hypot(q[0] - x, q[1] - z) < 1)) low.push([x, z, g, c]); } if (low.length > 40) break; }
    const rows = []; for (const [x, z, y, c] of low) { Object.assign(p, { alive: true, dead: false, down: false, deployed: true, x, z, y, vx: 0, vz: 0, vy: 0, st: 1, stance: 1, act: null, veh: null, spawnProt: 9, hp: 100 }); for (let i = 0; i < 20; i++) step(G, { [p.id]: idle(p, { stance: 1 }) }); const c0 = ceilAt(w, p.x, p.z, p.y) - p.y; if (!(c0 > 1.25 && c0 < 1.8) || Math.hypot(p.x - x, p.z - z) > 0.6) continue; const rise = canRise(w, p); let top = 9; for (let i = 0; i < 60; i++) { step(G, { [p.id]: idle(p, { stance: 0, sprint: true, mz: 0.0 }) }); top = Math.min(top, p.st); } rows.push([+c0.toFixed(2), rise, +top.toFixed(2)]); if (rows.length >= 20) break; }
    check('天井が低い所（床から 1.25〜1.8m）では、ダッシュを入れても立たせない（立てるかの判定も、動きの計算も、しゃがんだまま）', rows.length >= 3 && rows.every(r => r[1] === false && r[2] >= 0.98), `${low.length}か所のうち${rows.length}か所: ${JSON.stringify(rows.slice(0, 6))}`);
  });

  await attempt('安全な場所の印', async () => {
    // 64 人の試合で、出撃の画面を開いたままの人から見た印の切り替わり
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 3, roster: [{ pid: 'p1', name: 'P', team: 0 }] }), S = G.S, m = S.m, p = S.actors.find(a => a.pid != null), st = new Map(), gaps = []; let flips = 0, ng = 0, seen = 0;
    for (let i = 0; i < 60 * 90; i++) {
      if (i === 60 * 2) { p.alive = false; p.dead = true; p.hp = 0; p.deployAt = null; m.respawn = m.respawn.filter(r => r.id !== p.id); m.respawn.push({ id: p.id, at: S.t + 1 }); }
      step(G, {}); if (i < 60 * 3) continue;
      for (const at of m.flags.map(f => f.id).concat(S.actors.filter(b => b.team === 0 && b.squad === p.squad && b !== p && b.alive).map(b => 'sq:' + b.id))) { const u = unsafeAt(S, p, at), q = st.get(at); seen++; if (u) ng++; if (q && q.u !== u) { flips++; gaps.push((i - q.i) / 60); } if (!q || q.u !== u) st.set(at, { u, i }); }
    }
    check('「安全に出られる所がない」の印は、1 秒より短い間では切り替わらない（前は 0.2 秒で点いたり消えたりした）', ng > 0 && gaps.every(g => g >= 0.95), `90秒で切り替わり${flips}回・いちばん短い間${gaps.length ? Math.min(...gaps).toFixed(2) : '—'}秒・印の付いていた割合${(ng / seen * 100).toFixed(1)}%`);
  });
  await attempt('名前のぶつかり', async () => {
    // 画面の側の部品（クラス）で、関数の名前と、値を入れる項目の名前が同じだと、その出来事が来た時に止まる（作業20の途中で起きた。T26 が見つけた）
    const fs = await import('node:fs'), path = await import('node:path'), root = path.resolve(import.meta.dirname, '../../src'), bad = []; let files = 0, names = 0;
    for (const dir of ['app', 'ui', 'render', 'audio']) { const D = path.join(root, dir); if (!fs.existsSync(D)) continue; for (const f of fs.readdirSync(D).filter(f => f.endsWith('.js'))) { const t = fs.readFileSync(path.join(D, f), 'utf8'), skip = new Set(['if', 'for', 'while', 'switch', 'constructor', 'catch']); files++;
      const M = new Set([...t.matchAll(/^  (?:async )?([A-Za-z_$][\w$]*)\s*\([^\n]*\)\s*\{/gm)].map(q => q[1]).filter(n => !skip.has(n))); names += M.size; for (const [, n] of t.matchAll(/this\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) if (M.has(n)) bad.push(dir + '/' + f + ' ' + n); } }
    check('画面の側の部品で、関数の名前と値を入れる項目の名前がぶつからない', files > 15 && names > 200 && !bad.length, `${files}ファイル・関数${names}${bad.length ? '・ぶつかり ' + [...new Set(bad)].join('、') : '・ぶつかり0'}`);
  });
  return done();
}
