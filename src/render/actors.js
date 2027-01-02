// 人・持っている銃・落ちている物を描く（renderer のフックに入れる）
import { MELEE_SLOT } from '../engine/data/melee.js';
import { personMeshData, lookFor, boneMatrices, SV } from './people.js';
import { sunVisAt } from '../war/render.js';
import { gunModel, longModel, shieldModel, bipodMatrix } from './guns.js';
import { makeWorldMesh, drawMesh, delMesh } from './renderer.js';
import { heightAt } from '../war/world.js';
import { computePose, NBONE } from '../engine/pose.js';
import { poseInput } from '../engine/combat.js';
import { curWeapon } from '../engine/actor.js';
import { CS, LH } from '../engine/world.js';
import { aabbVisible } from './math.js';
import { MeshBuilder, hex, mulc } from './build.js';
import { LAYER } from './textures.js';
import { OWN_DEPTH } from './vehicles.js';
import { WRIST } from '../war/drvseat.js';

const REACH = 0.53; // 肩から手首まで、ひじを少し曲げて届く長さ（1.8m の人）
function vaoSkin(gl, v, i) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  const st = SV * 4, at = (l, n, o) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st, o * 4); };
  at(0, 3, 0); at(1, 3, 3); at(2, 2, 6); at(3, 1, 8); at(4, 1, 9); at(5, 1, 10); at(6, 1, 11);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, n: i.length, type: i instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}

// 死亡姿勢だけ。伏せた背骨にもう一度90度の転倒を掛けると、体が縦になる。
// 既に伏せていたら同じ向きに寝かせ、足元の支点を元の腰の後方へ移す。
export function fallenPose(w, p) {
  if (p.tk) return;
  const ground = heightAt(w, p.x, p.z);
  if (p.stance > 1.5) {
    p.stateT = Math.max(p.stateT, 0.7);
    p.fallYaw = 0;
    p.x -= Math.sin(p.yaw) * 1.35;
    p.z -= Math.cos(p.yaw) * 1.35;
  }
  const t = Math.min(1, p.stateT / 0.7);
  p.stance *= 1 - t;
  p.lean *= 1 - t;
  p.pitch *= 1 - t;
  p.moveX *= 1 - t;
  p.moveZ *= 1 - t;
  p.gp = p.gr = 0;
  p.corpseTilt = true;
  const { x, z, yaw } = p;
  const h = heightAt(w, x, z);
  if (Math.abs(ground - p.y) > 0.03) return; // 建物内の床は水平
  p.y = h;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const gx = heightAt(w, x + .5, z) - heightAt(w, x - .5, z);
  const gz = heightAt(w, x, z + .5) - heightAt(w, x, z - .5);
  p.gr = t * Math.atan(gx * c - gz * s);
  p.gp = t * Math.atan((gx * s + gz * c) * Math.cos(p.gr));
}

