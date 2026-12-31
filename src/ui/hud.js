const STYLE_ID = 'sekiro-hud-styles';

const HUD_CSS = `
.sk-hud-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  z-index: 20;
  font-family: "Cinzel", "Yu Mincho", "Hiragino Mincho ProN", Georgia, serif;
  color: #efe5d0;
  overflow: hidden;
}

/* Top-Left: Resurrection Nodes */
.sk-res-wrap {
  position: absolute;
  top: 24px;
  left: 28px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 12px;
}

.sk-res-nodes {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
}

.sk-res-orb {
  width: 22px;
  height: 22px;
  transform: rotate(45deg);
  border: 1.5px solid rgba(235, 195, 140, 0.55);
  background: rgba(14, 10, 12, 0.72);
  box-shadow: inset 0 0 8px rgba(0, 0, 0, 0.85);
  transition: transform 0.25s ease, box-shadow 0.25s ease, background 0.25s ease, opacity 0.25s ease;
  position: relative;
}

.sk-res-orb::after {
  content: "";
  position: absolute;
  inset: 4px;
  background: transparent;
  transition: background 0.25s ease;
}

.sk-res-orb.is-active {
  border-color: rgba(255, 145, 130, 0.9);
  background: radial-gradient(circle, #ff5d47 0%, #9b1313 65%, #3d0707 100%);
  box-shadow:
    0 0 12px rgba(235, 48, 32, 0.85),
    0 0 24px rgba(180, 20, 20, 0.45),
    inset 0 0 6px rgba(255, 220, 190, 0.6);
}

.sk-res-orb.is-active::after {
  background: radial-gradient(circle, rgba(255, 235, 210, 0.85) 0%, transparent 72%);
}

.sk-res-lockbar {
  position: absolute;
  left: -10px;
  right: -10px;
  top: 50%;
  height: 4px;
  transform: translateY(-50%) skewX(-24deg);
  background: linear-gradient(90deg, transparent 0%, #050404 12%, #050404 88%, transparent 100%);
  box-shadow: 0 0 6px rgba(0, 0, 0, 0.95), 0 0 2px rgba(190, 35, 25, 0.55);
  opacity: 0;
  transition: opacity 0.25s ease;
  pointer-events: none;
}

.sk-res-nodes.is-locked .sk-res-lockbar {
  opacity: 1;
}

.sk-res-nodes.is-locked .sk-res-orb {
  opacity: 0.48;
  filter: grayscale(0.45);
}

/* Bottom-Left: Vitality, Gourd & Stealth Badge */
.sk-vitals-wrap {
  position: absolute;
  left: 28px;
  bottom: 28px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sk-status-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sk-gourd {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 7px;
  background: linear-gradient(135deg, rgba(16, 12, 12, 0.78), rgba(28, 18, 14, 0.55));
  border: 1px solid rgba(212, 168, 102, 0.38);
  border-radius: 3px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}

.sk-gourd.is-empty {
  opacity: 0.42;
  filter: grayscale(0.8);
}

.sk-gourd-count {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: #f3d29b;
  min-width: 14px;
  text-align: center;
}

.sk-stealth-badge {
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  padding: 4px 9px;
  border-radius: 2px;
  background: rgba(12, 16, 14, 0.72);
  border: 1px solid rgba(190, 195, 175, 0.3);
  color: #c8cec0;
  opacity: 0;
  transform: translateY(3px);
  transition: opacity 0.2s ease, transform 0.2s ease, color 0.2s ease, border-color 0.2s ease;
}

.sk-stealth-badge.is-visible {
  opacity: 1;
  transform: translateY(0);
}

.sk-stealth-badge.is-hidden {
  color: #a9e39d;
  border-color: rgba(130, 210, 118, 0.65);
  box-shadow: 0 0 12px rgba(90, 180, 82, 0.28);
}

.sk-hp-frame {
  position: relative;
  width: 268px;
  height: 11px;
  background: rgba(10, 8, 8, 0.82);
  border: 1px solid rgba(215, 185, 138, 0.45);
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.65), inset 0 1px 4px rgba(0, 0, 0, 0.9);
  overflow: hidden;
}

.sk-hp-ghost {
  position: absolute;
  inset: 0;
  width: 100%;
  background: linear-gradient(90deg, #b88b58 0%, #f0d7a1 100%);
  transition: width 0.55s cubic-bezier(0.22, 1, 0.36, 1);
}

.sk-hp-fill {
  position: absolute;
  inset: 0;
  width: 100%;
  background: linear-gradient(90deg, #6f1410 0%, #a82820 58%, #cf4233 100%);
  box-shadow: inset 0 1px 0 rgba(255, 185, 155, 0.38);
  transition: width 0.08s linear;
}

/* Bottom-Center: Symmetrical Posture Bar */
.sk-posture-wrap {
  position: absolute;
  left: 50%;
  bottom: 30px;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.sk-posture-frame {
  position: relative;
  width: 310px;
  height: 9px;
  background: rgba(10, 9, 8, 0.78);
  border: 1px solid rgba(218, 188, 135, 0.4);
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.6), inset 0 1px 4px rgba(0, 0, 0, 0.9);
  overflow: hidden;
}

.sk-posture-frame::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 2px;
  transform: translateX(-50%);
  background: rgba(255, 232, 188, 0.65);
  z-index: 2;
}

.sk-posture-frame.is-danger {
  border-color: rgba(255, 76, 52, 0.9);
  animation: skPulseDanger 0.7s ease-in-out infinite alternate;
}

.sk-posture-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 0%;
  transform: translateX(-50%);
  background: #e2b44b;
  box-shadow: 0 0 10px rgba(226, 180, 75, 0.45);
  transition: width 0.06s linear, background-color 0.2s ease, box-shadow 0.2s ease;
}

@keyframes skPulseDanger {
  from { box-shadow: 0 0 6px rgba(220, 42, 24, 0.45), inset 0 1px 4px rgba(0, 0, 0, 0.9); }
  to   { box-shadow: 0 0 16px rgba(255, 65, 38, 0.95), inset 0 1px 4px rgba(0, 0, 0, 0.9); }
}

/* Center: Perilous Kanji, Banner & Idol Prompt */
.sk-perilous {
  position: absolute;
  left: 50%;
  top: 30%;
  transform: translate(-50%, -50%) scale(0.75);
  font-size: 96px;
  font-weight: 900;
  line-height: 1;
  color: #ff261c;
  text-shadow:
    0 0 14px rgba(255, 30, 18, 0.95),
    0 0 34px rgba(185, 10, 10, 0.8),
    0 4px 12px rgba(0, 0, 0, 0.95);
  opacity: 0;
  pointer-events: none;
}

.sk-perilous.is-active {
  animation: skKanjiFlash 0.75s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

@keyframes skKanjiFlash {
  0%   { opacity: 0; transform: translate(-50%, -50%) scale(1.45); }
  14%  { opacity: 1; transform: translate(-50%, -50%) scale(0.96); }
  28%  { opacity: 1; transform: translate(-50%, -50%) scale(1.04); }
  75%  { opacity: 0.92; transform: translate(-50%, -50%) scale(1.0); }
  100% { opacity: 0; transform: translate(-50%, -50%) scale(1.12); }
}

.sk-banner {
  position: absolute;
  left: 50%;
  top: 38%;
  transform: translate(-50%, -50%);
  padding: 14px 64px;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  text-align: center;
  white-space: nowrap;
  color: #f4e6ca;
  background: linear-gradient(90deg, transparent 0%, rgba(10, 8, 8, 0.78) 20%, rgba(10, 8, 8, 0.78) 80%, transparent 100%);
  border-top: 1px solid rgba(212, 168, 102, 0.28);
  border-bottom: 1px solid rgba(212, 168, 102, 0.28);
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.95);
  opacity: 0;
  transition: opacity 0.35s ease;
}

.sk-banner.is-visible {
  opacity: 1;
}

.sk-idol-prompt {
  position: absolute;
  left: 50%;
  bottom: 92px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 16px;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.16em;
  color: #f0dfbd;
  background: rgba(12, 10, 10, 0.72);
  border: 1px solid rgba(220, 178, 108, 0.45);
  border-radius: 3px;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.sk-idol-prompt.is-visible {
  opacity: 1;
}

.sk-keycap {
  display: inline-block;
  padding: 1px 6px;
  font-size: 11px;
  font-weight: 700;
  color: #16110d;
  background: #ebd3a2;
  border-radius: 2px;
  letter-spacing: 0.04em;
}

/* Bottom-Right: Control Legend */
.sk-legend {
  position: absolute;
  right: 22px;
  bottom: 22px;
  max-width: 420px;
  text-align: right;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 10px;
  line-height: 1.65;
  letter-spacing: 0.05em;
  color: rgba(228, 218, 198, 0.68);
  background: rgba(10, 10, 12, 0.42);
  border: 1px solid rgba(215, 190, 145, 0.14);
  border-radius: 3px;
  padding: 6px 10px;
  backdrop-filter: blur(2px);
}

.sk-legend b {
  color: rgba(244, 215, 154, 0.92);
  font-weight: 600;
}

/* Top-Right: F1 Debug Telemetry Panel */
.sk-debug {
  position: absolute;
  top: 18px;
  right: 18px;
  width: 248px;
  padding: 10px 12px;
  font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace;
  font-size: 11px;
  line-height: 1.48;
  color: #d9e4f0;
  background: rgba(8, 11, 18, 0.84);
  border: 1px solid rgba(130, 165, 210, 0.35);
  border-radius: 4px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.55);
  display: none;
}

.sk-debug.is-visible {
  display: block;
}

.sk-debug-title {
  color: #f3c874;
  font-weight: 700;
  margin-bottom: 4px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  padding-bottom: 3px;
  letter-spacing: 0.08em;
}

.sk-debug-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.sk-debug-key {
  color: #8fa6c2;
}

.sk-debug-val {
  color: #eef4fa;
  font-weight: 600;
}

/* Top-Center: Locked Enemy Duel Bar */
.sk-enemy-wrap {
  position: absolute;
  top: 26px;
  left: 50%;
  transform: translateX(-50%);
  width: 380px;
  display: none;
  flex-direction: column;
  gap: 5px;
  pointer-events: none;
}

.sk-enemy-wrap.is-visible {
  display: flex;
}

.sk-enemy-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sk-enemy-name {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #f0e3c7;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.95);
}

.sk-enemy-orbs {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sk-enemy-orb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 195, 175, 0.55);
  background: rgba(16, 8, 8, 0.72);
}

.sk-enemy-orb.is-active {
  border-color: #ffb2a0;
  background: radial-gradient(circle, #ff7056 0%, #b81515 70%, #4d0707 100%);
  box-shadow: 0 0 10px rgba(245, 42, 26, 0.9), 0 0 18px rgba(200, 18, 18, 0.5);
}

.sk-enemy-hp-frame {
  position: relative;
  height: 9px;
  background: rgba(10, 8, 8, 0.82);
  border: 1px solid rgba(220, 188, 136, 0.45);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.65), inset 0 1px 3px rgba(0, 0, 0, 0.9);
  overflow: hidden;
}

.sk-enemy-hp-ghost {
  position: absolute;
  inset: 0;
  width: 100%;
  background: linear-gradient(90deg, #b88b58 0%, #f0d7a1 100%);
  transition: width 0.5s cubic-bezier(0.22, 1, 0.36, 1);
}

.sk-enemy-hp-fill {
  position: absolute;
  inset: 0;
  width: 100%;
  background: linear-gradient(90deg, #6f1410 0%, #b3261e 65%, #d64233 100%);
  transition: width 0.08s linear;
}

.sk-enemy-posture-frame {
  position: relative;
  height: 6px;
  width: 86%;
  align-self: center;
  background: rgba(10, 9, 8, 0.78);
  border: 1px solid rgba(220, 188, 136, 0.36);
  overflow: hidden;
}

.sk-enemy-posture-frame::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 1.5px;
  transform: translateX(-50%);
  background: rgba(255, 232, 188, 0.55);
  z-index: 2;
}

.sk-enemy-posture-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 0%;
  transform: translateX(-50%);
  background: #e2b44b;
  transition: width 0.06s linear, background-color 0.2s ease;
}

.sk-enemy-posture-frame.is-danger {
  border-color: rgba(255, 76, 52, 0.9);
  animation: skPulseDanger 0.7s ease-in-out infinite alternate;
}

/* Death / Resurrection Overlay */
.sk-death-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  background: radial-gradient(circle, rgba(20, 4, 4, 0.56) 0%, rgba(5, 2, 2, 0.86) 100%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.4s ease;
  z-index: 30;
}

.sk-death-overlay.is-visible {
  opacity: 1;
}

.sk-death-kanji {
  font-size: 132px;
  font-weight: 900;
  line-height: 1;
  color: #c71a14;
  text-shadow:
    0 0 28px rgba(205, 22, 16, 0.85),
    0 0 60px rgba(120, 6, 6, 0.7),
    0 6px 18px rgba(0, 0, 0, 0.95);
  letter-spacing: 0.08em;
}

.sk-death-sub {
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 0.42em;
  color: #e6cbb3;
  text-transform: uppercase;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95);
  margin-top: -12px;
}

.sk-death-action {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 22px;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: #f6e6cf;
  background: rgba(18, 8, 8, 0.82);
  border: 1px solid rgba(235, 165, 125, 0.5);
  border-radius: 3px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.65);
}

.sk-death-action.is-locked {
  color: #f2b4a8;
  border-color: rgba(190, 48, 38, 0.72);
  background: rgba(24, 6, 6, 0.9);
}

.sk-death-hint {
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.16em;
  color: rgba(226, 208, 184, 0.78);
}
`;

function injectStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = HUD_CSS;
  document.head.appendChild(style);
}

function getVitalityTierLabel(hpRatio) {
  if (hpRatio > 0.75) return '100%';
  if (hpRatio > 0.5) return '66%';
  if (hpRatio > 0.25) return '33%';
  return '1%';
}

function getPostureColor(hpRatio, postureRatio) {
  const pressure = Math.max(postureRatio, 1 - hpRatio);
  if (pressure >= 0.75) {
    return { bg: '#d92f22', glow: 'rgba(225, 48, 34, 0.78)' };
  }
  if (pressure >= 0.5) {
    return { bg: '#e06724', glow: 'rgba(228, 102, 34, 0.62)' };
  }
  if (pressure >= 0.25) {
    return { bg: '#e69135', glow: 'rgba(232, 145, 50, 0.52)' };
  }
  return { bg: '#e2b44b', glow: 'rgba(226, 180, 75, 0.45)' };
}

/**
 * Minimal dark-feudal Sekiro DOM/CSS HUD with self-injected styles.
 */
export class HUD {
  constructor(mountEl) {
    this._mountEl = mountEl || (typeof document !== 'undefined' ? document.body : null);
    this._root = null;
    this._kanjiTimer = null;
    this._bannerTimer = null;
    this._lastHpPct = 100;
    this._orbEls = [];
    this._enemyOrbEls = [];
    this._debugFields = {};

    if (!this._mountEl || typeof document === 'undefined') {
      return;
    }

    injectStyles();
    this._buildDOM();
  }

