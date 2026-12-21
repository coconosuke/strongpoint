// タッチの見回しの取り出し（11-19 23:27 の要望: エイム・カメラの緻密さ・正確さ・なめらかさ）
// 指の位置を時刻つきで記録し、こまごとに「今より D だけ前」の指の位置を前後の記録から直線で求め、前のこまとの差を出す。
//  D は指の位置が届く間隔より短く、こまの直前に届く端末では数 ms。遅れは D だけで、指を止めるとぴたりと止まる
//  （前のやり方: 届いた量を 20〜50ms の「ならし」で少しずつ足していたので、遅れが大きく、止めた後も尾を引いていた）
const TIMING_MARGIN = 0.25; // ms。こまごとの遅れ調整と周期差の判定に使う幅
export class LookResampler {
  constructor() { this.pts = []; this.cx = 0; this.cy = 0; this.ox = 0; this.oy = 0; this.iv = 16.7; this.age = 0; this.peak = 0; }
  // 指が動いた（dx, dy は画面の上の画素。t は出来事の時刻 ms）
  add(dx, dy, t, start) {
    const P = this.pts, last = P[P.length - 1];
    if (last && t < last.t) t = last.t;
    // 新しい指の区間を前の指とつながない。他の指が既に動いていればその履歴を優先する。
    // 累積量と取り出し済みの量はそのまま。前の区間の残りも次の take で一度だけ渡る。
    if (!last || t - last.t > 50 || (start != null && start >= last.t)) {
      this.age = this.peak = 0;
      // 静止を挟んだ接触でも、直前の入力が描画より遅いときは補間を続ける。
      // 静止までを1周期と数えず、接触前の変位は加えない。
      this.firstTouchMove = start != null;
      if (this.firstTouchMove && start < this.prevTime && this.prevTime < t) {
        const elapsed = t - start;
        if (elapsed <= 17 || this.iv > this.frameMs + TIMING_MARGIN) {
          this.iv = Math.min(elapsed <= 17 ? elapsed : this.iv, 1000 / 60);
          this.age = Math.max(0, this.iv - (t - this.prevTime));
          this.peak = this.prevTime;
        }
      }
      const from = Math.max(start ?? -Infinity, t - Math.min(this.iv, 17));
      if (from < t && (!last || last.t < from)) P.push({ t: from, x: this.cx, y: this.cy });
    } else if (t > last.t) {
      // 当て直しで入力周期も変わる場合、第2点で初めて実測できる。
      // 速くなった場合は未反映の時間の割合を新周期に移し、2点目も半分になるのを防ぐ。
      // 遅くなった場合は、初回を取り出し済みなら直前の描画を補間に使う。
      const gap = t - last.t, phase = this.prevTime - last.t;
      const measured = this.firstTouchMove && phase >= 0 && phase < gap && gap <= 17;
      if (measured && gap + TIMING_MARGIN < this.iv && this.age > phase) {
        this.age = phase + (this.age - phase) * gap / this.iv;
        this.iv = gap;
        this.peak = this.prevTime;
      } else if (measured && gap > this.frameMs + TIMING_MARGIN && this.cx === this.ox && this.cy === this.oy) {
        this.iv = gap;
        this.age = phase;
        this.peak = this.prevTime;
      } else this.iv += (gap - this.iv) * 0.2;
      this.firstTouchMove = false;
    }
    this.cx += dx; this.cy += dy;
    if (last && t === last.t && P.length) { const q = P[P.length - 1]; q.x = this.cx; q.y = this.cy; }
    else P.push({ t, x: this.cx, y: this.cy });
    if (P.length > 32) P.splice(0, P.length - 32);
  }
  // 最後の見回し指が離れたら補間区間を閉じる。未反映の実変位は次の描画で一度だけ渡す。
  finish() {
    // 最終の移動と解除が一緒に届いた場合、初回の取り出しまで通常の補間を保つ。
    // 例: 60Hz入力・120Hz描画で最後の移動だけ2倍にしない。
    if (!this.pts.length || !(this.prevTime >= this.pts.at(-1).t)) return;
    this.pts.length = 0;
    this.age = this.peak = 0;
  }
  // こまの時刻 now（ms）で、前のこまからの動きを取り出す
  take(now) {
    const P = this.pts;
    this.frameMs = this.prevTime == null ? Infinity : now - this.prevTime;
    this.prevTime = now;
    if (!P.length) {
      const rest = this.pending();
      this.ox = this.cx; this.oy = this.cy;
      return rest;
    }
    const last = P[P.length - 1];
    // 初動は実際に届いた時刻から始める。入力間隔を過ぎた古い点は遅れの推定に使わない。
    // 連続入力中は間隔の揺れで毎こま補間時刻が動かないよう、直近の山を50ms保つ。
    const a = now - last.t;
    if (a < this.iv) {
      if (a >= this.age) { this.age = a; this.peak = now; }
      else if (now - this.peak > 50) this.age = Math.max(a, this.age - TIMING_MARGIN);
    }
    const D = Math.min(22, this.iv, this.age);
    const T = now - D;
    let x, y;
    if (T >= last.t) { x = last.x; y = last.y; }
    else if (T <= P[0].t) { x = P[0].x; y = P[0].y; }
    else {
      let i = P.length - 1; while (i > 0 && P[i - 1].t > T) i--;
      const a = P[i - 1], b = P[i], f = (T - a.t) / Math.max(1e-6, b.t - a.t);
      x = a.x + (b.x - a.x) * f; y = a.y + (b.y - a.y) * f;
    }
    // 取り出したのより前の古い記録は捨てる（直線で求めるのに1つ前は残す）
    while (P.length > 2 && P[1].t <= T) P.shift();
    const dx = x - this.ox, dy = y - this.oy;
    this.ox = x; this.oy = y;
    return [dx, dy];
  }
  // 残り（まだ取り出していない動き）
  pending() { return [this.cx - this.ox, this.cy - this.oy]; }
}