export class ActorView {
  constructor(r) {
    this.r = r; this.gl = r.gl;
    // 人と銃の形は描き手（renderer）ごとに共有する（試合ごとに作り直して GPU に残し続けない）
    this.people = r._people || (r._people = new Map()); this.guns = r._guns || (r._guns = new Map()); this.looks = new Map();
    this.bones = new Float32Array(NBONE * 12); this.mats = new Float32Array(NBONE * 16);
    this.minePose = new WeakMap(); this.pi = {}; this.M = new Float32Array(16);
    this.list = []; // このこまに描く人
    this.items = [];
    this.hidden = new Set(); // 一人称で自分は描かない
    this.leads = new Set(); // 今の分隊長の番号（war/squad.js。prepare で毎こま写す）
    // 一人称で見える自分の体（12-04 03:43「歩兵の時の自分の体がみえる仕様」）: { id, hide: 隠す骨の番号, cam: 目の位置, back, up, noGun, noRadio: 分隊長の無線機を外す }。
    //  頭（と首）は目の中に入るので消す。手と銃は一人称の腕（viewmodel）が描くので、歩兵の時は腕も消す。
    //  歩兵: 下を狙うと体は前へ曲がり目が 0.5m ほど前へ出るので、見える体は上下の向きを up までにして（背すじが立つ）、
    //  腰が目の back m 後ろに来るよう前後にずらす（下を見ると、ベルト・足・つま先が見える）。胸から上は消す（目が胸の中に入るので）
    this.self = null;
    this._off = [r.hook('body', (rr, f) => this.drawSelf(f)), r.hook('opaque', (rr, f) => this.drawOpaque(f)), r.hook('shadow', (rr, pl) => this.drawShadow(pl))];
  }
  // 試合を出るとき: この見た目の係が作った形（手に持つ物・投げ物・カメラ・ドローン・結束バンド・盾）を GPU から消す
  // （人と銃の形は描く係（renderer）の共有の表なので残す。前は試合ごとに作り直した形が残り、GPU のメモリが少しずつ増えていた）
  dispose() {
    for (const f of this._off || []) f(); this._off = []; this.list.length = 0; this.items.length = 0;
    const gl = this.gl, del = (m) => { try { delMesh(gl, m); } catch (e) { /* 消えている */ } };
    for (const o of [this._hm, this._nm, this._cm]) if (o) for (const k of Object.keys(o)) del(o[k]);
    del(this._dm); del(this._zip); if (this._shield) del(this._shield.body);
    this._hm = this._nm = this._cm = null; this._dm = this._zip = this._shield = null;
    if (this._mats) this._mats.clear(); if (this._rk) this._rk.clear(); this.looks.clear();
  }
  // 設置成功の通知からだけ動かす。武器の持ち替え・残数・作動時刻とは独立。
  minePhase(S,a) {
    const q=this.minePose.get(a);
    if (!q || !a.alive || a.down || a.veh || a.ws?.slot!==2 || a.ws.gear!==q.kind) return null;
    const u=(S.t-q.t)*S.dt/.34;
    return u>=0 && u<1 ? u : null;
  }
  look(a) {
    let L = this.looks.get(a.id);
    // asLead: 出撃の画面の見本の人（分隊に入っていない）。バギーを自分の目で運転する時の自分の体は、無線機を外す（前かがみで見下ろすと、アンテナが目の前を横切る）
    const lead = a.asLead ?? (this.leads.has(a.id) && !(this.self && this.self.id === a.id && this.self.noRadio));
    if (L && L.v === a._lookV && L.cls === a.warCls && L.lead === lead) return L;
    const ar = a.armor || {};
    const kind = a.kind === 'bot' ? 'sus' : a.kind;
    const o = { seed: a.look && a.look.seed || a.id * 977, kind: a.kind === 'swat' || (a.kind === 'bot' && a.team === 0) ? 'swat' : kind, armor: ar.vest || 'none', helmet: ar.helmet || 'none', head: ar.head || 'none', prof: a.ai && a.ai.prof, pro: a.ai && a.ai.prof === 'pro' };
    if (a.pvpSide === 'sus') { o.kind = 'sus'; o.armor = a.pvpArmor === 'light' ? 'none' : 'vestSus'; o.pro = a.pvpArmor === 'heavy'; o.helmet = a.pvpArmor === 'heavy' ? 'helmet' : 'none'; }
    if (a.pvpSide === 'swat') { o.kind = 'swat'; o.armor = 'heavy'; o.helmet = a.pvpArmor === 'light' ? 'none' : 'helmet'; }
    // 大規模戦の兵士: 陣営で服の色が違う（味方側 オリーブ・相手側 砂色）。目出し帽なし
    if (a.kind === 'soldier') { const t = a.team === 1; Object.assign(o, { kind: 'swat', war: true, cls: a.warCls || null, lead, armor: 'heavy', helmet: a.warCls === 'recon' ? 'none' : 'helmet', uniform: t ? '#857350' : '#4f5739', gearCol: t ? '#6b5d42' : '#3f4631', helmetCol: t ? '#77684a' : '#4a5036' }); }
    // 自分で作った見た目（メニューの LOADOUT。profile.me → 名簿 → a.me）
    if (a.me) o.me = a.me;
    if (a.lookBare) o.helmet = 'none';
    const lk = lookFor(o);
    const { key, d } = personMeshData(lk);
    if (!this.people.has(key)) this.people.set(key, vaoSkin(this.gl, d.v, d.i));
    // 遠くの形（22m より先と影。people.js の lod）
    const far = personMeshData(lk, 1);
    if (!this.people.has(far.key)) this.people.set(far.key, vaoSkin(this.gl, far.d.v, far.d.i));
    L = { v: a._lookV, cls: a.warCls, lead, key, keyF: far.key, pal: lk.pal, s: (a.h || 1.8) / 1.8 };
    this.looks.set(a.id, L);
    return L;
  }
  // 特殊装備（手に持つ物）と盾の形
  longMesh(kind) {
    const g = longModel(kind);
    if (!g) return null;
    let m = this.guns.get(g.key);
    if (!m) { m = { body: makeWorldMesh(this.gl, g.body), mag: null, pump: g.pump ? makeWorldMesh(this.gl, g.pump) : null, g }; this.guns.set(g.key, m); }
    return m;
  }
  shieldMesh() {
    if (!this._shield) { const g = shieldModel(); this._shield = { body: makeWorldMesh(this.gl, g.body), g }; }
    return this._shield;
  }
  gunMesh(wid, att) {
    const g = gunModel(wid, att);
    if (!g) return null;
    let m = this.guns.get(g.key);
    if (!m) { m = { body: makeWorldMesh(this.gl, g.body), mag: g.mag ? makeWorldMesh(this.gl, g.mag) : null, pump: g.pump ? makeWorldMesh(this.gl, g.pump) : null, flip: g.flip ? makeWorldMesh(this.gl, g.flip) : null, legs: g.legs ? makeWorldMesh(this.gl, g.legs) : null, g }; this.guns.set(g.key, m); }
    return m;
  }
  // 写真の台（出撃の画面の LOADOUT）: 偽の人 fa を描く。o.gun: 銃だけを置く { wi, x, y, z, yaw }（付属品を選ぶ時の大写し）
  studio(f, fa, o = {}) {
    const keep = [this.list, this.items, this.nades, this.cams];
    this.list = []; this.items = []; this.nades = []; this.cams = null;
    try {
      if (o.gun) {
        const gm = this.gunMesh(o.gun.wi.id, o.gun.wi.att); if (!gm) return;
        const r = this.r, gl = this.gl, W = r.P.world, M = this.M, c = Math.cos(o.gun.yaw), s = Math.sin(o.gun.yaw);
        r._bindLight(W, f);
        gl.uniformMatrix4fv(W.u.uVP, false, r.vp);
        M.fill(0); M[0] = c; M[2] = -s; M[5] = 1; M[8] = s; M[10] = c; M[12] = o.gun.x; M[13] = o.gun.y; M[14] = o.gun.z; M[15] = 1;
        gl.uniformMatrix4fv(W.u.uModel, false, M);
        gl.uniform1f(W.u.uRoomOverride, 0);
        drawMesh(gl, gm.body); if (gm.mag) drawMesh(gl, gm.mag); if (gm.pump) drawMesh(gl, gm.pump); if (gm.flip) drawMesh(gl, gm.flip);
        r.stats.draws++;
        return;
      }
      const res = computePose(poseInput(fa, this.pi), this.bones);
      const L = this.look(fa);
      const mats = this._stM || (this._stM = new Float32Array(NBONE * 16));
      boneMatrices(this.bones, res.s, mats);
      const wi = curWeapon(fa);
      this.list.push({ a: fa, L, mats, room: 0, gun: res.gun && wi ? { wi, f: res.gun } : null, shield: null, x: fa.x, y: fa.y, z: fa.z, zip: null, held: null });
      this.drawOpaque(f);
    } finally { [this.list, this.items, this.nades, this.cams] = keep; }
  }
  // 銃の形の大きさ（前後の端・高さ。大写しの置き方）
  gunBox(wid, att) {
    const g = gunModel(wid, att); if (!g) return null;
    if (g._bb) return g._bb;
    let z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const B of [g.body, g.mag, g.pump]) { if (!B || !B.v) continue; for (let i = 0; i < B.n; i++) { const y = B.v[i * 15 + 1], z = B.v[i * 15 + 2]; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    return (g._bb = { z0, z1, y0, y1 });
  }
  // このこまの準備: S（エンジンの状態）、alpha（補間）
  // opts.cull = { x, z, yaw, d, cos }: 大規模戦で、遠すぎる人（d より先。倍率の分だけ遠くまで）と、画面の横より後ろの人（8m より先）は
  // 姿勢を作らず描かない（人が多いと、1こまごとの姿勢の計算と描く数が重い）
  prepare(S, w, opts = {}) {
    this.list.length = 0;
    this.leads.clear(); if (S.war && S.m.lead) for (const k in S.m.lead) this.leads.add(S.m.lead[k].id);
    const C = opts.cull, sy = C ? Math.sin(C.yaw) : 0, cy = C ? Math.cos(C.yaw) : 0;
    const M = this._mats || (this._mats = new Map());
    if (M.size > S.actors.length * 2 + 16) M.clear();
    for (const a of S.actors) {
      if (a.isDrone) { if (a.alive && !this.hidden.has(a.id)) this.list.push({ drone: true, a, x: a.x, y: a.y, z: a.z }); continue; }
      if (this.hidden.has(a.id)) continue;
      if (this.occl && this.occl.has(a.id)) continue; // 乗り物の外からの視点で、車の中から見えない敵（game.js の _vehOccl）
      if (!a.alive && !a.dead) continue;
      if (this.self && this.self.drv && this.self.id === a.id) { this._driver(a, this.self); if (a.vHide) continue; } // 自分の一人称の運転（影は、外から見える体で落とす）
      else if (a.veh && a.vHide) continue; // 戦車・装甲車の中の人は外から見えない
      if (C) { const dx = a.x - C.x, dz = a.z - C.z, d = Math.hypot(dx, dz); if (d > C.d || (d > 8 && dx * sy + dz * cy < d * C.cos)) continue; }
      const me = this.self && this.self.id === a.id ? this.self : null, drv = me && me.drv;
      const pin = poseInput(a, this.pi);
      const placing=this.minePhase(S,a);
      if (placing!=null) {
        pin.act='place'; pin.actT=placing; pin.actP=[0,.48,.55];
      }
      pin.corpseTilt = false;
      if (S.war && a.dead) fallenPose(w, pin);
      if (me && me.up != null) pin.pitch = Math.max(pin.pitch, me.up);
      const res = computePose(pin, this.bones);
      const L = this.look(a);
      // 骨の行列はこの人の物を使い回す（毎こま新しく作るとごみが増える）
      let mats = M.get(a.id); if (!mats) M.set(a.id, mats = new Float32Array(NBONE * 16));
      boneMatrices(this.bones, res.s, mats);
      let matsV = null;
      if (me && !drv) {
        // 見える形の行列: 隠す骨は大きさ 0（骨の根元の 1 点に縮む）。cam があれば、腰が目の back m 後ろに来るよう体の向きに沿ってずらす
        matsV = this._selfM || (this._selfM = new Float32Array(NBONE * 16)); matsV.set(mats);
        for (const b of me.hide) { const m = b * 16; for (let i = 0; i < 11; i++) if (i !== 3 && i !== 7) matsV[m + i] = 0; }
        if (me.cam) {
          const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw), d = (me.cam[0] - mats[12]) * fx + (me.cam[2] - mats[14]) * fz - (me.back || 0);
          for (let b = 0; b < NBONE; b++) { matsV[b * 16 + 12] += fx * d; matsV[b * 16 + 14] += fz * d; }
        }
      }
      const room = roomOf(w, a.x, a.y + 0.5, a.z);
      let gun = null;
      const wi = curWeapon(a);
      if (me && me.noGun) { /* 一人称の自分: 銃・手に持つ物は一人称の腕が描く */ }
      else if (res.gun && wi && a.ws.slot < 2 && !wi.hiddenGun) gun = { wi, f: res.gun };
      else if (res.gun && a.ws.slot === 3 && a.inv.long && a.inv.long !== 'none') gun = { long: a.inv.long, f: res.gun };
      // 結束バンド（拘束された人・締めている最中）: 両手首の位置
      let zip = null;
      if (a.cuffed || (a.cuffK || 0) > 0.8) { const b = this.bones, l = 7 * 12, q = 10 * 12; zip = [b[l], b[l + 1], b[l + 2], b[q], b[q + 1], b[q + 2]]; }
      // 手に持った物（投げ物・弾薬箱・医療キット・双眼鏡・大ハンマー・C4・地雷）: 右の手首に（ほかの人から見える）
      let held = null;
      if ((placing==null || placing<.60) && !(me && me.noGun) && a.ws && a.ws.slot === 2 && a.ws.gear && a.alive && !a.down) { const b = this.bones, q = 10 * 12; held = { id: a.ws.gear === 'c4' && a.ws.c4m === 'det' ? 'c4det' : a.ws.gear, x: b[q], y: b[q + 1], z: b[q + 2], yaw: a.yaw }; }
      // 近接武器（構えている・銃から 1 回振っている）は右手に
      else if (!(me && me.noGun) && a.inv && a.inv.mel && a.ws && (a.ws.slot === MELEE_SLOT || (a.melee && a.melee.k) || (a.tk && a.tk.r === 'a')) && a.alive && !a.down) { const b = this.bones, q = 10 * 12; held = { id: 'mel:' + a.inv.mel, x: b[q], y: b[q + 1], z: b[q + 2], yaw: a.yaw, m: res.mel || null }; }
      // 包帯を巻いている間: 右手に包帯の巻き（12-11 09:26）
      if (!(me && me.noGun) && !held && a.act && a.act.k === 'bandage' && a.alive && !a.down) { const b = this.bones, q = 10 * 12; held = { id: 'bandRoll', x: b[q], y: b[q + 1], z: b[q + 2], yaw: a.yaw }; }
      // 弾倉をまとめている間: 左手に弾倉
      if (!(me && me.noGun) && !held && pin.act === 'mag' && a.alive && !a.down) { const b = this.bones, q = 7 * 12; held = { id: 'magBox', x: b[q], y: b[q + 1], z: b[q + 2], yaw: a.yaw }; }
      // 濡れ（12-11 05:22）: 水から出て 8 秒は濡れたまま、そこから 60 秒で乾く（uWet: 濡れた高さの世界の y・強さ）
      let wet = null;
      if (a.wetT != null && a.wetH) { const k = Math.min(1, 1 - ((S.t - a.wetT) * S.dt - 8) / 60); if (k > 0) wet = [a.y + a.wetH, k]; }
      this.list.push({ a, L, mats, matsV, room, gun, shield: me && me.noGun ? null : res.shield || null, x: a.x, y: a.y, z: a.z, zip: me ? null : zip, held, wet, shadowOnly: !!drv });
    }
    this.items = S.items.filter(it => !it.gone);
    this.nades = S.nades || [];
    this.cams = S.cams && S.cams.length && w._cams ? { K: w._cams, st: S.cams } : null;
  }
  // 自分の一人称の運転の体（0.1.162）: 車の中の座標で形を作り、描く車の行列（補間・傾きを含む）に載せる。手が操縦装置から、体が席から、ずれない。
  //  頭と手は消す（手は、握った形を操縦装置に付けて車内といっしょに描く: render/vehicles.js の _controls）。
  //  潜望鏡の車は、目が原点の行列（外を見る入口の高さまで、車内ごと上へ動かして描く。war/drvseat.js）
  _driver(a, me) {
    const d = me.drv, C = d.C, pin = poseInput(a, this._dpi || (this._dpi = {})), fp = this._dfp || (this._dfp = {}), E = C.peri ? [0, 0, 0] : C.eye;
    pin.x = pin.y = pin.z = pin.yaw = pin.lean = pin.gp = pin.gr = pin.crawlK = 0; pin.pitch = -0.04; pin.h = 1.8; pin.act = null; pin.state = 'normal'; pin.hold = 'none'; pin.seat = C.ctl.k === 'bar' ? 4 : 1; pin.steer = d.steer; pin.thr = d.thr; pin.corpseTilt = false; pin.fp = fp; pin.vaultU = -1; pin.gest = null;
    fp.bend = C.body.bend; fp.py = C.body.py; fp.leg = C.body.leg || 0; fp.wl = fp.wr = null;
    const B = this._dB || (this._dB = new Float32Array(NBONE * 12)), e = computePose(pin, B).eye, O = [E[0] - e[0], E[1] - e[1], E[2] - e[2] - (C.body.back || 0)]; // back: 見下ろした時、胸が目に近すぎて切れないように、体だけ後ろへ
    // 手の向き: 握る軸のまわりに、ひじの側へ回す（1 回ためしてから）。軸に沿った残りの角度は、手首が曲がる
    const H = d.hands = [d.K.L, d.K.R]; for (const h of H) h.q0 = h.q.slice();
    const W = [0, 1].map(() => [0, 0, 0]);
    for (let n = 0; n < 3; n++) {
      for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) W[k][i] = H[k].c[i] + H[k].q[i] * WRIST - O[i];
      fp.wl = W[0]; fp.wr = W[1];
      const res = computePose(pin, B);
      if (n === 2) { d.s = res.s; break; }
      // 大きく切って、手が届かない時: 上体が、その分だけ前へ出る（腕は伸びない）
      const over = Math.max(0, ...[0, 1].map(k => Math.hypot(...[0, 1, 2].map(i => W[k][i] - B[(k ? 8 : 5) * 12 + i])) - (C.body.reach || REACH))); if (over > 0) O[2] += Math.min(0.16, over * 1.25);
      for (let k = 0; k < 2; k++) {
        const b = (k ? 9 : 6) * 12, h = H[k], q = [0, 1, 2].map(i => B[b + i] + O[i] - h.c[i]), l = Math.hypot(...q) || 1, ax = (q[0] * h.a[0] + q[1] * h.a[1] + q[2] * h.a[2]) / l;
        // 軸に直交する向き（握る軸のまわりの回り）に、軸に沿って傾く分（棒を手のひらに斜めに当てる。32 度まで）を足す
        const t = [0, 1, 2].map(i => h.q0[i] * 0.2 + (q[i] / l - h.a[i] * ax) * 0.8), y = t[0] * h.a[0] + t[1] * h.a[1] + t[2] * h.a[2], m = Math.hypot(...t.map((v, i) => v - h.a[i] * y)) || 1;
        const sb = Math.max(-0.53, Math.min(0.53, ax)), cb = Math.sqrt(1 - sb * sb);
        for (let i = 0; i < 3; i++) h.q[i] = (t[i] - h.a[i] * y) / m * cb + h.a[i] * sb;
      }
    }
    const L = this.look(a), loc = this._dm0 || (this._dm0 = new Float32Array(NBONE * 16)), V = this._dmV || (this._dmV = new Float32Array(NBONE * 16)), M = d.M;
    boneMatrices(B, d.s, loc);
    for (let b = 0; b < NBONE; b++) { const m = b * 16, hide = me.hide.includes(b) ? 0 : 1; for (let c = 0; c < 4; c++) for (let i = 0; i < 3; i++) { const x = loc[m + c * 4] + (c === 3 ? O[0] : 0), y = loc[m + c * 4 + 1] + (c === 3 ? O[1] : 0), z = loc[m + c * 4 + 2] + (c === 3 ? O[2] : 0); V[m + c * 4 + i] = (M[i] * x + M[4 + i] * y + M[8 + i] * z) * (c === 3 ? 1 : hide) + (c === 3 ? M[12 + i] : 0); } V[m + 3] = V[m + 7] = V[m + 11] = 0; V[m + 15] = 1; }
    this.list.push({ a, L, mats: V, matsV: V, room: C.peri ? 0 : 1, gun: null, shield: null, x: a.x, y: a.y, z: a.z, zip: null, held: null, wet: null, drv: true, near: !!C.peri });
  }
  // ほかの人が手に持った物の形（原点は手の中。前が +Z）
  heldMesh(id) {
    this._hm = this._hm || {};
    if (id in this._hm) return this._hm[id];
    const B = new MeshBuilder();
    const box = (x0, y0, z0, x1, y1, z1, col, layer = LAYER.plain) => B.box(x0, y0, z0, x1, y1, z1, layer, hex(col));
    if (id === 'ammobig' || id === 'ammosmall') { const k = id === 'ammobig' ? 1 : 0.75; box(-0.12 * k, -0.2 * k, -0.08 * k, 0.12 * k, 0.0, 0.08 * k, '#4b5a34', LAYER.metal); box(-0.03, 0, -0.01, 0.03, 0.03, 0.01, '#1e2118'); }
    else if (id === 'aidkit') { box(-0.16, -0.2, -0.1, 0.16, 0.0, 0.1, '#4a5038'); box(-0.03, 0, -0.01, 0.03, 0.03, 0.01, '#1e2118'); box(-0.06, -0.16, 0.1, 0.06, -0.04, 0.102, '#d9d4c8', LAYER.paint); box(-0.012, -0.15, 0.102, 0.012, -0.05, 0.104, '#a3241c', LAYER.paint); box(-0.042, -0.112, 0.102, 0.042, -0.088, 0.104, '#a3241c', LAYER.paint); }
    else if (id === 'medkit') { box(-0.1, -0.13, -0.06, 0.1, 0, 0.06, '#3a3d2e', LAYER.cloth); box(-0.035, -0.1, 0.061, 0.035, -0.03, 0.064, '#d9d4c8'); }
    // 修理ツール（12-11 03:30。この作品の形）: 握りが原点、前へ胴と先の金具、握りの下に電池
    else if (id === 'magBox') { box(-0.03, -0.09, 0.02, 0.03, 0.085, 0.046, '#26282a', LAYER.rubber); box(-0.022, 0.085, 0.027, 0.022, 0.093, 0.039, '#a67c36', LAYER.metal); }
    else if (id === 'bandRoll') { B.tube([-0.035, 0, 0.02], [0.035, 0, 0.02], 0.024, 0.024, 10, LAYER.fabric, hex('#d9d2bd'), { caps: true }); }
    else if (id === 'repair') { B.tube([0, 0.03, -0.06], [0, 0.03, 0.17], 0.03, 0.028, 10, LAYER.paint, hex('#5d6648'), { caps: true }); B.tube([0, 0.03, 0.17], [0, 0.03, 0.23], 0.012, 0.009, 8, LAYER.metal, hex('#9a9a92'), { caps: true }); box(-0.015, -0.07, -0.04, 0.015, 0.02, 0.0, '#1d1e1c', LAYER.rubber); box(-0.03, -0.1, -0.06, 0.03, -0.07, 0.02, '#2a2c26', LAYER.rubber); }
    else if (id === 'binoc') { for (const x of [-0.035, 0.035]) box(x - 0.022, -0.02, -0.06, x + 0.022, 0.024, 0.06, '#2a2c26', LAYER.rubber); }
    else if (id === 'hammer') { B.tube([0, -0.05, 0], [0, 0.65, 0.15], 0.016, 0.016, 6, LAYER.wood, hex('#7a5a36'), { caps: true }); box(-0.1, 0.62, 0.1, 0.1, 0.72, 0.2, '#3c3f42', LAYER.metal); }
    // 近接武器（12-04 16:38）: 握りが原点、刃は上へ少し前に
    else if (id.startsWith('mel:')) {
      const k = id.slice(4), L = k === 'knife' ? 0.25 : k === 'machete' ? 0.5 : k === 'tomahawk' ? 0.4 : k === 'shovel' ? 0.6 : 0.68;
      B.tube([0, -0.06, 0], [0, L * 0.45, L * 0.1], 0.016, 0.015, 5, k === 'axe' ? LAYER.wood : LAYER.rubber, hex(k === 'axe' ? '#6e5236' : k === 'shovel' ? '#4a5038' : '#1f2021'), { caps: true });
      if (k === 'knife' || k === 'machete') box(-0.004, L * 0.45, L * 0.08, 0.004, L, L * 0.1 + 0.035, '#9aa0a4', LAYER.metal);
      else if (k === 'shovel') box(-0.075, L * 0.75, L * 0.13, 0.075, L, L * 0.15, '#4a5038', LAYER.metal);
      else { B.tube([0, L * 0.45, L * 0.1], [0, L, L * 0.15], 0.015, 0.014, 5, LAYER.wood, hex('#5a4330'), { caps: true }); box(-0.005, L * 0.85, L * 0.15, 0.005, L, L * 0.15 + (k === 'axe' ? 0.12 : 0.08), '#8a9094', LAYER.metal); }
    }
    else if (id === 'c4') box(-0.055, -0.03, -0.03, 0.055, 0.015, 0.03, '#7b7a66');
    else if (id === 'c4det') box(-0.022, -0.06, -0.014, 0.022, 0.03, 0.014, '#1f2023', LAYER.rubber);
    else if (id === 'clay') box(-0.11, -0.05, -0.02, 0.11, 0.04, 0.02, '#55593d');
    else if (id === 'apmine') B.cyl(0, 0, -0.025, 0.02, 0.09, 0.08, 10, LAYER.metal, hex('#4a4d38'));
    else if (id === 'atmine') B.cyl(0, 0, -0.04, 0.05, 0.16, 0.155, 14, LAYER.metal, hex('#525a3e'));
    else return (this._hm[id] = this.nadeMesh(id));
    return (this._hm[id] = makeWorldMesh(this.gl, B));
  }
  // 飛んでいる投げ物（閃光・スティンガー・CS）
  nadeMesh(type) {
    this._nm = this._nm || {};
    if (this._nm[type]) return this._nm[type];
    const B = new MeshBuilder();
    if (type === 'frag' || type === 'impact') {
      // M67 の形: 丸い本体（緑）と信管・レバー
      const c = type === 'frag' ? hex('#4b5332') : hex('#5b5b3c');
      B.loft([{ y: -0.035, rx: 0.012, rz: 0.012 }, { y: -0.025, rx: 0.03, rz: 0.03 }, { y: 0.0, rx: 0.033, rz: 0.033 }, { y: 0.025, rx: 0.028, rz: 0.028 }, { y: 0.038, rx: 0.012, rz: 0.012 }], 8, LAYER.paint, c, { capTop: true, capBot: true });
      B.cyl(0, 0, 0.036, 0.058, 0.009, 0.009, 6, LAYER.metal, hex('#8a8a80'));
      B.box(0.006, 0.0, -0.008, 0.012, 0.055, 0.008, LAYER.metal, hex('#9a9a90'));
      return (this._nm[type] = makeWorldMesh(this.gl, B));
    }
    if (type === 'c4') {
      // 貼りついた C4: 板と赤い灯（下が貼りついた面）
      B.box(-0.055, 0, -0.03, 0.055, 0.045, 0.03, LAYER.plain, hex('#7b7a66'));
      for (const x of [-0.03, 0.03]) B.box(x - 0.008, -0.001, -0.0315, x + 0.008, 0.046, 0.0315, LAYER.rubber, hex('#2c2d2a'));
      B.emit = 1.5; B.box(-0.005, 0.045, -0.005, 0.005, 0.052, 0.005, LAYER.plain, hex('#ff3a2e')); B.emit = 0;
      return (this._nm[type] = makeWorldMesh(this.gl, B));
    }
    if (type === 'rpg') {
      // RPG のロケット（前が +Z）: 後ろのモーターの筒と羽根、太い弾頭と円すい
      const od = hex('#4a5136');
      B.tube([0, 0, -0.32], [0, 0, 0], 0.016, 0.016, 8, LAYER.metal, hex('#2b2d2a'), { caps: true });
      const fc = hex('#3a3c38');
      B.box(-0.002, 0.014, -0.32, 0.002, 0.046, -0.26, LAYER.metal, fc); B.box(-0.002, -0.046, -0.32, 0.002, -0.014, -0.26, LAYER.metal, fc);
      B.box(0.014, -0.002, -0.32, 0.046, 0.002, -0.26, LAYER.metal, fc); B.box(-0.046, -0.002, -0.32, -0.014, 0.002, -0.26, LAYER.metal, fc);
      B.tube([0, 0, 0], [0, 0, 0.1], 0.0425, 0.0425, 12, LAYER.paint, od, { caps: true });
      B.tube([0, 0, 0.1], [0, 0, 0.27], 0.0425, 0.01, 12, LAYER.paint, od, { caps: true });
      return (this._nm[type] = makeWorldMesh(this.gl, B));
    }
    const col = type === 'flash' ? hex('#3a4a3a') : type === 'stinger' ? hex('#3a3a40') : type === 'cs' ? hex('#6a6a48') : hex('#4a4a4a');
    B.cyl(0, 0, -0.055, 0.055, 0.028, 0.028, 10, LAYER.metal, col, { capB: true });
    B.cyl(0, 0, 0.055, 0.08, 0.012, 0.012, 6, LAYER.metal, hex('#8a8a80'));
    B.box(0.006, 0.02, -0.012, 0.012, 0.085, 0.012, LAYER.metal, hex('#9a9a90'));
    return (this._nm[type] = makeWorldMesh(this.gl, B));
  }
  // 自分の一人称の運転の体（車内と同じく、世界より先に描く。潜望鏡の車では、車内と同じ手前の深さへ）
  drawSelf(f) {
    const e = this.list.find(q => q.drv); if (!e) return;
    const r = this.r, gl = this.gl, P = r.P.skin, m = this.people.get(e.L.key);
    r._bindLight(P, f); gl.uniformMatrix4fv(P.u.uVP, false, r.vp); gl.uniform3f(P.u.uFlash, 0, 0, 0);
    gl.uniformMatrix4fv(P.u.uBones, false, e.matsV); gl.uniform3fv(P.u.uPal, e.L.pal); gl.uniform1f(P.u.uRoom, e.room); if (P.u.uWet) gl.uniform2f(P.u.uWet, -1e4, 0);
    if (e.near) { gl.depthRange(0, OWN_DEPTH); if (P.u.uInSun) gl.uniform1f(P.u.uInSun, 0); if (P.u.uDLn) gl.uniform1i(P.u.uDLn, 0); }
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.type, 0);
    if (e.near) gl.depthRange(0, 1);
    r.stats.draws++;
  }
  drawOpaque(f) {
    const r = this.r, gl = this.gl;
    const P = r.P.skin;
    r._bindLight(P, f);
    gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
    { const th = r.thermal ? 18 : 0; gl.uniform3f(P.u.uFlash, th, th, th); }
    for (const e of this.list) {
      if (e.drone || e.shadowOnly || e.drv) continue;
      if (!aabbVisible(r.planes, e.x - 1.2, e.y - 0.3, e.z - 1.2, e.x + 1.2, e.y + 2.1, e.z + 1.2)) continue;
      const cp = r.camPos, farK = cp && e.L.keyF && (e.x - cp[0]) * (e.x - cp[0]) + (e.z - cp[2]) * (e.z - cp[2]) > 22 * 22 * (r.zoomK || 1);
      const m = this.people.get(farK ? e.L.keyF : e.L.key);
      gl.uniformMatrix4fv(P.u.uBones, false, e.matsV || e.mats);
      gl.uniform3fv(P.u.uPal, e.L.pal);
      gl.uniform1f(P.u.uRoom, Math.max(0, e.room));
      if (P.u.uWet) { if (e.wet) gl.uniform2f(P.u.uWet, e.wet[0], e.wet[1]); else gl.uniform2f(P.u.uWet, -1e4, 0); }
      gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.type, 0);
      r.stats.draws++;
    }
    // 銃と物（世界のシェーダー＋行列）
    const W = r.P.world;
    r._bindLight(W, f);
    gl.uniformMatrix4fv(W.u.uVP, false, r.vp);
    for (const e of this.list) {
      if (e.drone) { this._drone(W, e.a); continue; }
      if (e.shield) {
        // 盾（左手）
        const sm = this.shieldMesh(), q = e.shield, M = this.M;
        M[0] = q.l[0]; M[1] = q.l[1]; M[2] = q.l[2]; M[3] = 0; M[4] = q.u[0]; M[5] = q.u[1]; M[6] = q.u[2]; M[7] = 0;
        M[8] = q.f[0]; M[9] = q.f[1]; M[10] = q.f[2]; M[11] = 0; M[12] = q.p[0]; M[13] = q.p[1]; M[14] = q.p[2]; M[15] = 1;
        gl.uniformMatrix4fv(W.u.uModel, false, M);
        gl.uniform1f(W.u.uRoomOverride, Math.max(0, e.room));
        drawMesh(gl, sm.body);
        r.stats.draws++;
      }
      if (!e.gun) continue;
      const gm = e.gun.long ? this.longMesh(e.gun.long) : this.gunMesh(e.gun.wi.id, e.gun.wi.att);
      if (!gm) continue;
      const g = e.gun.f, M = this.M;
      M[0] = g.l[0]; M[1] = g.l[1]; M[2] = g.l[2]; M[3] = 0;
      M[4] = g.u[0]; M[5] = g.u[1]; M[6] = g.u[2]; M[7] = 0;
      M[8] = g.f[0]; M[9] = g.f[1]; M[10] = g.f[2]; M[11] = 0;
      M[12] = g.p[0]; M[13] = g.p[1]; M[14] = g.p[2]; M[15] = 1;
      gl.uniformMatrix4fv(W.u.uModel, false, M);
      gl.uniform1f(W.u.uRoomOverride, Math.max(0, e.room));
      drawMesh(gl, gm.body); if (gm.mag && e.a.ws.st !== 'reload') drawMesh(gl, gm.mag); if (gm.pump && !(e.gun.long === 'rpg' && e.a.inv.rpg && !e.a.inv.rpg.in && !(e.a.ws.st === 'reload' && e.a.ws.rd > 0 && 1 - e.a.ws.t / e.a.ws.rd >= 0.85))) drawMesh(gl, gm.pump); if (gm.flip) drawMesh(gl, gm.flip);
      // 左手が支えているロケット（込めている間。pose.js。0.1.161）
      if (g.rk && gm.pump) { const q = g.rk; M[0] = q.l[0]; M[1] = q.l[1]; M[2] = q.l[2]; M[4] = q.u[0]; M[5] = q.u[1]; M[6] = q.u[2]; M[8] = q.f[0]; M[9] = q.f[1]; M[10] = q.f[2]; M[12] = q.p[0]; M[13] = q.p[1]; M[14] = q.p[2]; gl.uniformMatrix4fv(W.u.uModel, false, M); drawMesh(gl, gm.pump); }
      // バイポッドの脚: 立てている人は下へ開く（ほかの人から見える。少しずつ）
      if (gm.legs) { const a2 = e.a; a2._bipK = (a2._bipK || 0) + ((a2.bip ? 1 : 0) - (a2._bipK || 0)) * 0.25; gl.uniformMatrix4fv(W.u.uModel, false, bipodMatrix(M, this._Mb || (this._Mb = new Float32Array(16)), a2._bipK, gm.g.pts.bipPivot)); drawMesh(gl, gm.legs); }
      r.stats.draws++;
    }
    // 手に持った物（右の手首の少し先。体の向きにそろえる）
    for (const e of this.list) {
      if (!e.held) continue;
      const m = this.heldMesh(e.held.id); if (!m) continue;
      const h = e.held, c = Math.cos(h.yaw), s = Math.sin(h.yaw), M = this.M;
      if (h.m) {
        // テイクダウン: 手の中の向き（刃＝物の +Y を pose.js の刃の向きへ）
        const q = h.m; M[0] = q.x[0]; M[1] = q.x[1]; M[2] = q.x[2]; M[3] = 0; M[4] = q.u[0]; M[5] = q.u[1]; M[6] = q.u[2]; M[7] = 0; M[8] = q.f[0]; M[9] = q.f[1]; M[10] = q.f[2]; M[11] = 0;
        M[12] = q.p[0]; M[13] = q.p[1]; M[14] = q.p[2]; M[15] = 1;
      } else {
        M[0] = c; M[1] = 0; M[2] = -s; M[3] = 0; M[4] = 0; M[5] = 1; M[6] = 0; M[7] = 0; M[8] = s; M[9] = 0; M[10] = c; M[11] = 0;
        M[12] = h.x + s * 0.04; M[13] = h.y - 0.03; M[14] = h.z + c * 0.04; M[15] = 1;
      }
      gl.uniformMatrix4fv(W.u.uModel, false, M);
      gl.uniform1f(W.u.uRoomOverride, Math.max(0, e.room));
      drawMesh(gl, m); r.stats.draws++;
    }
    // 結束バンド: 手首から手首へ（白い帯と、手首ごとの輪）
    for (const e of this.list) {
      if (!e.zip) continue;
      const z = e.zip, mx = (z[0] + z[3]) / 2, my = (z[1] + z[4]) / 2, mz = (z[2] + z[5]) / 2;
      let ax = z[3] - z[0], ay = z[4] - z[1], az = z[5] - z[2]; const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
      let ux = -ay * 0, uy = 1, uz = 0; const d = ux * ax + uy * ay + uz * az; ux -= ax * d; uy -= ay * d; uz -= az * d; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const fx = ay * uz - az * uy, fy = az * ux - ax * uz, fz = ax * uy - ay * ux, M = this.M, sc = Math.min(1.6, al / 0.1);
      M[0] = ax * sc; M[1] = ay * sc; M[2] = az * sc; M[3] = 0; M[4] = ux; M[5] = uy; M[6] = uz; M[7] = 0; M[8] = fx; M[9] = fy; M[10] = fz; M[11] = 0; M[12] = mx; M[13] = my; M[14] = mz; M[15] = 1;
      gl.uniformMatrix4fv(W.u.uModel, false, M);
      gl.uniform1f(W.u.uRoomOverride, Math.max(0, e.room));
      drawMesh(gl, this.zipMesh());
    }
    // 落ちている物
    for (const it of this.items) {
      if (it.kind !== 'weapon' || !it.w) continue;
      const gm = this.gunMesh(it.wid, it.w.att || {});
      if (!gm) continue;
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw), M = this.M;
      // 横に寝かせる: 銃の左（X）が上を向く
      M[0] = 0; M[1] = 1; M[2] = 0; M[3] = 0;
      M[4] = -c; M[5] = 0; M[6] = s; M[7] = 0;
      M[8] = s; M[9] = 0; M[10] = c; M[11] = 0;
      M[12] = it.x; M[13] = it.y + 0.02; M[14] = it.z; M[15] = 1;
      gl.uniformMatrix4fv(W.u.uModel, false, M);
      gl.uniform1f(W.u.uRoomOverride, Math.max(0, roomOf(r.w0, it.x, it.y + 0.3, it.z)));
      drawMesh(gl, gm.body); if (gm.mag) drawMesh(gl, gm.mag); if (gm.pump) drawMesh(gl, gm.pump); if (gm.flip) drawMesh(gl, gm.flip);
    }
    // 飛んでいる投げ物（回りながら）
    for (const n of this.nades || []) {
      const m = this.nadeMesh(n.type); if (!m) continue;
      const t = (r.time || 0) * 9 + (n.id || 0), c = Math.cos(t), s2 = Math.sin(t), M = this.M;
      M[0] = c; M[1] = s2; M[2] = 0; M[3] = 0; M[4] = -s2; M[5] = c; M[6] = 0; M[7] = 0; M[8] = 0; M[9] = 0; M[10] = 1; M[11] = 0;
      M[12] = n.x; M[13] = n.y; M[14] = n.z; M[15] = 1;
      // 貼りついた C4: 面の向き（n.nx..）を上に
      if (n.type === 'c4' && (n.stuck || n.rest)) {
        const ux = n.nx ?? 0, uy = n.ny ?? 1, uz = n.nz ?? 0;
        let ax = Math.abs(uy) < 0.9 ? 0 : 1, ay = Math.abs(uy) < 0.9 ? 1 : 0, az = 0;
        let rx = ay * uz - az * uy, ry = az * ux - ax * uz, rz = ax * uy - ay * ux; const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
        const fx = uy * rz - uz * ry, fy = uz * rx - ux * rz, fz = ux * ry - uy * rx;
        M[0] = rx; M[1] = ry; M[2] = rz; M[4] = ux; M[5] = uy; M[6] = uz; M[8] = fx; M[9] = fy; M[10] = fz;
      }
      // ロケットは飛ぶ向きへ（速さがなければ前のこまからの動き）
      if (n.type === 'rpg') {
        let fx = n.vx, fy = n.vy, fz = n.vz;
        if (fx == null) { const L0 = this._rk || (this._rk = new Map()), q = L0.get(n.id); fx = q ? n.x - q[0] : 0; fy = q ? n.y - q[1] : 0; fz = q ? n.z - q[2] : 1; L0.set(n.id, [n.x, n.y, n.z]); if (L0.size > 32) L0.delete(L0.keys().next().value); }
        const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
        let rx = fz, rz = -fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
        const ux = fy * rz, uy = fz * rx - fx * rz, uz = -fy * rx;
        M[0] = rx; M[1] = 0; M[2] = rz; M[4] = ux; M[5] = uy; M[6] = uz; M[8] = fx; M[9] = fy; M[10] = fz;
      }
      gl.uniformMatrix4fv(W.u.uModel, false, M);
      gl.uniform1f(W.u.uRoomOverride, Math.max(0, roomOf(r.w0, n.x, n.y + 0.2, n.z)));
      drawMesh(gl, m);
    }
    // 監視カメラ（壁に据え付け。使われている間は赤い光が強い）
    if (this.cams) for (let i = 0; i < this.cams.K.length; i++) {
      const K = this.cams.K[i], st = this.cams.st[i];
      if (!K || !st || this.hideCam === i) continue;
      if (!aabbVisible(r.planes, K.x - 0.3, K.y - 0.3, K.z - 0.3, K.x + 0.3, K.y + 0.3, K.z + 0.3)) continue;
      const m = this._camMesh(st.ok ? (st.use >= 0 ? 2 : 1) : 0);
      const c = Math.cos(K.yaw0), s = Math.sin(K.yaw0), M = this.M;
      M[0] = c; M[1] = 0; M[2] = -s; M[3] = 0; M[4] = 0; M[5] = 1; M[6] = 0; M[7] = 0; M[8] = s; M[9] = 0; M[10] = c; M[11] = 0;
      M[12] = K.x; M[13] = K.y; M[14] = K.z; M[15] = 1;
      gl.uniformMatrix4fv(W.u.uModel, false, M);
      gl.uniform1f(W.u.uRoomOverride, Math.max(0, roomOf(r.w0, K.x, K.y - 1, K.z)));
      drawMesh(gl, m); r.stats.draws++;
    }
    gl.uniform1f(W.u.uRoomOverride, -1);
    gl.uniformMatrix4fv(W.u.uModel, false, r.ident);
  }
  // 監視カメラの形: 0 壊れた（台だけ）・1 待機（暗い赤）・2 使われている（明るい赤）。ローカル: Z が前（据え付けの向き）
  _camMesh(kind) {
    this._cm = this._cm || {};
    if (this._cm[kind]) return this._cm[kind];
    const B = new MeshBuilder(), body = hex('#d9dad6'), dark = hex('#1a1c1f');
    B.box(-0.035, 0.02, -0.17, 0.035, 0.1, -0.11, LAYER.metal, mulc(body, 0.8)); // 壁の台
    B.box(-0.012, 0.0, -0.14, 0.012, 0.03, -0.02, LAYER.metal, mulc(body, 0.7)); // 腕
    if (kind) {
      B.bbox(-0.055, -0.06, -0.05, 0.055, 0.035, 0.13, 0.012, LAYER.metal, body);
      B.box(-0.038, -0.045, 0.13, 0.038, 0.025, 0.145, LAYER.plain, dark);
      B.emit = 1; B.box(0.026, 0.015, 0.145, 0.04, 0.029, 0.15, LAYER.plain, kind === 2 ? [3.2, 0.25, 0.15] : [0.7, 0.06, 0.04]); B.emit = 0;
    } else {
      B.box(-0.03, -0.05, -0.04, 0.04, 0.02, 0.06, LAYER.metal, mulc(body, 0.45));
    }
    return (this._cm[kind] = makeWorldMesh(this.gl, B));
  }
  // 偵察ドローン: 黒い胴、左右の太い車輪、前にカメラと青い光
  _drone(W, a) {
    const r = this.r, gl = this.gl;
    if (!aabbVisible(r.planes, a.x - 0.4, a.y - 0.1, a.z - 0.4, a.x + 0.4, a.y + 0.5, a.z + 0.4)) return;
    if (!this._dm) {
      const B = new MeshBuilder(), body = hex('#2a2c2e'), tire = hex('#141516'), cam = hex('#0c0d10');
      B.bbox(-0.075, 0.03, -0.1, 0.075, 0.1, 0.1, 0.012, LAYER.metal, body);
      B.box(-0.03, 0.1, -0.04, 0.03, 0.13, 0.05, LAYER.metal, mulc(body, 1.2));
      for (const sx of [-1, 1]) B.tube([sx * 0.078, 0.075, 0], [sx * 0.135, 0.075, 0], 0.075, 0.075, 12, LAYER.plain, tire, { caps: true });
      B.box(-0.025, 0.06, 0.1, 0.025, 0.09, 0.115, LAYER.plain, cam);
      B.emit = 1; B.box(-0.008, 0.066, 0.115, 0.008, 0.084, 0.12, LAYER.plain, [0.25, 0.6, 2.4]); B.emit = 0;
      this._dm = makeWorldMesh(gl, B);
    }
    const c = Math.cos(a.yaw), s = Math.sin(a.yaw), M = this.M;
    M[0] = c; M[1] = 0; M[2] = -s; M[3] = 0; M[4] = 0; M[5] = 1; M[6] = 0; M[7] = 0; M[8] = s; M[9] = 0; M[10] = c; M[11] = 0;
    M[12] = a.x; M[13] = a.y; M[14] = a.z; M[15] = 1;
    gl.uniformMatrix4fv(W.u.uModel, false, M);
    gl.uniform1f(W.u.uRoomOverride, Math.max(0, roomOf(r.w0, a.x, a.y + 0.2, a.z)));
    drawMesh(gl, this._dm);
    r.stats.draws++;
  }
  // 結束バンドの形（X: 手首から手首へ 0.1m を ±0.05、輪は手首のまわり）
  zipMesh() {
    if (this._zip) return this._zip;
    const B = new MeshBuilder(), Wc = hex('#e9e7df');
    // 手首の輪は 1 本の続いた輪（短い柱を並べない。12-05 12:08）
    for (const sx of [-0.05, 0.05]) { const pts = []; for (let q = 0; q < 20; q++) { const a = q / 20 * Math.PI * 2; pts.push([sx, Math.cos(a) * 0.042, Math.sin(a) * 0.042]); } B.sweep(pts, 0.006, 5, LAYER.plain, Wc, { closed: true, up: [1, 0, 0] }); }
    B.tube([-0.05, 0.04, 0], [0.05, 0.04, 0], 0.007, 0.007, 4, LAYER.plain, Wc);
    B.box(-0.012, 0.035, -0.01, 0.012, 0.06, 0.01, LAYER.plain, hex('#d6d4ca'));
    return (this._zip = makeWorldMesh(this.gl, B));
  }
  drawShadow(pl) {
    const r = this.r, gl = this.gl;
    const P = r.P.shadowSkin;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.uVP, false, r.shVP);
    for (const e of this.list) {
      if (e.drone || e.drv) continue;
      if (!aabbVisible(pl, e.x - 1, e.y, e.z - 1, e.x + 1, e.y + 2, e.z + 1)) continue;
      const m = this.people.get(e.L.keyF || e.L.key); // 影は遠くの形で足りる
      gl.uniformMatrix4fv(P.u.uBones, false, e.mats);
      gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.type, 0);
    }
    const SP = r.P.shadow;
    gl.useProgram(SP.p);
    gl.uniformMatrix4fv(SP.u.uVP, false, r.shVP);
  }
}

export function roomOf(w, x, y, z) {
  if (w.war) return sunVisAt(w, x, y - 0.5, z); // 大規模戦: 日の当たり方（建物の中は暗い）
  const i = Math.floor(x / CS), j = Math.floor(z / CS);
  if (i < 0 || j < 0 || i >= w.W || j >= w.D) return 0;
  const L = Math.max(0, Math.min(w.NL - 1, Math.floor((y + 0.05) / LH)));
  let r = w.roomAt[w.idx(L, i, j)];
  if (r < 0) {
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= w.W || jj >= w.D) continue; const q = w.roomAt[w.idx(L, ii, jj)]; if (q >= 0) return q; }
    return 0;
  }
  return r;
}
