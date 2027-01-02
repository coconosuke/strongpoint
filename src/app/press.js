// 押した 1 回を、かならず「した・少しの間だけ覚えた・今はできない合図」のどれかにする（0.1.158。ボタンの無反応）
//  前は、手がふさがっている間（持ち替え・リロード・包帯・近接・次の弾を送る間など）に押した操作を、動きの計算（engine）が受け取らず、
//  何も起きず、合図もなかった。ここで、1 ステップごとに受け取られたかを出来事（ev）で確かめる。
//   ・覚えるのは 1 回分の離散的な操作だけ（引き金の 1 引きも同じ 1 枠）。新しく押したら、前に覚えた物は捨てる（合図を出す）
//   ・始めに試した時から KEEP 秒（試合の時間と実際の時間の、早い方）を過ぎたら捨てて、合図（ボタンを一瞬暗く）を出す
//   ・倒れた・死んだ・乗り降り・席の移動・泳ぎ始め・建てる物を選び始めた・メニューを開いた・試合が終わった・持つ物が替わった・
//     相手（起こす人・使う箱など）がいなくなった時は捨てる。古い操作が、別の場面で遅れて出ない
//   ・持ち替えの途中に押した操作は、持ち替えた先の物への操作として覚える。その後で、また別の物へ替えたら捨てる
//  手元の入力だけの仕組みで、動きの計算の決まりは変えない。ボットの判断・撃つ速さには関わらない。通信の参加側では使わない（今までどおり 1 回送るだけ）
import { curWeapon, curW, magCap } from '../engine/actor.js';

export const KEEP = 0.3; // 覚えている長さ（秒）

// 受け取られた印になる、自分の出来事。ここにない操作は、送ったら「した」とみなす
const DID = {
  reload: ['reload'], switch: ['holster'], gear: ['gearsel', 'act', 'gearhint'], long: ['longsel'], melee: ['melee', 'holster', 'tk'],
  vault: ['vault', 'jump'], jump: ['vault', 'jump'], mode: ['fmode', 'm320sel'], zoom: ['zoom'], light: ['lightsw'],
  usebox: ['act'], op: ['act', 'drag'], cancel: ['actcancel'], pickmag: ['magPick'], pickdep: ['depPick'],
  spot: ['spot', 'order'], vehIn: ['vehIn'], vehOut: ['vehOut'], vehAmmo: ['vehAmmo'],
};
// できない理由がある（待っても変わらない）と知らせる、自分の出来事
const NO = new Set(['deny', 'magFull']);
// 手が空くまで待てば通る操作（覚える）
const WAITS = new Set(['reload', 'switch', 'gear', 'long', 'melee', 'mode', 'usebox', 'op', 'pickmag', 'pickdep']);
// 動きの計算の側が自分で少し待つ操作（跳ぶ: 宙で押すと 0.16 秒まで覚えて、着いたら跳ぶ）。1 回だけ送り、出るまで見ている
const LATE = new Set(['vault', 'jump']);
// 持つ物を替える操作（ほかの操作は、持つ物が替わったら捨てる）
const HANDS = new Set(['switch', 'gear', 'long']);
// 引き金を引いて何かが起きた印（銃・投げ物・RPG・C4・双眼鏡・ハンマー・地雷・箱・医療キット・修理ツール・近接武器・車の銃）
const PULLED = new Set(['shot', 'dry', 'pin', 'throw', 'launch', 'c4', 'binocSpot', 'swing', 'melee', 'tk', 'mine', 'ammoBox', 'medkit', 'repair', 'act', 'spray']);

// 場面の目印（変わったら、覚えている操作を捨てる）: 生きている・倒れた・泳いでいる・建てる物の置き場所を決めている・テイクダウン・試合が終わった・乗り物と席
export const sceneOf = (p, S, place) => (p.alive ? 1 : 0) + (p.down ? 2 : 0) + (p.swim ? 4 : 0) + (place ? 8 : 0) + (p.tk ? 16 : 0) + (S.m && S.m.over ? 32 : 0) + (p.veh ? 64 * (1 + p.veh.id * 16 + p.veh.seat) : 0);
// 手にしている物（しまっている途中なら、次に持つ物）
export const handOf = (p) => { const ws = p.ws, s = ws.st === 'holster' ? ws.next : ws.slot; return s === 2 ? '2:' + ws.gear : String(s); };
const gunOf = (p) => { const ws = p.ws, s = ws.st === 'holster' ? ws.next : ws.slot; return s >= 0 && s < 2 ? p.inv.w[s] : null; };

