import { FIXED_DT, MAX_FRAME_DT } from './constants.js';

export class FixedLoop {
  constructor({
    onPollInput = null,
    onFixedTick = null,
    onRender = null,
    fixedDt = FIXED_DT,
    maxFrameDt = MAX_FRAME_DT,
  } = {}) {
    this._onPollInput = onPollInput;
    this._onFixedTick = onFixedTick;
    this._onRender = onRender;
    this.fixedDt = fixedDt;
    this.maxFrameDt = maxFrameDt;

    this._running = false;
    this._rafId = null;
    this._lastMs = 0;
    this._accumulator = 0;
    this._hitstopFrames = 0;
    this._fps = 60;
    this._frameCount = 0;
    this._fpsTimerMs = 0;

    this._boundFrame = this._onAnimationFrame.bind(this);
  }

  requestHitstop(frames) {
    const count = Math.max(0, Math.floor(frames || 0));
    if (count > this._hitstopFrames) {
      this._hitstopFrames = count;
    }
  }

  getHitstopFrames() {
    return this._hitstopFrames;
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._accumulator = 0;
    this._lastMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._fpsTimerMs = this._lastMs;
    this._frameCount = 0;
    if (typeof requestAnimationFrame === 'function') {
      this._rafId = requestAnimationFrame(this._boundFrame);
    }
  }

  stop() {
    this._running = false;
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
    }
    this._rafId = null;
  }

  /**
   * Deterministic single step for headless/QA tests.
   * Always runs onPollInput() BEFORE checking/decrementing hitstopFrames.
   */
  stepOnce(dt = this.fixedDt) {
    if (this._onPollInput) {
      this._onPollInput();
    }

    if (this._hitstopFrames > 0) {
      this._hitstopFrames -= 1;
    } else if (this._onFixedTick) {
      this._onFixedTick(dt);
    }

    if (this._onRender) {
      this._onRender(0, dt);
    }
  }

  getFps() {
    return this._fps;
  }

  isRunning() {
    return this._running;
  }

  _runSingleTick(dt) {
    if (this._onPollInput) {
      this._onPollInput();
    }
    if (this._hitstopFrames > 0) {
      this._hitstopFrames -= 1;
      return;
    }
    if (this._onFixedTick) {
      this._onFixedTick(dt);
    }
  }

  _onAnimationFrame(nowMs) {
    if (!this._running) return;

    const rawDt = Math.min(Math.max((nowMs - this._lastMs) / 1000, 0), this.maxFrameDt);
    this._lastMs = nowMs;

    this._frameCount += 1;
    const elapsedFps = nowMs - this._fpsTimerMs;
    if (elapsedFps >= 500) {
      this._fps = Math.round((this._frameCount * 1000) / elapsedFps);
      this._frameCount = 0;
      this._fpsTimerMs = nowMs;
    }

    this._accumulator += rawDt;
    while (this._accumulator >= this.fixedDt) {
      this._runSingleTick(this.fixedDt);
      this._accumulator -= this.fixedDt;
    }

    const alpha = this._accumulator / this.fixedDt;
    if (this._onRender) {
      this._onRender(alpha, rawDt);
    }

    if (this._running && typeof requestAnimationFrame === 'function') {
      this._rafId = requestAnimationFrame(this._boundFrame);
    }
  }
}
