// HUD編集の入出力。全データ引き継ぎや設定の一括適用処理を通さない。
import { onTap } from './input.js';
import { copyText } from './widgets.js';
import { exportHud, prepareHud, HUD_FORMAT, HUD_LIMIT } from './hudcode.js';
import { checkScreen } from './hudbounds.js';

const profile = { inf: '歩兵', 'g.d': '地上・運転', 'g.p': '地上・同乗' };
const link = { inf: '歩兵と同期', all: '乗り物で同期', self: 'この組だけ' };

function review(plan, nameOf) {
  const { game, version, rows, counts } = plan;
  const conversion = version === HUD_FORMAT ? '変換なし' : version === 1 ? '車外の座席図は現在の配置を維持' : '投げ物のIDを更新、旧字幕を除外、キルログと車外の座席図は現在の配置を維持';
  const lines = ['v' + game + ' ・ 形式' + version + '（' + conversion + '）',
    '配置' + rows.length + '件を置き換えて保存します。操作設定は変わりません。',
    Object.keys(link).map(k => link[k] + ' ' + counts[k]).join(' ／ ')];
  for (const p of ['g.d','g.p']) {
    lines.push('', profile[p]);
    for (const [group,id,ref] of rows) if (group === p) lines.push(nameOf(id) + '　' + link[ref]);
  }
  return lines.join('\n');
}

export function shareLayout(hud, settings, writing, save, refresh, nameOf) {
  const panel = document.createElement('dialog');
  panel.className = 'tm-panel hud-share';
  panel.setAttribute('aria-labelledby','hud-share-title');
  panel.innerHTML = `<div id="hud-share-title" class="tm-title"></div>
    <p class="tm-note"></p>
    <textarea rows="3" aria-label="HUD配置コード" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
    <div class="tm-err" role="alert"></div>
    <div class="tm-row"><button class="btn ghost tm-cancel">取消</button><button class="btn primary tm-ok">内容を確認</button></div>`;
  const q = s => panel.querySelector(s);
  const input = q('textarea'), err = q('.tm-err'), note = q('.tm-note'), ok = q('.tm-ok'), cancel = q('.tm-cancel');
  q('.tm-title').textContent = writing ? 'HUD配置のコピー' : 'HUD配置の読み込み';
  input.readOnly = writing;
  input.maxLength = HUD_LIMIT + 1; // 長すぎる貼り付けを有効な長さに切り詰めない
  panel.onclose = () => panel.remove();
  onTap(cancel, () => panel.close());
  document.body.appendChild(panel);
  panel.showModal();

  if (writing) {
    cancel.textContent = '閉じる';
    ok.hidden = true;
    try {
      input.value = exportHud(settings);
      note.textContent = '共有するのは位置・大きさ・濃さ・同期関係だけです。';
      copyText(input.value).then(copied => {
        if (!panel.open) return;
        note.textContent = copied ? '配置コードをコピーしました。' : '下のコードを選択して手動でコピーしてください。';
        if (!copied) { input.focus(); input.select(); }
      });
    } catch (e) { err.textContent = e.message; }
    return;
  }

  note.textContent = '配置コードを貼り付けてください。全データ引き継ぎ用のコードは使えません。';
  let checked = null;
  onTap(ok, () => {
    if (!panel.open) return;
    err.textContent = '';
    try {
      // 確認後に端末の向きが変わっても、保存する直前の画面で再検査する。
      const plan = prepareHud(checked ?? input.value, settings);
      checkScreen(hud, plan.next, plan.version);
      if (checked === null) {
        note.textContent = review(plan, nameOf);
        checked = input.value;
        input.hidden = true;
        ok.textContent = '一括適用';
        cancel.focus();
        return;
      }
      if (!save(plan.next)) throw new Error('保存できませんでした');
      settings.hud = plan.next.hud;
      settings.hudVeh = plan.next.hudVeh;
      panel.close();
      refresh();
    } catch (e) { err.textContent = e.message; }
  });
}
