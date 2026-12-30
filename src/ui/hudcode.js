// G13。全データの引き継ぎから独立した配置専用コード。表示名・列挙順を識別に使わない。
import { VERSION } from '../engine/data/version.js';
import { BTN, INFO, STICK_DEF, VALL, SYNC_KEYS, infOv, vehOv, isCommon, isSynced, isVSynced } from './hudlayout.js';

export const HUD_FORMAT = 2;
export const HUD_LIMIT = 16384;
const shared = 'fire fireL ads spot comm pause loadout i_minimap i_squad i_compass i_obj i_feed i_vitals';
const foot = 'reload nade gad heal fmode zoom light wpn1 wpn2 i_ammo';
const seats = 'veh view i_vehp i_seats';
// 形式2の固定表。ゲームの編集対象が増えても旧版の必須IDを後から変えない。
const groups = {
  inf: (shared + ' ' + foot + ' stick crouch breath vault jump melee leanL leanR pick rally call veh i_board').split(' '),
  'g.d': (shared + ' ' + seats + ' stick vL vR vF vB').split(' '),
  'g.p': (shared + ' ' + foot + ' ' + seats).split(' '),
};
const key = (p, id) => p + '/' + id;
const required = new Set(Object.entries(groups).flatMap(([p, ids]) => ids.map(id => key(p, id))));
const definition = id => id === 'stick' ? STICK_DEF : id.startsWith('i_') ? INFO[id.slice(2)] : BTN[id];
function requireHud(ok, reason = '形式が違います') {
  if (!ok) throw new Error(reason);
}

// ASCIIのBase64url本体に対するCRC-32。コピー中の欠損検出用。
function crc(body) {
  let n = 0xffffffff;
  for (let i = 0; i < body.length; i++) {
    n ^= body.charCodeAt(i);
    for (let j = 0; j < 8; j++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  }
  return ((~n) >>> 0).toString(16).padStart(8, '0');
}
const encode = raw => btoa(raw).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
function unpack(code) {
  requireHud(typeof code === 'string' && code.length > 0 && code.length <= HUD_LIMIT, 'コードの長さが不正です');
  const m = /^SPHUD\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})$/.exec(code);
  requireHud(m && m[0] === code, 'HUDコードではありません');
  requireHud(crc(m[1]) === m[2], 'コードが壊れています');
  let data;
  try {
    const raw = atob(m[1].replaceAll('-', '+').replaceAll('_', '/'));
    if (encode(raw) === m[1]) data = JSON.parse(raw);
  } catch { /* 下で形式エラー */ }
  requireHud(Array.isArray(data) && data.length === 4 && data[2] === 'layout');
  requireHud(Number.isInteger(data[0]) && data[0] >= 0 && data[0] <= HUD_FORMAT, '未対応の形式版です');
  requireHud(typeof data[1] === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(data[1]), 'ゲーム版が不正です');
  requireHud(Array.isArray(data[3]));
  return data;
}

// null は既定値への追従。端末の全体倍率・共通濃さを個別値に焼き込まない。
function record(s, p, id) {
  const d = definition(id), own = s.hudVeh?.[p]?.[id] || {};
  const ref = p === 'inf' ? 'self' : isSynced(id, own) ? 'inf' : isVSynced(id, own) ? 'all' : 'self';
  const ov = p === 'inf' ? infOv(s.hud,id) : vehOv(s,p,id);
  const stale = d.axv && ov.x != null && ov.ax0 !== d.ax;
  return [p,id,ref,d.ax,ov.ay ?? d.ay,stale ? null : ov.x ?? null,stale ? null : ov.y ?? null,ov.s ?? null,ov.o ?? null];
}

