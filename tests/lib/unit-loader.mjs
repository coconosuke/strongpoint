// 単体試験からの直接 import だけを計数用の再エクスポートに通す。
// エンジン自身・ビルド・他の試験は通常のモジュール解決を使う。
const unit = new URL('../unit/', import.meta.url).href;
const engine = new URL('../../src/engine/engine.js', import.meta.url).href;
export async function resolve(specifier, context, nextResolve) {
  const result = await nextResolve(specifier, context);
  if (context.parentURL?.startsWith(unit) && result.url === engine) {
    return nextResolve(new URL('./unit-engine.mjs', import.meta.url).href, context);
  }
  return result;
}