  _buildDOM() {
    const root = document.createElement('div');
    root.className = 'sk-hud-root';

    root.innerHTML = `
      <div class="sk-res-wrap">
        <div class="sk-res-nodes" data-el="resNodes">
          <div class="sk-res-lockbar"></div>
        </div>
      </div>

      <div class="sk-enemy-wrap" data-el="enemyWrap">
        <div class="sk-enemy-header">
          <div class="sk-enemy-name" data-el="enemyName">ASHIGARU SENTRY</div>
          <div class="sk-enemy-orbs" data-el="enemyOrbs"></div>
        </div>
        <div class="sk-enemy-hp-frame">
          <div class="sk-enemy-hp-ghost" data-el="enemyHpGhost"></div>
          <div class="sk-enemy-hp-fill" data-el="enemyHpFill"></div>
        </div>
        <div class="sk-enemy-posture-frame" data-el="enemyPostureFrame">
          <div class="sk-enemy-posture-fill" data-el="enemyPostureFill"></div>
        </div>
      </div>

      <div class="sk-vitals-wrap">
        <div class="sk-status-row">
          <div class="sk-gourd" data-el="gourd">
            <svg width="16" height="20" viewBox="0 0 16 20" fill="none" aria-hidden="true">
              <path d="M6.4 1.5h3.2v2.1c1.3.8 2 2 1.8 3.5-.1 1-.6 1.8-1.1 2.4 2.1 1.2 3.2 3.2 2.9 5.5-.3 2.5-2.5 4-5.2 4s-4.9-1.5-5.2-4c-.3-2.3.8-4.3 2.9-5.5-.5-.6-1-1.4-1.1-2.4-.2-1.5.5-2.7 1.8-3.5V1.5z" fill="#c77d32" stroke="#f0d29c" stroke-width="1.1"/>
              <path d="M5 12.8c.5 1.8 1.6 3.1 3 3.4" stroke="rgba(255,235,200,0.45)" stroke-width="1.1" stroke-linecap="round"/>
              <rect x="6.6" y="0.6" width="2.8" height="2" rx="0.6" fill="#6b3e1f"/>
            </svg>
            <span class="sk-gourd-count" data-el="gourdCount">3</span>
          </div>
          <div class="sk-stealth-badge" data-el="stealthBadge">CROUCH</div>
        </div>
        <div class="sk-hp-frame">
          <div class="sk-hp-ghost" data-el="hpGhost"></div>
          <div class="sk-hp-fill" data-el="hpFill"></div>
        </div>
      </div>

      <div class="sk-posture-wrap">
        <div class="sk-posture-frame" data-el="postureFrame">
          <div class="sk-posture-fill" data-el="postureFill"></div>
        </div>
      </div>

      <div class="sk-perilous" data-el="kanji">危</div>
      <div class="sk-banner" data-el="banner"></div>
      <div class="sk-idol-prompt" data-el="idolPrompt">
        <span class="sk-keycap">E</span><span>REST</span>
      </div>

      <div class="sk-death-overlay" data-el="deathOverlay">
        <div class="sk-death-kanji">死</div>
        <div class="sk-death-sub">DEATH</div>
        <div class="sk-death-action" data-el="deathAction">[LMB / R] RESURRECT</div>
        <div class="sk-death-hint" data-el="deathHint"></div>
      </div>

      <div class="sk-legend">
        <b>WASD</b> Move &middot; <b>LMB</b> Slash/Hold Thrust &middot; <b>RMB</b> Deflect/Guard &middot;
        <b>Space</b> Jump &middot; <b>Shift</b> Dodge/Sprint &middot; <b>Tab/Q</b> Lock-On &middot;
        <b>C</b> Crouch &middot; <b>R</b> Gourd &middot; <b>E</b> Idol &middot; <b>F1</b> Debug
      </div>

      <div class="sk-debug" data-el="debug">
        <div class="sk-debug-title">DEBUG TELEMETRY</div>
      </div>
    `;

    this._mountEl.appendChild(root);
    this._root = root;

    this._resNodesEl = root.querySelector('[data-el="resNodes"]');
    this._gourdEl = root.querySelector('[data-el="gourd"]');
    this._gourdCountEl = root.querySelector('[data-el="gourdCount"]');
    this._stealthBadgeEl = root.querySelector('[data-el="stealthBadge"]');
    this._hpGhostEl = root.querySelector('[data-el="hpGhost"]');
    this._hpFillEl = root.querySelector('[data-el="hpFill"]');
    this._postureFrameEl = root.querySelector('[data-el="postureFrame"]');
    this._postureFillEl = root.querySelector('[data-el="postureFill"]');
    this._kanjiEl = root.querySelector('[data-el="kanji"]');
    this._bannerEl = root.querySelector('[data-el="banner"]');
    this._idolPromptEl = root.querySelector('[data-el="idolPrompt"]');
    this._debugEl = root.querySelector('[data-el="debug"]');
    this._enemyWrapEl = root.querySelector('[data-el="enemyWrap"]');
    this._enemyNameEl = root.querySelector('[data-el="enemyName"]');
    this._enemyOrbsEl = root.querySelector('[data-el="enemyOrbs"]');
    this._enemyHpGhostEl = root.querySelector('[data-el="enemyHpGhost"]');
    this._enemyHpFillEl = root.querySelector('[data-el="enemyHpFill"]');
    this._enemyPostureFrameEl = root.querySelector('[data-el="enemyPostureFrame"]');
    this._enemyPostureFillEl = root.querySelector('[data-el="enemyPostureFill"]');
    this._deathOverlayEl = root.querySelector('[data-el="deathOverlay"]');
    this._deathActionEl = root.querySelector('[data-el="deathAction"]');
    this._deathHintEl = root.querySelector('[data-el="deathHint"]');

    this._syncResurrectionOrbs(2, 1);

    const rows = [
      ['fps', 'FPS / Calls'],
      ['camera', 'Camera'],
      ['fsm', 'FSM State'],
      ['hp', 'Vitality'],
      ['posture', 'Posture'],
      ['vitTier', 'Posture Rec'],
      ['deflect', 'Deflect Win'],
      ['spam', 'Anti-Spam'],
      ['counter', 'Counter Bonus'],
      ['ground', 'Ground / Coyote'],
      ['iframes', 'iFrames'],
      ['surface', 'Surface / Grass'],
      ['enemy', 'Target State'],
      ['enemyVitals', 'Target HP/Pos'],
      ['awareness', 'Nearest Aware'],
    ];

    for (const [key, label] of rows) {
      const row = document.createElement('div');
      row.className = 'sk-debug-row';
      const kEl = document.createElement('span');
      kEl.className = 'sk-debug-key';
      kEl.textContent = label;
      const vEl = document.createElement('span');
      vEl.className = 'sk-debug-val';
      vEl.textContent = '-';
      row.appendChild(kEl);
      row.appendChild(vEl);
      this._debugEl.appendChild(row);
      this._debugFields[key] = vEl;
    }
  }