function checkRows(rows, ids) {
  const seen = new Map(), links = new Map();
  const valid = (n, lo, hi) => n === null || (Number.isFinite(n) && n >= lo && n <= hi);
  for (const row of rows) {
    requireHud(Array.isArray(row) && row.length === 9, '必須項目が不足しています');
    const [p,id,ref,ax,ay,x,y,s,o] = row;
    requireHud(typeof p === 'string' && typeof id === 'string' && ids.has(key(p,id)), '未対応の項目です');
    requireHud(!seen.has(key(p,id)), '項目が重複しています');
    const d = definition(id);
    requireHud(ax === d.ax && ['t','b','c'].includes(ay), '基準辺が不正です');
    requireHud(valid(x, -8192, 8192) && valid(y, -8192, 8192) && valid(s, 0.6, 1.8) && valid(o, 0.15, 1), '配置の値が不正です');
    requireHud(ref === 'self' || (p !== 'inf' && (ref === 'all' || (ref === 'inf' && isCommon(id === 'gear' ? 'nade' : id)))), '同期先が不正です');
    const target = key(ref === 'self' ? p : ref, id);
    const src = links.get(target);
    requireHud(!src || row.slice(3).every((v,i) => src[i+3] === v), '同期値が一致しません');
    links.set(target, row);
    seen.set(key(p,id), row);
  }
  requireHud(seen.size === ids.size, '必須項目が不足しています');
  return seen;
}

// 形式0は移行検証用（専用コードの公開前）。HE1を配置コードとして受理しない。
const v1 = new Set([...required].filter(k => k !== 'inf/i_board'));
const legacy = new Set([...v1].filter(k => !k.endsWith('/i_feed')).map(k => k.replace('/nade','/gear')));
legacy.add('inf/i_subs');
const upgrades = [
  rows => {
    checkRows(rows, legacy);
    return rows.filter(([,id]) => id !== 'i_subs').map(([p,id,...rest]) => [p,id === 'gear' ? 'nade' : id,...rest]);
  },
  rows => rows, // 形式1には車外図がない。受信側の保存位置を使う。
];
function migrate(version, rows) {
  for (let v = version; v < HUD_FORMAT; v++) rows = upgrades[v](rows);
  const expected = version === 0 ? new Set([...v1].filter(k => !k.endsWith('/i_feed'))) : version === 1 ? v1 : required;
  checkRows(rows, expected);
  return rows;
}

export function exportHud(s) {
  const rows = Object.entries(groups).flatMap(([p, ids]) => ids.map(id => record(s,p,id)));
  checkRows(rows, required);
  const body = encode(JSON.stringify([HUD_FORMAT, VERSION, 'layout', rows]));
  const code = 'SPHUD.' + body + '.' + crc(body);
  requireHud(code.length <= HUD_LIMIT, 'コードが長すぎます');
  return code;
}

function writeLayout(group, row) {
  const [,id,,ax,ay,x,y,s,o] = row;
  const entry = group[id] ??= {};
  for (const k of SYNC_KEYS) delete entry[k];
  if (x !== null) { entry.x = x; entry.ax0 = ax; }
  if (y !== null) entry.y = y;
  if (ay !== definition(id).ay) entry.ay = ay;
  if (s !== null) entry.s = s;
  if (o !== null) entry.o = o;
  // 同期先が全て既定なら空オブジェクトを残さない（旧gear継承を止めるnadeは除く）。
  if (!Object.keys(entry).length && !(id === 'nade' && group.gear)) delete group[id];
}

// 検査と確認中は現在の設定・保存済み設定を変更しない。
export function prepareHud(code, settings) {
  const [version,game,,source] = unpack(code);
  const rows = migrate(version,source);
  const next = { ...settings, hud: structuredClone(settings.hud), hudVeh: structuredClone(settings.hudVeh) };
  // 旧gearから継承中の非表示など、受信側の配置以外の値も保つ。
  if (!next.hud.nade && next.hud.gear) next.hud.nade = { ...next.hud.gear };
  const counts = { self: 0, inf: 0, all: 0 };
  for (const row of rows) {
    const [p,id,ref] = row;
    if (p === 'inf') { writeLayout(next.hud, row); continue; }
    const group = next.hudVeh[p] ??= {};
    const local = group[id] ??= {};
    for (const k of SYNC_KEYS) delete local[k];
    delete local.sync; delete local.vsync;
    if (ref === 'inf') local.sync = true;
    else if (ref === 'all') {
      local.sync = false; local.vsync = true;
      writeLayout(next.hudVeh[VALL] ??= {}, row);
    } else {
      local.sync = false; local.vsync = false;
      writeLayout(group,row);
    }
    counts[ref]++;
  }
  return { next, version, game, counts, rows };
}
