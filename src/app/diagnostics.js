// T10: ページ内だけで保持する。タイマー、保存領域、通信、画面の復帰処理は使わない。
import { VERSION, COMPAT } from '../engine/data/version.js';

const GAP_MS = 2500;
const INPUT_MS = 1500;
function append(list, value, limit) {
  if (list.length >= limit) list.shift();
  list.push(value);
}

export class Diagnostics {
  constructor(app) {
    this.app = app;
    this.build = { version: VERSION, compat: COMPAT, hash: globalThis.__BUILD?.hash ?? null };
    this.records = [];
    this.visibility = [];
    this.phase = 'boot';
    this.resetScene();
  }

  resetScene() {
    this.updatedAt = this.drawnAt = this.sample = this.lastError = null;
    this.lastPress = this.lastTake = null;
    this.interrupt();
  }

  interrupt() {
    this.pending = null;
    this.previous = this.fpsStart = this.fps = null;
    this.frames = 0;
  }

  visibilityChanged() {
    append(this.visibility, { state: document.visibilityState, ms: performance.now(), utc: new Date().toISOString() }, 8);
    this.interrupt();
  }

  // 受信 → ゲームのハンドラー → take の完了を区別。無操作時間は測らない。
  press(e) {
    if (!e.isTrusted || this.app.mode !== 'game' || !this.app.input.enabled) return;
    this.lastPress = performance.now();
    if (!this.pending) this.pending = { id: e.pointerId, at: this.lastPress, accepted: false, updates: 0 };
  }

  accepted(e) {
    if (this.pending?.id === e.pointerId) this.pending.accepted = true;
  }

  consumed(now) {
    this.lastTake = now;
    if (this.pending?.accepted) this.pending = null;
  }

  begin(now) {
    const a = this.app;
    this.phase = 'frame';
    if (a.mode !== 'game' || a.paused || a.hidden || a.ctxLost) {
      this.interrupt();
      return;
    }
    if (this.previous != null && now - this.previous >= GAP_MS) {
      this.record('loop-gap', { fromMs: this.previous, gapMs: now - this.previous });
    }
    this.previous = now;
    if (this.fpsStart == null) this.fpsStart = now;
    else this.frames++;
    if (now - this.fpsStart >= 1000) {
      this.fps = Math.round(10000 * this.frames / (now - this.fpsStart)) / 10;
      this.fpsStart = now;
      this.frames = 0;
    }
  }

  updated(now) {
    this.updatedAt = now;
    const p = this.pending;
    if (!p || p.reported) return;
    p.updates++;
    if (p.updates >= 3 && now - p.at >= INPUT_MS) {
      p.reported = true;
      this.record('input-stall', { waitMs: now - p.at });
    }
  }

  // 描画関数の正常終了を待つ。通知や Renderer の生成だけでは再描画としない。
  drawn(ms) {
    this.drawnAt = ms;
    if (this.restoredAt == null) return;
    const restoredMs = this.restoredAt;
    this.restoredAt = null;
    this.record('webgl-redrawn', { ms, restoredMs, delayMs: ms - restoredMs });
  }

  finish() {
    this.phase = 'idle';
    this.lastError = null;
    if (this.previous != null && (!this.sample || this.previous - this.sample.ms >= 1000)) {
      this.sample = this.snapshot();
    }
  }

  exception(error, phase = this.phase) {
    const message = String(error?.message ?? error).slice(0, 200);
    const type = phase === 'render' ? 'render-error' : 'frame-error';
    if (this.lastError === type + message) return;
    this.lastError = type + message;
    this.record(type, { phase, message, stack: String(error?.stack ?? '').slice(0, 800) });
  }

  snapshot() {
    const a = this.app, g = a.game, i = a.input, h = a.hud, gl = a.renderer?.gl;
    const p = this.pending;
    let contextLost = null;
    try { contextLost = gl?.isContextLost() ?? null; } catch { /* 復旧中の状態は不明 */ }
    return {
      utc: new Date().toISOString(), ms: performance.now(), mode: a.mode, screen: a.screens?.cur ?? null,
      scene: g?.S?.m?.mode ?? g?.o?.mode ?? null, phase: this.phase, step: g?.S?.t ?? null,
      paused: a.paused, hidden: a.hidden, alive: g?.p?.alive ?? null, intro: g?.intro ?? null,
      updatedAt: this.updatedAt, drawnAt: this.drawnAt, fps: this.fps, fpsLimit: a.settings.fps,
      canvas: [a.canvas.width, a.canvas.height], stage: [a.stage.w, a.stage.h],
      webgl: { lost: a.ctxLost, contextLost },
      input: { enabled: i.enabled, pointers: i.ptr.size, held: i.hold.size, queue: i.edges.length,
        lastPress: this.lastPress, lastTake: this.lastTake, diag: { ...i.diag },
        pending: p ? { at: p.at, accepted: p.accepted, updates: p.updates } : null },
      hud: { visible: !!h.on, deploy: !!h.deployOn, fade: Number(a.fadeEl.style.opacity || 0) },
      audio: { state: a.audio.ctx?.state ?? 'uninitialized', suspended: !!a.audio.suspended },
    };
  }

  record(type, detail) {
    append(this.records, { ...this.build, type, detail, before: this.sample, state: this.snapshot(),
      visibility: this.visibility.slice() }, 16);
  }

  report() {
    return { ...this.build, current: this.snapshot(), sample: this.sample,
      visibility: this.visibility.slice(), records: this.records.slice() };
  }
}