// 押した時に、もうしている・待ってもすることがない操作か。'doing' リロード中のリロード・包帯を巻いている間の包帯・その物へ持ち替えている途中の持ち替え
//  （進みが見えているので、合図は出さない）。'idle' 弾倉が満タン・予備がない・もう持っている・切り替える射撃モードがない（合図を出す）
export function already(p, act) {
  const ws = p.ws;
  if (act.a === 'gear') return act.id === 'bandage' && p.act && p.act.k === 'bandage' ? 'doing' : null;
  if (act.a === 'switch') {
    if (ws.st === 'holster' && ws.next === act.slot) return 'doing';
    return (act.slot === ws.slot && ws.st !== 'holster') || (act.slot >= 0 && act.slot < 2 && !p.inv.w[act.slot]) ? 'idle' : null;
  }
  if (act.a !== 'reload' && act.a !== 'mode') return null;
  // RPG（0.1.161）: 込めている途中（2 回押しても同じ）・込めてある・予備がない時は、することがない
  if (act.a === 'reload' && p.inv.long === 'rpg' && (ws.st === 'holster' ? ws.next : ws.slot) === 3) return ws.st === 'reload' ? 'doing' : p.inv.rpg && !p.inv.rpg.in && p.inv.rpg.n > 0 ? null : 'idle';
  if (act.a === 'reload' && (ws.st === 'reload' || ws.st === 'shell')) return act.fast ? null : 'doing';
  const wi = gunOf(p); if (!wi) return act.a === 'reload' || ws.slot !== 3 ? 'idle' : null;
  const W = curWeapon(p) === wi ? curW(p) : null; if (!W) return null; // しまっている途中: 出してから分かる
  if (act.a === 'mode') return W.modes.length > 1 ? null : 'idle';
  if (W.tube || W.revolver || W.breakAction) return wi.mag >= magCap(wi) || wi.res <= 0 ? 'idle' : null;
  return !wi.mags || !wi.mags.length || (wi.mag >= magCap(wi) && (!!wi.ch || !W.chamber)) ? 'idle' : null;
}

export class PressMemo {
  // cue(b, q): 「今はできない」の合図を出す所。clock: 実際の時刻（ミリ秒。試験で差し替える）
  constructor(o = {}) {
    this.clock = o.clock || (() => performance.now()); this.cue = o.cue || (() => {});
    this.fresh = []; this.sent = []; this.late = []; this.keep = null; this.pull = null; this.more = null;
    this.n = { in: 0, did: 0, no: 0, off: 0, kept: 0 }; // 見た回数・した・できない合図を出した・場面が変わって捨てた・覚えた
    this.log = null; // 試験用（配列を入れると、結果を順に残す）
  }
  get busy() { return !!(this.keep || this.pull || this.fresh.length || this.sent.length || this.late.length); }
  // 覚えている操作の種類（なければ null）
  get waiting() { return this.keep ? this.keep.act.a : null; }
  // 操作を 1 回押した（act は、呼んだ側が今までどおり送る列へ積む）。o.ok: まだ意味があるか（相手がいるか）を返す関数
  add(b, act, p, o = {}) {
    this.n.in++;
    this.fresh.push({ b, act, el: o.el || null, ok: o.ok || null, hand: HANDS.has(act.a) ? null : handOf(p) });
  }
  // 引き金を新しく引いた。同じこまに 2 回引いた時は、1 回目が済んでから 2 回目を引く
  shoot(b, p, el) {
    this.n.in++;
    const q = { b, el: el || null, act: { a: 'fire' }, n: 0, hand: handOf(p) };
    if (this.pull && this.pull.n === 0) { if (this.more) this._end(this.more, 'no'); this.more = q; return; }
    if (this.pull) this._end(this.pull, 'no');
    if (this.more) { this._end(this.more, 'no'); this.more = null; }
    this.pull = q;
  }
  // 1 ステップの前: 覚えている操作を足し、引き金を直す。scene: 場面の目印（変わったら捨てる）
  before(cmd, p, S, scene) {
    for (const q of this.sent.splice(0)) this._end(q, 'off'); // 送ったのにステップが進まなかった（通信で相手を待っている間など）
    const A = cmd.act || [];
    for (const q of this.fresh.splice(0)) if (A.includes(q.act)) this.sent.push(this._start(q, S, scene)); else this._end(q, 'off');
    const k = this.keep;
    if (k) { const g = this._gone(k, p, scene); if (g) { this.keep = null; this._end(k, g); } else { cmd.act = A.concat([k.act]); k.again = true; } }
    const g = this.pull;
    if (!g) return;
    if (g.n === 0) { // 1 回目は、指のまま送る
      this._start(g, S, scene); g.sh = shots(p);
      if (!cmd.fire) { this.pull = null; this._end(g, 'no'); this._next(p, S, scene); return; } // 引けない場面（三人称で見ている席など）
    } else {
      const x = this._gone(g, p, scene);
      if (x) { this.pull = null; this._end(g, x); this._next(p, S, scene); return; }
      // 手が空いた時に「引き直した」形になるよう、離す・引くを 1 ステップずつ送る。連射の銃を引き続けているなら、そのまま（空いたら撃ち始める）
      if (!(cmd.fire && auto(p))) cmd.fire = g.n % 2 === 0;
    }
    g.n++;
  }
  // 1 ステップの後: 受け取られたかを確かめる
  after(p, S, ev, scene) {
    if (!this.busy) return;
    const mine = ev.filter(e => e.id === p.id || e.by === p.id), no = mine.some(e => NO.has(e.e));
    const did = (q) => { const L = DID[q.act.a]; return !L || mine.some(e => L.includes(e.e)); };
    for (const q of this.sent.splice(0)) {
      if (did(q)) this._end(q, 'did');
      else if (no || q.act.fast || !(WAITS.has(q.act.a) || LATE.has(q.act.a))) this._end(q, 'no');
      else if (LATE.has(q.act.a)) this.late.push(q);
      else { this._drop(); this.keep = q; this.n.kept++; }
    }
    const k = this.keep;
    if (k) {
      const g = this._gone(k, p, scene);
      if (k.again && did(k)) { this.keep = null; this._end(k, 'did'); }
      else if (g) { this.keep = null; this._end(k, g); }
      else if ((k.again && no) || this._old(k, S)) { this.keep = null; this._end(k, 'no'); }
    }
    for (let i = this.late.length - 1; i >= 0; i--) {
      const q = this.late[i], r = did(q) ? 'did' : this._gone(q, p, scene) || (no || this._old(q, S) ? 'no' : null);
      if (r) { this.late.splice(i, 1); this._end(q, r); }
    }
    const g = this.pull;
    if (g && g.n > 0) {
      const x = this._gone(g, p, scene);
      let r = null;
      if (shots(p) > g.sh || mine.some(e => PULLED.has(e.e)) || p.ws.healT > 0 || p.ws.repT > 0) r = 'did';
      else if (x) r = x;
      else if (no || (this._old(g, S) && !p.ws.pend)) r = 'no'; // pend: 走るのをやめて銃を上げている間の引き金は、動きの計算が覚えている
      if (r) { this.pull = null; this._end(g, r); this._next(p, S, scene); }
      else if (g.n === 1) { if (this.keep) { this._end(this.keep, 'no'); this.keep = null; } this.n.kept++; }
    }
  }
  // 場面が変わった（メニューを開いたなど）: 全部捨てる
  clear() {
    for (const q of this.fresh.splice(0).concat(this.sent.splice(0), this.late.splice(0))) this._end(q, 'off');
    for (const k of ['keep', 'pull', 'more']) if (this[k]) { this._end(this[k], 'off'); this[k] = null; }
  }

