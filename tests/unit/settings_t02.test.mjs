import { test, ok, eq } from '../lib/t.mjs';
import { loadSettings, saveSettings } from '../../src/app/settings.js';
import { exportCode, importCode, parseCode } from '../../src/app/save.js';

const key = 'hardentry.v1.settings';
const kept = {
  sv: 2, sens: 1.2, sensAds: 0.8, sensFire: 0.9, sensZ: { 3: 0.54, 6: 0.28 },
  aimAssist: 'weak', gyro: 'ads', hud: { x: 13 }, vehFov: 95, extra: '保持',
};

function withStorage(fn) {
  const prev = globalThis.localStorage, data = {};
  let writes = 0;
  globalThis.localStorage = {
    getItem: k => data[k] ?? null,
    setItem(k, v) { data[k] = v; writes++; },
  };
  try { fn(data, () => writes); } finally { globalThis.localStorage = prev; }
}

test('T02 旧設定から fineAim だけを一度取り除き、固定感度と他の設定を保つ', () => {
  withStorage((data, writes) => {
    for (const fineAim of ['off', 'weak', 'mid', 'strong', null]) {
      data[key] = JSON.stringify({ ...kept, fineAim });
      const s = loadSettings();
      ok(!('fineAim' in s));
      eq(s.sensZ[3], 0.54);
      eq(s.sensZ[6], 0.28);
      eq(JSON.parse(data[key]), kept);
      const n = writes();
      loadSettings();
      eq(writes(), n, '移行済みなら再保存しない');
    }
    const old = { ...kept, fineAim: 'strong' };
    saveSettings(old);
    eq(JSON.parse(data[key]), kept);
    eq(old.fineAim, 'strong', '呼び出し元の値は変更しない');
  });
});

test('T02 旧引き継ぎコードの取り込み・書き出しでは設定の fineAim だけを除く', () => {
  withStorage(data => {
    const settings = { ...kept, fineAim: 'mid' }, profile = { name: 'テスト' };
    const code = 'HE1-' + btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, app: 'HE', settings, profile }))));
    ok(importCode(code));
    eq(JSON.parse(data[key]), kept);
    data[key] = JSON.stringify(settings);
    const out = parseCode(exportCode());
    eq(out.settings, kept);
    eq(out.profile, profile);
  });
});

test('T02 書き込み不可でも旧設定から固定感度を読み込める', () => {
  withStorage(data => {
    data[key] = JSON.stringify({ ...kept, fineAim: 'strong' });
    globalThis.localStorage.setItem = () => { throw new Error('quota'); };
    const s = loadSettings();
    eq(s.sensZ[6], 0.28);
    ok(!('fineAim' in s));
  });
});
