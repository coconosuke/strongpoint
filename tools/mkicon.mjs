// STRONGPOINT のアイコンを作る: src/ui/brand.js の iconSvg を Chromium で絵にして src/assets/icon-*.png へ。
//  使い方: node tools/mkicon.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconSvg } from '../src/ui/brand.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import { chromium } from 'playwright';
const br = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
try {
  const page = await br.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });
  for (const [S, mk, nm] of [[180, false, 'icon-180'], [192, false, 'icon-192'], [512, false, 'icon-512'], [512, true, 'icon-512-maskable']]) {
    await page.setViewportSize({ width: S, height: S });
    await page.setContent(`<html><body style="margin:0;background:#000">${iconSvg(S, mk)}</body></html>`);
    await page.screenshot({ path: path.join(root, 'src/assets', nm + '.png'), clip: { x: 0, y: 0, width: S, height: S } });
  }
  console.log('ok');
} finally { await br.close(); }