  _syncResurrectionOrbs(maxNodes, currentNodes) {
    if (!this._resNodesEl) return;
    const count = Math.max(1, Math.min(4, maxNodes || 2));
    if (this._orbEls.length !== count) {
      for (const orb of this._orbEls) {
        orb.remove();
      }
      this._orbEls = [];
      const lockbar = this._resNodesEl.querySelector('.sk-res-lockbar');
      for (let i = 0; i < count; i += 1) {
        const orb = document.createElement('div');
        orb.className = 'sk-res-orb';
        this._resNodesEl.insertBefore(orb, lockbar);
        this._orbEls.push(orb);
      }
    }

    for (let i = 0; i < this._orbEls.length; i += 1) {
      this._orbEls[i].classList.toggle('is-active', i < currentNodes);
    }
  }

  _syncEnemyOrbs(maxNodes, currentNodes) {
    if (!this._enemyOrbsEl) return;
    const count = Math.max(1, Math.min(4, maxNodes || 1));
    if (this._enemyOrbEls.length !== count) {
      this._enemyOrbsEl.innerHTML = '';
      this._enemyOrbEls = [];
      for (let i = 0; i < count; i += 1) {
        const orb = document.createElement('div');
        orb.className = 'sk-enemy-orb';
        this._enemyOrbsEl.appendChild(orb);
        this._enemyOrbEls.push(orb);
      }
    }
    for (let i = 0; i < this._enemyOrbEls.length; i += 1) {
      this._enemyOrbEls[i].classList.toggle('is-active', i < currentNodes);
    }
  }

