// 保存（localStorageは必ずtry/catch、キーに版を持たせる）
// キーの版（DATA_V）は設定・名前・記録の形の版（互換番号を上げても設定や記録は消えない）。
// 遊びかけの作戦の保存（「続きから」）は 0.1.12 でなくした（前の版の 'run' は起動のときに捨てる。main.js）

export const DATA_V = 1;
const PREFIX = 'hardentry.v' + DATA_V + '.';

// T02: 旧設定と引き継ぎコードの両方から、廃止した速度補正だけを除く。
function withoutFineAim(key, val) {
  if (key !== 'settings' || val?.fineAim === undefined) return val;
  const { fineAim, ...rest } = val;
  return rest;
}

export function load(key, def = null) {
  try {
    const s = localStorage.getItem(PREFIX + key);
    if (s == null) return def;
    const val = JSON.parse(s);
    const clean = withoutFineAim(key, val);
    if (clean !== val) save(key, clean);
    return clean;
  } catch (e) { return def; }
}
export function save(key, val) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(withoutFineAim(key, val))); return true; } catch (e) { return false; }
}
export function remove(key) { try { localStorage.removeItem(PREFIX + key); } catch (e) { /* なし */ } }
// 古い版のセーブを捨てる
export function purgeOld() {
  try {
    const del = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('hardentry.') && !k.startsWith(PREFIX)) del.push(k);
    }
    del.forEach(k => localStorage.removeItem(k));
  } catch (e) { /* なし */ }
}
// 引き継ぎコード（設定・名前・装備・記録）。ホーム画面のアプリは Safari とも Claude とも保存場所が別なので、これで移す
export function exportCode() {
  const o = { v: DATA_V, app: 'HE', settings: load('settings'), profile: load('profile'), records: load('records'), loadouts: load('loadouts') };
  return 'HE1-' + btoa(unescape(encodeURIComponent(JSON.stringify(o))));
}
export function parseCode(code) {
  try {
    let s = String(code).trim();
    if (s.startsWith('HE1-')) s = s.slice(4);
    const o = JSON.parse(decodeURIComponent(escape(atob(s))));
    return o && o.v === DATA_V && o.app === 'HE' ? o : null;
  } catch (e) { return null; }
}
export function importCode(code) {
  try {
    const o = parseCode(code);
    if (!o) return false;
    for (const k of ['settings', 'profile', 'records', 'loadouts']) if (o[k]) save(k, o[k]);
    return true;
  } catch (e) { return false; }
}
