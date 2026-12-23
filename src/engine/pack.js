// 状態（関数を含まないデータ）を、JSON にそのまま書ける形にして、元に戻す（T82 の前半）。
// JSON だけで書くと、次の物が別の物になって、戻した後の試合が元とずれる:
//  - 同じ入れ物を 2 か所から指している所（ボットの道 ai.path と ai.prog.P など）→ 別々の写しになる
//  - Map・Set → 空になる / -0 → 0 / 無限大・NaN → null / 何も入っていない配列の穴
// 印のついた入れ物 { '~': 種類, ... } で書き分ける。順番（キー・Map の並び）は元のまま。
const T = '~';

// skip: 保存しない名前 → 戻した時に入れておく値（名前は残して、人の物の形をそろえる。形がばらばらだとエンジン全体が遅くなる）
export function pack(root, skip = null) {
  // 2 か所以上から指されている入れ物を探す
  const seen = new Set(), multi = new Set();
  const look = (v) => {
    if (!v || typeof v !== 'object') return;
    if (seen.has(v)) { multi.add(v); return; }
    seen.add(v);
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) look(v[i]); return; }
    if (v instanceof Map) { for (const [k, x] of v) { look(k); look(x); } return; }
    if (v instanceof Set) { for (const x of v) look(x); return; }
    if (ArrayBuffer.isView(v)) return;
    for (const k in v) if (!skip || !(k in skip)) look(v[k]);
  };
  look(root);
  const ids = new Map();
  const out = (v) => {
    if (v === null) return null;
    switch (typeof v) {
      case 'number': return Number.isFinite(v) ? (v === 0 && 1 / v < 0 ? { [T]: '-0' } : v) : { [T]: String(v) };
      case 'string': case 'boolean': return v;
      case 'undefined': return { [T]: 'u' };
      case 'object': break;
      default: throw new Error('保存できない値: ' + typeof v);
    }
    if (!multi.has(v)) return body(v);
    if (ids.has(v)) return { [T]: 'r', i: ids.get(v) };
    const i = ids.size; ids.set(v, i);
    return { [T]: 'd', i, v: body(v) };
  };
  const body = (v) => {
    if (Array.isArray(v)) { const L = new Array(v.length); for (let i = 0; i < v.length; i++) L[i] = out(v[i]); return L; }
    if (v instanceof Map) return { [T]: 'M', v: [...v].map(([k, x]) => [out(k), out(x)]) };
    if (v instanceof Set) return { [T]: 'S', v: [...v].map(out) };
    if (ArrayBuffer.isView(v)) return { [T]: 'A', t: v.constructor.name, v: Array.from(v, out) };
    const o = {};
    for (const k in v) o[k] = skip && k in skip ? skip[k] : out(v[k]);
    return o;
  };
  return out(root);
}

const ARR = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };
export function unpack(root) {
  const refs = [];
  const get = (x) => {
    if (x === null || typeof x !== 'object') return x;
    if (!Array.isArray(x)) switch (x[T]) {
      case undefined: break;
      case '-0': return -0;
      case 'NaN': return NaN;
      case 'Infinity': return Infinity;
      case '-Infinity': return -Infinity;
      case 'u': return undefined;
      case 'r': if (!(x.i in refs)) throw new Error('壊れた保存: 指す先がない'); return refs[x.i];
      case 'd': { const v = make(x.v); refs[x.i] = v; return fill(v, x.v); }
    }
    return fill(make(x), x);
  };
  // 先に空の入れ物を作ってから中身を入れる（自分を指す入れ物も戻せる）
  const make = (x) => {
    if (Array.isArray(x)) return new Array(x.length);
    switch (x[T]) {
      case undefined: return {};
      case 'M': return new Map();
      case 'S': return new Set();
      case 'A': { const A = ARR[x.t]; if (!A) throw new Error('壊れた保存: ' + x.t); return new A(x.v.length); }
      default: throw new Error('壊れた保存: ' + x[T]);
    }
  };
  const fill = (v, x) => {
    if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) v[i] = get(x[i]); return v; }
    switch (x[T]) {
      case 'M': for (const [k, y] of x.v) v.set(get(k), get(y)); return v;
      case 'S': for (const y of x.v) v.add(get(y)); return v;
      case 'A': for (let i = 0; i < x.v.length; i++) v[i] = get(x.v[i]); return v;
    }
    for (const k in x) v[k] = get(x[k]);
    return v;
  };
  return get(root);
}
