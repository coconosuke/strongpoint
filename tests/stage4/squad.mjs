// 作業2: 5兵科と分隊長の役職。古い保存の移行・引き継ぎと世代・双眼鏡の重複・ボットの分隊長。
//   node tests/stage4.mjs 2
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { createGame, step, dump, load } from '../../src/engine/engine.js';
import war, { placeRally, orderFlag } from '../../src/engine/modes/war.js';
import { killActor, pvpDamage } from '../../src/engine/combat.js';
import { CLASS_LIST, classGuns, classSecs, classLoadout, migrateWar } from '../../src/war/classes.js';
import { isLead, leadOf, leadGen, leadKey, leaveSquad } from '../../src/war/squad.js';
import { callIn } from '../../src/war/callin.js';

const SAVES = path.resolve(import.meta.dirname, '../baselines/S4-0.1.134/saves.json');
const binoc = (a) => a.inv.gear.filter(g => g.id === 'binoc').length;
// 配置コードの中身（2 番目は書き出した版の番号なので比べない）
const hudOf = (code) => { const d = JSON.parse(atob(code.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))); d[1] = 0; return d; };
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);

// ブラウザーの保存の代わり
function storage(keys = {}) {
  const m = new Map(Object.entries(keys));
  return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } };
}

export default async function () {
  const { check, attempt, done } = suite('2', '5兵科と分隊長の役職');
  const { samples, prefix } = JSON.parse(fs.readFileSync(SAVES, 'utf8'));
  const { loadProfile, loadSettings } = await import('../../src/app/settings.js'), { importCode } = await import('../../src/app/save.js'), { exportHud } = await import('../../src/ui/hudcode.js');

  await attempt('古い保存の移行', async () => {
    // 期待する突撃の欄（空欄だけ、突撃で使える物だけ写す）
    const want = {
      fresh: null,
      'leader-scarh': { cls: 'assault', guns: undefined, secs: undefined, gad: 'clay' },
      'leader-hk416': { cls: 'assault', guns: 'akm', secs: 'g17', gad: 'apmine' },
      'leader-sks': { cls: 'assault', guns: undefined, secs: undefined, gad: undefined },
      'leader-mini14': { cls: 'assault', guns: undefined, secs: undefined, gad: undefined },
      recon: { cls: 'recon', guns: undefined, secs: undefined, gad: undefined },
      settings: null,
    };
    for (const s of samples) {
      const old = JSON.parse(s.keys[prefix + 'profile'] || '{}').war || null, bad = [];
      const run = (st) => { globalThis.localStorage = st; return loadProfile(); };
      const A = storage(s.keys), p = run(A), W = p.war || null, w = want[s.id];
      if (w) {
        if (W.cls !== w.cls) bad.push('兵科 ' + W.cls);
        for (const k of ['guns', 'secs', 'gad']) if (((W[k] || {}).assault) !== w[k]) bad.push(`${k} ${(W[k] || {}).assault}`);
        // 突撃の欄のほかは、前の保存と 1 つも変わらない（分隊長の分も残る）
        for (const k of ['guns', 'secs', 'gad']) for (const [c, v] of Object.entries((old || {})[k] || {})) if (W[k][c] !== v) bad.push(`${k}.${c} ${v}→${W[k][c]}`);
        for (const k of ['att', 'mel']) if (JSON.stringify(W[k]) !== JSON.stringify(old[k])) bad.push(k + ' が変わった');
      } else if (W && (W.cls || Object.keys(W.guns || {}).length)) bad.push('選んでいない人に装備ができた');
      // もう一度読んでも同じ・名前や設定はそのまま
      const s1 = JSON.stringify([...A.m]), p2 = run(A);
      if (JSON.stringify([...A.m]) !== s1 || JSON.stringify(p2) !== JSON.stringify(p)) bad.push('2 回目に変わった');
      for (const [k, v] of Object.entries(s.keys)) if (k !== prefix + 'profile' && A.m.get(k) !== v) bad.push(k + ' が変わった');
      // 形式1の84行と並び・同期・値がすべて同じで、車外図の独立した既定値だけを追加。
      const before = hudOf(s.layout), after = hudOf(exportHud(loadSettings()));
      const board = ['inf','i_board','self','l','b',null,null,null,null];
      if (before[0] !== 1 || before[3].length !== 84 || after[0] !== 2 || after[3].length !== 85 ||
          after[2] !== before[2] ||
          JSON.stringify(after[3].filter(r=>r[1]!=='i_board')) !== JSON.stringify(before[3]) ||
          JSON.stringify(after[3].filter(r=>r[1]==='i_board')) !== JSON.stringify([board]))
        bad.push('形式2への移行で旧配置または車外座席図の既定値が異なる');
      // 引き継ぎコード（前の版で書き出した物）でも同じ結果
      const B = storage(); globalThis.localStorage = B;
      if (!importCode(s.transfer)) bad.push('引き継ぎコードを読めない');
      const q = loadProfile(); if (JSON.stringify(q) !== JSON.stringify(p)) bad.push('引き継ぎコードで違う結果');
      // その保存で出撃できる
      const cls = (W && W.cls) || 'assault', G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false, roster: [{ pid: 0, name: 'P', team: 0, cls, gun: W && W.guns && W.guns[cls], sec: W && W.secs && W.secs[cls] }] }); step(G, {});
      const a = G.S.actors[0]; if (a.warCls !== cls || !classGuns(cls).includes(a.inv.w[0].id)) bad.push('出撃 ' + a.warCls + ' ' + a.inv.w[0].id);
      delete globalThis.localStorage;
      check(`古い保存「${s.id}」: ${s.note}`, !bad.length, bad.length ? bad.join('・') : W && W.cls ? `${old.cls}→${W.cls}・突撃 ${(W.guns || {}).assault || '既定'}/${(W.secs || {}).assault || '既定'}/${(W.gad || {}).assault || '既定'}` : '装備の保存なし');
    }
  });

  await attempt('移行のつづき', async () => {
    // 突撃の欄がまったく空の人: M4A1・HK416・AKM・G36C・M17 と副の道具は写る
    const rows = [];
    for (const g of ['m4a1', 'hk416', 'akm', 'g36c', 'scarh', 'mini14', 'sks']) { const W = { cls: 'leader', guns: { leader: g }, secs: { leader: 'm17' }, gad: { leader: 'none' }, att: {} }; migrateWar(W); rows.push([g, W.guns.assault, W.secs.assault, W.gad.assault, W.guns.leader]); }
    check('突撃で使える銃だけ写す（SCAR-H・Mini14・SKS は写さない）', rows.every(([g, a, s, d, l]) => a === (classGuns('assault').includes(g) ? g : undefined) && s === 'm17' && d === 'none' && l === g), rows.map(r => r[0] + '→' + (r[1] || 'なし')).join(' '));
    // 移した後に前の版で遊んで、また分隊長を選んで戻って来た: 兵科だけ突撃に直し、突撃の欄は触らない
    const W = { cls: 'leader', guns: { leader: 'hk416' }, secs: {}, gad: {}, att: {} }; migrateWar(W); W.guns.assault = 'akm'; W.cls = 'leader'; W.guns.leader = 'g36c'; const ch = migrateWar(W);
    check('一度だけ写す（前の版に戻って分隊長を選び直しても、突撃の銃は変わらない）', ch && W.cls === 'assault' && W.guns.assault === 'akm' && W.guns.leader === 'g36c', W.guns);
    check('壊れた保存でも止まらない', [null, undefined, 5, 'x', [], { cls: 'constructor' }, { cls: 'recon', guns: null, secs: 3, gad: [] }].every(w => { migrateWar(w); return true; }) && (() => { const w = { cls: 'constructor' }; migrateWar(w); return w.cls === 'assault'; })());
    check('SCAR-H は偵察の銃（付属品は銃ごとなので、そのまま使える）', classGuns('recon').includes('scarh') && CLASS_LIST.filter(c => classGuns(c).includes('scarh')).join() === 'recon' && classLoadout('recon', 'scarh', null, { scarh: { sight: 'lpvo', grip: 'angled' } }).primary.grip === 'angled');
    check('前の分隊長の銃は、どれも残る兵科で選べる', ['m4a1', 'hk416', 'akm', 'scarh', 'g36c', 'mini14', 'sks'].every(g => CLASS_LIST.some(c => classGuns(c).includes(g))) && ['m17', 'g19', 'm92'].every(g => CLASS_LIST.some(c => classSecs(c).includes(g))));
  });

  // 分隊の人だけを残した試合（ボットは動かさない）
  const quiet = (cls = 'assault', seed = 7) => {
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed, roster: [{ pid: 0, name: 'P', team: 0, cls }] }), S = G.S;
    step(G, {}); for (const a of S.actors) a.ai = null;
    return { G, S, p: S.actors[0], sq: S.actors.filter(a => a.team === 0 && a.squad === 0) };
  };

  await attempt('役職は動かない', async () => {
    const { G, S, p, sq } = quiet(), key = leadKey(p), was = JSON.stringify(S.m.lead), at = [];
    const ok = (n) => at.push([n, S.m.lead[key].id === p.id && S.m.lead[key].gen === 1 && sq.filter(a => isLead(S, a)).length === 1]);
    ok('始め');
    pvpDamage(S, p, 500, null, 'chest', 0, 1, [], 'bullet'); ok('ダウン ' + p.down);
    { const ev = []; killActor(S, p, null, ev, 'bullet'); war.onEvents(S, G.w, ev); } step(G, {}); ok('死亡 ' + !p.alive);
    for (let i = 0; i < 300; i++) step(G, {}); ok('出撃待ち');
    step(G, { [p.id]: { act: [{ a: 'warDeploy', at: 'hq', cls: 'support', gun: 'rpk' }] } }); for (let i = 0; i < 700 && !p.alive; i++) step(G, {});
    ok('兵科を変えて再出撃 ' + p.warCls + ' ' + p.alive);
    check('倒れた・死んだ・出撃待ち・兵科を変えた時は移らない', at.every(q => q[1]) && p.alive && p.warCls === 'support' && JSON.stringify(S.m.lead) === was, at.map(q => q[0] + (q[1] ? '' : ' ×')).join('・'));
    check('兵科を変えて出直した分隊長も双眼鏡は1個', binoc(p) === 1, binoc(p));
  });

  await attempt('引き継ぎ', async () => {
    const { G, S, p, sq } = quiet('recon'), key = leadKey(p), log = [];
    const [a0, a1, a2] = sq;
    check('始めは分隊の1人目', isLead(S, a0) && sq.length === 8);
    // 次の人が倒れていても飛ばさない
    a1.warCls = 'assault'; a1.warLo = classLoadout('assault'); a1.inv.gear = a1.inv.gear.filter(g => g.id !== 'binoc'); a1.down = true; a1.hp = 0;
    const ev = [], n1 = leaveSquad(S, a0, ev);
    check('抜けると次の番号の人へ（倒れていても飛ばさない）・世代が進む', n1 === a1 && leadGen(S, a1) === 2 && ev.some(e => e.e === 'lead' && e.id === a1.id && e.gen === 2) && sq.filter(a => isLead(S, a)).length === 1);
    check('抜けた偵察は自分の双眼鏡を持ったまま・新しい分隊長に1個付く', binoc(a0) === 1 && binoc(a1) === 1, [binoc(a0), binoc(a1)]);
    a1.down = false; a1.hp = 100;
    // 前の分隊長の要請は、遅れて届いても断る
    (S.m.sqp = S.m.sqp || {})[key] = 5000;
    const no = (r, L) => !r && L.some(e => e.k === 'no' && e.why === 'who');
    { const L = []; const r = placeRally(S, G.w, a0, L, 1); log.push(no(r, L)); }
    { const L = []; callIn(S, G.w, a0, 'sandbag', null, L, null, 1); log.push(L.some(e => e.k === 'no' && e.why === 'who')); }
    { const L = []; log.push(orderFlag(S, a0, L, 1) === null && !L.length); }
    check('前の分隊長のビーコン・要請・目標の指定は断る', log.every(Boolean) && S.m.sqp[key] === 5000 && !(S.rallies || []).length, log);
    // 新しい分隊長: 今の世代なら通り、違う世代は断る
    { const L = []; const r = placeRally(S, G.w, a1, L, 1); check('世代が違う要求は、今の分隊長でも断る', no(r, L) && S.m.sqp[key] === 5000); }
    { const L = []; const r = placeRally(S, G.w, a1, L, 2); check('新しい分隊長はビーコンを置ける', !!r && S.m.sqp[key] === 4800, L.map(e => e.e + ':' + e.k + (e.why ? ':' + e.why : '')).join(' ')); }
    // 双眼鏡を持っていた役職の人が抜けた: 銃に戻る（入力を受けるよう、人にする）
    a1.pid = 101;
    for (let i = 0; i < 60; i++) step(G, {});
    step(G, { [a1.id]: idle(a1, { act: [{ a: 'gear', id: 'binoc' }] }) }); for (let i = 0; i < 90 && !(a1.ws.slot === 2 && a1.ws.gear === 'binoc' && a1.ws.st === 'gear'); i++) step(G, { [a1.id]: idle(a1) });
    const held = a1.ws.slot === 2 && a1.ws.gear === 'binoc';
    leaveSquad(S, a1, []); for (let i = 0; i < 90; i++) step(G, { [a1.id]: idle(a1) });
    check('双眼鏡を使っている時に役職がなくなると、双眼鏡が消えて銃に戻る', held && binoc(a1) === 0 && a1.ws.slot === 0 && a1.ws.st === 'ready' && isLead(S, a2), `持っていた ${held}・枠 ${a1.ws.slot} ${a1.ws.st}`);
    // 全員が抜けると空席・戻る番号は先頭から
    for (const a of sq.slice(2)) leaveSquad(S, a, []);
    check('全員が抜けると空席（だれの要請も通らない）', S.m.lead[key].id === -1 && !sq.some(a => isLead(S, a)) && leadOf(S, 0, 0) === null, S.m.lead[key]);
    check('ほかの分隊の役職は変わらない', S.m.lead['0:1'].gen === 1 && S.m.lead['1:0'].gen === 1);
  });
  await attempt('最後の番号の次', async () => {
    const { S, sq } = quiet(); S.m.lead['0:0'].id = sq[7].id; const n = leaveSquad(S, sq[7], []);
    check('最後の番号の人が抜けたら、先頭へ戻る', n === sq[0], n && n.sqIdx);
    const x = leaveSquad(S, sq[3], []); check('分隊長でない人が抜けても、役職は変わらない', x === null && isLead(S, sq[0]) && S.m.lead['0:0'].gen === 2);
  });
  await attempt('前の目標', async () => {
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed: 7, roster: [{ pid: 0, name: 'P', team: 0, cls: 'assault' }] }), S = G.S, p = S.actors[0]; step(G, {});
    const f = S.m.flags.at(-1); p.yaw = Math.atan2(f.x - p.x, f.z - p.z); const o = orderFlag(S, p, [], leadGen(S, p));
    const had = !!(S.m.sqOrder || {})['0:0']; leaveSquad(S, p, []);
    check('人の分隊長が抜けてボットが継ぐと、前の人が決めた目標は解ける', !!o && had && !S.m.sqOrder['0:0'] && leadOf(S, 0, 0).ai);
  });

  await attempt('保存と復元', async () => {
    const { S, p, sq, G } = quiet('medic'); leaveSquad(S, p, []);
    const H = load(JSON.parse(JSON.stringify(dump(G)))), b = H.S.byId[sq[1].id];
    check('途中で保存しても、役職と世代が残る', H.S.m.lead['0:0'].id === b.id && leadGen(H.S, b) === 2 && isLead(H.S, b) && !isLead(H.S, H.S.byId[p.id]) && binoc(b) === 1);
  });

  await attempt('ボット', async () => {
    const n = {}, tot = {}, call = {}, rally = {}; let lead = 0, bad = 0, all = 0;
    for (const [size, seeds] of [['medium', [7, 3, 11, 19, 29]], ['large', [7, 3, 11, 19, 29]]]) for (const seed of seeds) {
      const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed, roster: [] }), S = G.S; step(G, {});
      for (const a of S.actors) { all++; tot[a.warCls] = (tot[a.warCls] || 0) + 1; if (isLead(S, a)) { lead++; n[a.warCls] = (n[a.warCls] || 0) + 1; } if (binoc(a) !== (a.warCls === 'recon' || isLead(S, a) ? 1 : 0)) bad++; }
    }
    check('64人・128人とも、ボットの分隊長は5兵科の抽選で決まる', lead === 5 * 8 + 5 * 16 && CLASS_LIST.every(c => n[c] > 0) && !n.leader, `分隊長 ${JSON.stringify(n)}・全員 ${JSON.stringify(Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, +(v / all * 100).toFixed(1)])))}%`);
    check('双眼鏡は偵察か分隊長だけ、ちょうど1個', bad === 0, `${all}人・違反 ${bad}`);
    // ボットの分隊長は、どの兵科でもビーコンと要請を使う
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 7, roster: [] }), S = G.S; let wrong = 0;
    for (let i = 0; i < 60 * 240; i++) { for (const k of Object.keys(S.m.lead)) if (S.t % 600 === 0) (S.m.sqp = S.m.sqp || {})[k] = Math.max((S.m.sqp || {})[k] || 0, 1500);
      for (const e of step(G, {})) { const c = e.e === 'rally' && e.k === 'place' ? rally : e.e === 'callin' && (e.k === 'build' || e.k === 'call') ? call : null; if (!c) continue; const a = S.byId[e.by]; if (!isLead(S, a)) wrong++; c[a.warCls] = (c[a.warCls] || 0) + 1; } }
    const L = new Set(Object.values(S.m.lead).map(q => S.byId[q.id].warCls)), used = new Set([...Object.keys(call), ...Object.keys(rally)]);
    check('ボットの分隊長は、どの兵科でもビーコンと要請を使う（分隊長でない人は使わない）', wrong === 0 && [...L].every(c => used.has(c)) && L.size >= 3, `分隊長の兵科 ${[...L].join(',')}・ビーコン ${JSON.stringify(rally)}・要請 ${JSON.stringify(call)}`);
  });
  return done();
}