  update(playerActor, info = {}) {
    if (!this._root || !playerActor) return;

    const maxHp = Math.max(1, playerActor.maxHp || 100);
    const hp = Math.max(0, Math.min(maxHp, playerActor.hp ?? maxHp));
    const hpRatio = hp / maxHp;
    const hpPct = hpRatio * 100;

    this._hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    this._hpGhostEl.style.width = `${hpPct.toFixed(1)}%`;
    this._lastHpPct = hpPct;

    // Symmetrical center-out posture bar
    const maxPosture = Math.max(1, playerActor.maxPosture || 100);
    const posture = Math.max(0, Math.min(maxPosture, playerActor.posture ?? 0));
    const postureRatio = posture / maxPosture;
    const pColor = getPostureColor(hpRatio, postureRatio);

    this._postureFillEl.style.width = `${(postureRatio * 100).toFixed(1)}%`;
    this._postureFillEl.style.backgroundColor = pColor.bg;
    this._postureFillEl.style.boxShadow = `0 0 10px ${pColor.glow}`;
    this._postureFrameEl.classList.toggle('is-danger', hpRatio <= 0.25 || postureRatio >= 0.85);

    // Resurrection nodes + black-ink lockout
    this._syncResurrectionOrbs(playerActor.maxResurrectionNodes || 2, playerActor.resurrectionNodes || 0);
    this._resNodesEl.classList.toggle('is-locked', Boolean(playerActor.resurrectionLocked));

    // Healing Gourd
    const charges = Math.max(0, playerActor.gourdCharges ?? 0);
    this._gourdCountEl.textContent = String(charges);
    this._gourdEl.classList.toggle('is-empty', charges === 0);

    // Stealth / Crouch badge
    const insideGrass = Boolean(info.insideGrass ?? playerActor.insideGrass);
    const crouched = Boolean(playerActor.crouched);
    const isHidden = crouched && insideGrass;
    this._stealthBadgeEl.classList.toggle('is-visible', crouched || insideGrass);
    this._stealthBadgeEl.classList.toggle('is-hidden', isHidden);
    this._stealthBadgeEl.textContent = isHidden ? 'HIDDEN' : crouched ? 'CROUCH' : 'GRASS';

    // Idol interaction prompt
    this._idolPromptEl.classList.toggle('is-visible', Boolean(info.nearIdol));

    // Locked enemy duel bar
    const enemy = info.lockedEnemy && info.lockedEnemy.alive ? info.lockedEnemy : null;
    if (this._enemyWrapEl) {
      this._enemyWrapEl.classList.toggle('is-visible', Boolean(enemy));
      if (enemy) {
        const eMaxHp = Math.max(1, enemy.maxHp || 100);
        const eHp = Math.max(0, Math.min(eMaxHp, enemy.hp ?? eMaxHp));
        const eHpRatio = eHp / eMaxHp;
        const eMaxPos = Math.max(1, enemy.maxPosture || 100);
        const ePos = Math.max(0, Math.min(eMaxPos, enemy.posture ?? 0));
        const ePosRatio = ePos / eMaxPos;
        const eCol = getPostureColor(eHpRatio, ePosRatio);

        this._enemyNameEl.textContent = enemy.name || enemy.id || 'ASHIGARU SENTRY';
        this._syncEnemyOrbs(enemy.maxDeathblowNodes || 1, enemy.deathblowNodes || 1);
        this._enemyHpFillEl.style.width = `${(eHpRatio * 100).toFixed(1)}%`;
        this._enemyHpGhostEl.style.width = `${(eHpRatio * 100).toFixed(1)}%`;
        this._enemyPostureFillEl.style.width = `${(ePosRatio * 100).toFixed(1)}%`;
        this._enemyPostureFillEl.style.backgroundColor = eCol.bg;
        this._enemyPostureFrameEl.classList.toggle('is-danger', ePosRatio >= 0.8 || Boolean(enemy.deathblowEligible));
      }
    }

    // F1 Debug Telemetry panel
    const showDebug = Boolean(info.showDebug);
    this._debugEl.classList.toggle('is-visible', showDebug);
    if (showDebug) {
      const fps = Number.isFinite(info.fps) ? Math.round(info.fps) : 0;
      const draws = Number.isFinite(info.drawCalls) ? info.drawCalls : '-';
      this._debugFields.fps.textContent = `${fps} / ${draws}`;
      this._debugFields.camera.textContent = info.cameraMode || 'orbit';
      this._debugFields.fsm.textContent = `${playerActor.actionState} f${playerActor.actionFrame || 0}${playerActor.actionDuration ? `/${playerActor.actionDuration}` : ''}`;
      this._debugFields.hp.textContent = `${Math.round(hp)}/${Math.round(maxHp)}`;
      this._debugFields.posture.textContent = `${Math.round(posture)}/${Math.round(maxPosture)}`;
      this._debugFields.vitTier.textContent = getVitalityTierLabel(hpRatio);
      this._debugFields.deflect.textContent = `${playerActor.deflectWindowFrames || 0}f`;
      this._debugFields.spam.textContent = `${info.spamCount ?? 0}/4`;
      this._debugFields.counter.textContent = info.counterBonus ? 'ACTIVE (+15%)' : 'off';
      this._debugFields.ground.textContent = `${playerActor.grounded ? 'YES' : 'NO'} / ${playerActor.coyoteFrames || 0}f`;
      this._debugFields.iframes.textContent = `${playerActor.iFrames || 0}f`;
      this._debugFields.surface.textContent = `${playerActor.surface || 'stone'} / ${insideGrass ? 'IN' : 'out'}`;
      if (enemy) {
        this._debugFields.enemy.textContent = `${enemy.actionState} f${enemy.actionFrame || 0}${enemy.deathblowEligible ? ' [DB]' : ''}`;
        this._debugFields.enemyVitals.textContent = `${Math.round(enemy.hp)}/${Math.round(enemy.maxHp)} | ${Math.round(enemy.posture)}/${Math.round(enemy.maxPosture)}`;
      } else {
        this._debugFields.enemy.textContent = '-';
        this._debugFields.enemyVitals.textContent = '-';
      }
      if (info.nearestAwareness) {
        this._debugFields.awareness.textContent = info.nearestAwareness;
      } else if (Array.isArray(info.enemies) && info.enemies.length > 0) {
        let best = null;
        for (const e of info.enemies) {
          if (!e?.alive) continue;
          if (!best || (e.awareness || 0) > (best.awareness || 0)) best = e;
        }
        this._debugFields.awareness.textContent = best
          ? `${best.awarenessState || 'UNAWARE'} (${Math.round(best.awareness || 0)}%)`
          : '-';
      } else {
        this._debugFields.awareness.textContent = '-';
      }
    }
  }

