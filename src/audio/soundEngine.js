import { EVENTS } from '../core/eventBus.js';

const STEEL_MODES = Object.freeze([1.0, 2.76, 5.4, 8.92]);

function getAudioContextClass() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

/**
 * Zero-asset procedural Web Audio API synthesizer for Sekiro-style combat & foley.
 * Safe no-op in headless/non-browser environments.
 */
export class SoundEngine {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._compressor = null;
    this._noiseBuffer = null;
    this._muted = false;
    this._unsubscribers = [];
    this._softClipCurve = null;
  }

  init() {
    if (this._ctx) return true;
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 12;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = this._muted ? 0 : 0.85;

      compressor.connect(master);
      master.connect(ctx.destination);

      this._ctx = ctx;
      this._compressor = compressor;
      this._masterGain = master;
      this._noiseBuffer = this._createNoiseBuffer(ctx, 1.5);
      this._softClipCurve = this._createTanhCurve(256, 2.4);
      return true;
    } catch {
      return false;
    }
  }

  resume() {
    if (!this._ctx) {
      this.init();
    }
    if (this._ctx && this._ctx.state === 'suspended') {
      try {
        const res = this._ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore autoplay rejection before user gesture.
      }
    }
  }

  bindEvents(eventBus) {
    this._clearBindings();
    if (!eventBus || typeof eventBus.on !== 'function') {
      return () => {};
    }

    const add = (event, handler) => {
      const unsub = eventBus.on(event, handler);
      if (typeof unsub === 'function') {
        this._unsubscribers.push(unsub);
      }
    };

    add(EVENTS.COMBAT_DEFLECT, (payload) => {
      this.playDeflect(payload?.isPerfect ? 1.15 : 1.0);
    });
    add(EVENTS.COMBAT_BLOCK, () => {
      this.playBlock(1.0);
    });
    add(EVENTS.COMBAT_HIT, (payload) => {
      const intensity = payload?.damage ? Math.min(1.3, 0.75 + payload.damage / 60) : 1.0;
      this.playHit(intensity);
    });
    add(EVENTS.COMBAT_PERILOUS, () => {
      this.playPerilous();
    });
    add(EVENTS.COMBAT_DEATHBLOW, (payload) => {
      if (payload?.isStealth) this.playBackstab();
      else this.playDeathblow();
    });
    add(EVENTS.COMBAT_MIKIRI, () => {
      this.playMikiri();
    });
    add(EVENTS.COMBAT_HEAD_STOMP, () => {
      this.playHeadStomp();
    });
    add(EVENTS.STEALTH_ALERT, () => {
      this.playStealthAlert();
    });
    add(EVENTS.ACTOR_FOOTSTEP, (payload) => {
      this.playFootstep(payload?.surface || 'stone', payload?.stance || 'walk');
    });
    add(EVENTS.ACTOR_SWING, (payload) => {
      this.playSwing(Boolean(payload?.heavy));
    });
    add(EVENTS.PLAYER_HEAL, () => {
      this.playHeal();
    });
    add(EVENTS.PLAYER_RESURRECT, () => {
      this.playResurrect();
    });

    return () => this._clearBindings();
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this._masterGain && this._ctx) {
      this._masterGain.gain.setTargetAtTime(this._muted ? 0 : 0.85, this._ctx.currentTime, 0.015);
    }
  }

  isMuted() {
    return this._muted;
  }

  /**
   * Crisp resonant Sekiro Deflect clang:
   * - 35ms HP noise impact transient (1800 Hz)
   * - Low sine body thump (160 -> 55 Hz)
   * - 4 modal steel sine carriers [1.0, 2.76, 5.40, 8.92] * (580-660 Hz ±5% jitter)
   *   with triangle FM shimmer (1.414x) and high-Q bandpass (Q = 28)
   */
  playDeflect(intensity = 1) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;
    const gainScale = Math.max(0.25, Math.min(1.5, intensity));

    // 1. 35ms high-pass noise transient
    const transient = this._createNoiseSource(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1800, t);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.42 * gainScale, t);
    tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    transient.connect(hp);
    hp.connect(tGain);
    tGain.connect(this._compressor);
    transient.start(t);
    transient.stop(t + 0.045);

    // 2. Crisp low sine thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(160, t);
    thump.frequency.exponentialRampToValueAtTime(55, t + 0.06);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.35 * gainScale, t);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    thump.connect(thumpGain);
    thumpGain.connect(this._compressor);
    thump.start(t);
    thump.stop(t + 0.085);

    // 3. Modal steel body with triangle FM shimmer & high-Q bandpass
    const jitter = 0.95 + Math.random() * 0.1; // ±5% jitter
    const baseFreq = (580 + Math.random() * 80) * jitter;

    STEEL_MODES.forEach((ratio, i) => {
      const freq = baseFreq * ratio;
      if (freq > ctx.sampleRate * 0.45) return;

      const decay = 0.75 / (i + 1);
      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, t);

      // Triangle FM modulator at 1.414x carrier freq
      const mod = ctx.createOscillator();
      mod.type = 'triangle';
      mod.frequency.setValueAtTime(freq * 1.414, t);
      const modGain = ctx.createGain();
      const fmDepth = freq * (0.28 / (i + 1));
      modGain.gain.setValueAtTime(fmDepth, t);
      modGain.gain.exponentialRampToValueAtTime(0.01, t + 0.18);
      mod.connect(modGain);
      modGain.connect(carrier.frequency);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq, t);
      bp.Q.setValueAtTime(28, t);

      const modeGain = ctx.createGain();
      const amp = (0.36 / (1 + i * 0.65)) * gainScale;
      modeGain.gain.setValueAtTime(amp, t);
      modeGain.gain.exponentialRampToValueAtTime(0.0008, t + decay);

      carrier.connect(bp);
      bp.connect(modeGain);
      modeGain.connect(this._compressor);

      mod.start(t);
      carrier.start(t);
      mod.stop(t + Math.max(0.2, decay));
      carrier.stop(t + decay + 0.03);
    });
  }

  /**
   * Dull standard Block / Guard thud: 240 Hz core, LP 1400 Hz, Q = 6, 110 -> 40 Hz thump.
   */
  playBlock(intensity = 1) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;
    const gainScale = Math.max(0.25, Math.min(1.4, intensity));

    // Low damped absorption thump
    const thump = ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(110, t);
    thump.frequency.exponentialRampToValueAtTime(40, t + 0.14);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.5 * gainScale, t);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    thump.connect(thumpGain);
    thumpGain.connect(this._compressor);
    thump.start(t);
    thump.stop(t + 0.18);

    // Dull 240 Hz metallic knock
    const knock = ctx.createOscillator();
    knock.type = 'sine';
    knock.frequency.setValueAtTime(240 * (0.95 + Math.random() * 0.1), t);
    knock.frequency.exponentialRampToValueAtTime(165, t + 0.14);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, t);
    lp.Q.setValueAtTime(6, t);

    const kGain = ctx.createGain();
    kGain.gain.setValueAtTime(0.32 * gainScale, t);
    kGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    knock.connect(lp);
    lp.connect(kGain);
    kGain.connect(this._compressor);
    knock.start(t);
    knock.stop(t + 0.2);

    // Short muted noise scrape
    const noise = this._createNoiseSource(ctx);
    const nLp = ctx.createBiquadFilter();
    nLp.type = 'lowpass';
    nLp.frequency.setValueAtTime(1400, t);
    nLp.Q.setValueAtTime(6, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.24 * gainScale, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    noise.connect(nLp);
    nLp.connect(nGain);
    nGain.connect(this._compressor);
    noise.start(t);
    noise.stop(t + 0.09);
  }

  /**
   * Flesh hit slash: swept BP noise (2800 -> 650 Hz) + 140 -> 45 Hz sine impact.
   */
  playHit(intensity = 1) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;
    const gainScale = Math.max(0.25, Math.min(1.5, intensity));

    const noise = this._createNoiseSource(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, t);
    bp.frequency.exponentialRampToValueAtTime(650, t + 0.12);
    bp.Q.setValueAtTime(2.2, t);

    const shaper = ctx.createWaveShaper();
    if (this._softClipCurve) shaper.curve = this._softClipCurve;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.36 * gainScale, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);

    noise.connect(bp);
    bp.connect(shaper);
    shaper.connect(nGain);
    nGain.connect(this._compressor);
    noise.start(t);
    noise.stop(t + 0.14);

    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(140, t);
    body.frequency.exponentialRampToValueAtTime(45, t + 0.09);
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.45 * gainScale, t);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    body.connect(bGain);
    bGain.connect(this._compressor);
    body.start(t);
    body.stop(t + 0.12);
  }

  /**
   * Perilous (危) warning chime:
   * Dissonant D3 (146.8 Hz) + Eb3 (155.5 Hz) swell + metallic gong (880 + 1245 Hz).
   */
  playPerilous() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(1600, t + 0.28);
    bp.Q.setValueAtTime(2.5, t);

    const swellGain = ctx.createGain();
    swellGain.gain.setValueAtTime(0.001, t);
    swellGain.gain.linearRampToValueAtTime(0.34, t + 0.055);
    swellGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);

    bp.connect(swellGain);
    swellGain.connect(this._compressor);

    [146.8, 155.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.connect(bp);
      osc.start(t);
      osc.stop(t + 0.68);
    });

    // Crisp metallic gong transient
    [880, 1245].forEach((freq, i) => {
      const gong = ctx.createOscillator();
      gong.type = 'sine';
      gong.frequency.setValueAtTime(freq, t);
      const gGain = ctx.createGain();
      gGain.gain.setValueAtTime(i === 0 ? 0.24 : 0.18, t);
      gGain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      gong.connect(gGain);
      gGain.connect(this._compressor);
      gong.start(t);
      gong.stop(t + 0.55);
    });
  }

  /**
   * Deathblow impact: sub-bass drop (95 -> 24 Hz) + delayed tearing-steel HP sweep + gong tail.
   */
  playDeathblow() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;

    // 1. Sub-bass drop with soft tanh saturation
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(95, t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.55);

    const shaper = ctx.createWaveShaper();
    if (this._softClipCurve) shaper.curve = this._softClipCurve;

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.65, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);

    sub.connect(shaper);
    shaper.connect(subGain);
    subGain.connect(this._compressor);
    sub.start(t);
    sub.stop(t + 0.65);

    // 2. Delayed (80ms) tearing-steel highpass noise sweep (3200 -> 900 Hz)
    const tearStart = t + 0.08;
    const noise = this._createNoiseSource(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3200, tearStart);
    hp.frequency.exponentialRampToValueAtTime(900, tearStart + 0.32);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.001, tearStart);
    tGain.gain.linearRampToValueAtTime(0.32, tearStart + 0.02);
    tGain.gain.exponentialRampToValueAtTime(0.001, tearStart + 0.36);

    noise.connect(hp);
    hp.connect(tGain);
    tGain.connect(this._compressor);
    noise.start(tearStart);
    noise.stop(tearStart + 0.38);

    // 3. Low resonant gong tail
    [132, 198, 274].forEach((freq, i) => {
      const gong = ctx.createOscillator();
      gong.type = 'sine';
      gong.frequency.setValueAtTime(freq, t);
      const gGain = ctx.createGain();
      gGain.gain.setValueAtTime(0.22 / (i + 1), t);
      gGain.gain.exponentialRampToValueAtTime(0.0008, t + 1.15);
      gong.connect(gGain);
      gGain.connect(this._compressor);
      gong.start(t);
      gong.stop(t + 1.2);
    });
  }

  /**
   * Surface-aware footstep foley scaled by stance (crouch / walk / sprint).
   */
  playFootstep(surface = 'stone', stance = 'walk') {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;
    const stanceGain = stance === 'crouch' ? 0.18 : stance === 'sprint' ? 0.85 : 0.45;

    if (surface === 'grass') {
      const rustle = this._createNoiseSource(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 + (Math.random() - 0.5) * 300, t);
      bp.Q.setValueAtTime(1.2, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18 * stanceGain, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      rustle.connect(bp);
      bp.connect(g);
      g.connect(this._compressor);
      rustle.start(t);
      rustle.stop(t + 0.095);
      return;
    }

    // Stone / wood crisp tap
    const tap = this._createNoiseSource(ctx);
    const bp = ctx.createBiquadFilter();
    const baseFreq = surface === 'wood' ? 520 + Math.random() * 220 : 900 + Math.random() * 500;
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(baseFreq, t);
    bp.Q.setValueAtTime(3.0, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24 * stanceGain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);

    tap.connect(bp);
    bp.connect(g);
    g.connect(this._compressor);
    tap.start(t);
    tap.stop(t + 0.04);

    // Subtle heel click
    const click = ctx.createOscillator();
    click.type = 'sine';
    click.frequency.setValueAtTime(surface === 'wood' ? 140 : 180, t);
    click.frequency.exponentialRampToValueAtTime(70, t + 0.022);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.16 * stanceGain, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    click.connect(cGain);
    cGain.connect(this._compressor);
    click.start(t);
    click.stop(t + 0.032);
  }

  /**
   * Sword swing air whoosh.
   */
  playSwing(heavy = false) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;
    const dur = heavy ? 0.28 : 0.16;
    const startFreq = heavy ? 1150 : 1950;
    const endFreq = heavy ? 280 : 480;

    const noise = this._createNoiseSource(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(startFreq, t);
    bp.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    bp.Q.setValueAtTime(heavy ? 1.8 : 2.4, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(heavy ? 0.34 : 0.22, t + dur * 0.28);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this._compressor);
    noise.start(t);
    noise.stop(t + dur + 0.02);
  }

  /**
   * Healing Gourd warm ceramic chime.
   */
  playHeal() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;
    [523.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.04);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t + i * 0.04);
      g.gain.linearRampToValueAtTime(0.16 / (i + 1), t + i * 0.04 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + i * 0.04 + 0.55);
      osc.connect(g);
      g.connect(this._compressor);
      osc.start(t + i * 0.04);
      osc.stop(t + i * 0.04 + 0.6);
    });
  }

  /**
   * Resurrection deep pulse + spirit bell swell.
   */
  playResurrect() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;

    const pulse = ctx.createOscillator();
    pulse.type = 'sine';
    pulse.frequency.setValueAtTime(72, t);
    pulse.frequency.exponentialRampToValueAtTime(128, t + 0.24);
    pulse.frequency.exponentialRampToValueAtTime(38, t + 0.9);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.001, t);
    pGain.gain.linearRampToValueAtTime(0.45, t + 0.08);
    pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    pulse.connect(pGain);
    pGain.connect(this._compressor);
    pulse.start(t);
    pulse.stop(t + 1.0);

    [293.66, 440.0, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t + 0.08);
      g.gain.linearRampToValueAtTime(0.14 / (i + 1), t + 0.24);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.05);
      osc.connect(g);
      g.connect(this._compressor);
      osc.start(t + 0.08);
      osc.stop(t + 1.1);
    });
  }

  /**
   * Mikiri Counter: heavy metallic stomp lock + resonant blade-pin steel ring.
   */
  playMikiri() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;

    // 1. Heavy boot stomp punch
    const punch = ctx.createOscillator();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(180, t);
    punch.frequency.exponentialRampToValueAtTime(48, t + 0.14);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.62, t);
    pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    punch.connect(pGain);
    pGain.connect(this._compressor);
    punch.start(t);
    punch.stop(t + 0.2);

    // 2. Stone/boot lock transient
    const grit = this._createNoiseSource(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1250, t);
    bp.Q.setValueAtTime(2.0, t);
    const gGain = ctx.createGain();
    gGain.gain.setValueAtTime(0.38, t);
    gGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    grit.connect(bp);
    bp.connect(gGain);
    gGain.connect(this._compressor);
    grit.start(t);
    grit.stop(t + 0.1);

    // 3. Resonant steel blade-pin ring
    [690, 1380, 2070].forEach((freq, i) => {
      const ring = ctx.createOscillator();
      ring.type = i === 0 ? 'sine' : 'triangle';
      ring.frequency.setValueAtTime(freq * (0.98 + Math.random() * 0.04), t);
      const rBp = ctx.createBiquadFilter();
      rBp.type = 'bandpass';
      rBp.frequency.setValueAtTime(freq, t);
      rBp.Q.setValueAtTime(22, t);
      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.3 / (i + 1), t);
      rGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.58 / (i + 1));
      ring.connect(rBp);
      rBp.connect(rGain);
      rGain.connect(this._compressor);
      ring.start(t);
      ring.stop(t + 0.62 / (i + 1));
    });
  }

  /**
   * Jump Head Stomp: crisp boot impact + quick upward air vault whoosh.
   */
  playHeadStomp() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;

    // 1. Crisp helmet/shoulder boot thud
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(140, t);
    thud.frequency.exponentialRampToValueAtTime(52, t + 0.11);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.55, t);
    tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    thud.connect(tGain);
    tGain.connect(this._compressor);
    thud.start(t);
    thud.stop(t + 0.16);

    // 2. Crisp short impact tap
    const tap = this._createNoiseSource(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, t);
    const tapGain = ctx.createGain();
    tapGain.gain.setValueAtTime(0.3, t);
    tapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    tap.connect(lp);
    lp.connect(tapGain);
    tapGain.connect(this._compressor);
    tap.start(t);
    tap.stop(t + 0.065);

    // 3. Upward air vault whoosh
    const vault = this._createNoiseSource(ctx);
    const vBp = ctx.createBiquadFilter();
    vBp.type = 'bandpass';
    vBp.frequency.setValueAtTime(420, t + 0.03);
    vBp.frequency.exponentialRampToValueAtTime(1850, t + 0.24);
    vBp.Q.setValueAtTime(2.0, t + 0.03);
    const vGain = ctx.createGain();
    vGain.gain.setValueAtTime(0.001, t + 0.03);
    vGain.gain.linearRampToValueAtTime(0.26, t + 0.09);
    vGain.gain.exponentialRampToValueAtTime(0.001, t + 0.27);
    vault.connect(vBp);
    vBp.connect(vGain);
    vGain.connect(this._compressor);
    vault.start(t + 0.03);
    vault.stop(t + 0.29);
  }

  /**
   * Stealth Alert sting: sharp suspense bowed-string / shamisen dissonance.
   */
  playStealthAlert() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;

    // 1. Sharp shamisen/bowed attack swell (minor-second tension)
    [392.0, 415.3, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 2 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * (i === 1 ? 0.96 : 1.03), t + 0.34);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(i === 2 ? 1800 : 1100, t);
      bp.frequency.exponentialRampToValueAtTime(2400, t + 0.14);
      bp.Q.setValueAtTime(3.2, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22 / (i + 1), t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);

      osc.connect(bp);
      bp.connect(g);
      g.connect(this._compressor);
      osc.start(t);
      osc.stop(t + 0.45);
    });

    // 2. Crisp wood/clack transient
    const clack = this._createNoiseSource(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1600, t);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.24, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    clack.connect(hp);
    hp.connect(cGain);
    cGain.connect(this._compressor);
    clack.start(t);
    clack.stop(t + 0.055);
  }

  /**
   * Stealth Backstab / Plunge: crisp muffled steel pierce + tight sub-bass thump.
   */
  playBackstab() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    const t = ctx.currentTime;

    // 1. Tight sub-bass body punch
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.24);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.62, t);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    sub.connect(sGain);
    sGain.connect(this._compressor);
    sub.start(t);
    sub.stop(t + 0.3);

    // 2. Muffled steel pierce sweep
    const noise = this._createNoiseSource(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.16);
    bp.Q.setValueAtTime(2.8, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, t);
    nGain.gain.linearRampToValueAtTime(0.36, t + 0.012);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this._compressor);
    noise.start(t);
    noise.stop(t + 0.2);

    // 3. Soft dark blade hiss tail
    const ring = ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(520, t + 0.02);
    ring.frequency.exponentialRampToValueAtTime(310, t + 0.32);
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.14, t + 0.02);
    rGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
    ring.connect(rGain);
    rGain.connect(this._compressor);
    ring.start(t + 0.02);
    ring.stop(t + 0.36);
  }

  _ensureReady() {
    if (this._muted) return null;
    if (!this._ctx || this._ctx.state !== 'running') return null;
    return this._ctx;
  }

  _createNoiseBuffer(ctx, durationSec) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _createNoiseSource(ctx) {
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    return src;
  }

  _createTanhCurve(samples, drive) {
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i += 1) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  _clearBindings() {
    while (this._unsubscribers.length > 0) {
      const fn = this._unsubscribers.pop();
      try {
        fn();
      } catch {
        // Ignore listener teardown issues.
      }
    }
  }
}