  // 同じこまの 2 回目の引き金: 1 回離してから引く（n = 1 から始めると、離す・引く の順になる）
  _next(p, S, scene) { const q = this.more; if (!q) return; this.more = null; this.pull = this._start(q, S, scene); q.sh = shots(p); q.n = 1; this.n.kept++; }
  _start(q, S, scene) { q.scene = scene; q.s0 = S.t; q.s1 = S.t + Math.round(KEEP / S.dt); q.until = this.clock() + KEEP * 1000; return q; }
  _old(q, S) { return S.t >= q.s1 || this.clock() >= q.until; }
  // 捨てる理由。'off' 場面が変わった（合図なし）・'no' 持つ物が替わった・相手がいなくなった（合図を出す）
  _gone(q, p, scene) { return q.scene !== scene ? 'off' : (q.hand != null && q.hand !== handOf(p)) || (q.ok != null && !q.ok()) ? 'no' : null; }
  // 新しい操作を覚える前に、今覚えている物を捨てる（覚えるのは 1 つだけ）
  _drop() {
    if (this.keep) { this._end(this.keep, 'no'); this.keep = null; }
    if (this.pull && this.pull.n > 0) { this._end(this.pull, 'no'); this.pull = null; }
    if (this.more) { this._end(this.more, 'no'); this.more = null; }
  }
  _end(q, r) {
    this.n[r]++;
    if (this.log) this.log.push({ b: q.b, a: q.act.a, r, kept: q.again === true || q.n > 1 });
    if (r === 'no') this.cue(q.b, q);
  }
}
const shots = (p) => (p.stats && p.stats.sh) || 0;
// 引き続ければ撃ち続ける銃を、手に持っている（乗り物の砲・機関銃の席は、離す・引くを送り直してよい: 撃てた所で終わる）
function auto(p) { if (p.mountW) return false; const wi = curWeapon(p), W = curW(p); return !!(wi && W && (W.modes[wi.mode] || 'semi') === 'auto'); }