  showPerilousKanji(durationMs = 750) {
    if (!this._kanjiEl) return;
    if (this._kanjiTimer) {
      clearTimeout(this._kanjiTimer);
      this._kanjiTimer = null;
    }

    this._kanjiEl.classList.remove('is-active');
    // Force reflow so rapid consecutive flashes restart the animation cleanly.
    void this._kanjiEl.offsetWidth;
    this._kanjiEl.style.animationDuration = `${Math.max(200, durationMs)}ms`;
    this._kanjiEl.classList.add('is-active');

    this._kanjiTimer = setTimeout(() => {
      this._kanjiEl?.classList.remove('is-active');
      this._kanjiTimer = null;
    }, Math.max(200, durationMs));
  }

  showBanner(text, durationMs = 1800) {
    if (!this._bannerEl) return;
    if (this._bannerTimer) {
      clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
    }

    this._bannerEl.textContent = String(text || '');
    this._bannerEl.classList.add('is-visible');

    this._bannerTimer = setTimeout(() => {
      this._bannerEl?.classList.remove('is-visible');
      this._bannerTimer = null;
    }, Math.max(250, durationMs));
  }

  showDeathOverlay({ visible = false, canResurrect = false, locked = false, nodes = 0 } = {}) {
    if (!this._deathOverlayEl) return;
    this._deathOverlayEl.classList.toggle('is-visible', Boolean(visible));
    if (!visible) return;

    this._deathActionEl.classList.toggle('is-locked', Boolean(locked));
    if (canResurrect) {
      this._deathActionEl.textContent = `[LMB / R] RESURRECT`;
      this._deathHintEl.textContent = `NODES REMAINING: ${nodes}`;
    } else if (locked) {
      this._deathActionEl.textContent = 'BLACK INK LOCKED — DEFEAT ENEMY TO RECOVER';
      this._deathHintEl.textContent = '[E] RETURN TO IDOL';
    } else {
      this._deathActionEl.textContent = '[E] RETURN TO IDOL';
      this._deathHintEl.textContent = 'NO RESURRECTION NODES REMAIN';
    }
  }

  dispose() {
    if (this._kanjiTimer) {
      clearTimeout(this._kanjiTimer);
      this._kanjiTimer = null;
    }
    if (this._bannerTimer) {
      clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
    }
    if (this._root) {
      this._root.remove();
      this._root = null;
    }
    this._orbEls = [];
    this._enemyOrbEls = [];
    this._debugFields = {};
  }
}
