import { DEFLECT_CONFIG } from '../core/constants.js';

/**
 * Pure 60Hz Sekiro deflect window & anti-spam narrowing system.
 * Zero Three.js / zero DOM imports.
 *
 * Anti-spam sequence: [12, 6, 4, 2, 0] frames.
 * - Successful deflect resets spamCount = 0 immediately for rhythmic flurries.
 * - Spam count decays back to 0 after 30 frames (500ms) without guard presses.
 * - Successful deflect opens a 12-frame counter-slash bonus window.
 */
export class DeflectSystem {
  constructor() {
    this._deflectWindow = 0;
    this._spamCount = 0;
    this._spamDecayTimer = 0;
    this._counterSlashTimer = 0;
  }

  onGuardPressed() {
    const windows = DEFLECT_CONFIG.antiSpamWindows;
    const maxSpam = windows.length - 1;
    const idx = Math.min(this._spamCount, maxSpam);

    this._deflectWindow = windows[idx];
    this._spamCount = Math.min(this._spamCount + 1, maxSpam);
    this._spamDecayTimer = DEFLECT_CONFIG.spamDecayFrames;

    return this._deflectWindow;
  }

  onGuardReleased() {
    // Clear active deflect window, but preserve _spamCount & _spamDecayTimer
    // so rapid re-tapping narrows subsequent deflect windows.
    this._deflectWindow = 0;
  }

  onDeflectSuccess() {
    this._spamCount = 0;
    this._spamDecayTimer = 0;
    this._counterSlashTimer = DEFLECT_CONFIG.counterSlashWindowFrames;
  }

  tick() {
    if (this._deflectWindow > 0) {
      this._deflectWindow -= 1;
    }

    if (this._counterSlashTimer > 0) {
      this._counterSlashTimer -= 1;
    }

    if (this._spamDecayTimer > 0) {
      this._spamDecayTimer -= 1;
      if (this._spamDecayTimer === 0) {
        this._spamCount = 0;
      }
    }
  }

  isDeflectActive() {
    return this._deflectWindow > 0;
  }

  getActiveWindowFrames() {
    return this._deflectWindow;
  }

  getSpamCount() {
    return this._spamCount;
  }

  hasCounterSlashBonus() {
    return this._counterSlashTimer > 0;
  }

  reset() {
    this._deflectWindow = 0;
    this._spamCount = 0;
    this._spamDecayTimer = 0;
    this._counterSlashTimer = 0;
  }
}
