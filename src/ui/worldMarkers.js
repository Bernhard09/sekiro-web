const MARKER_STYLE_ID = 'sekiro-world-markers-styles';

const MARKER_CSS = `
.sk-markers-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  z-index: 15;
  overflow: hidden;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
}

.sk-marker-lock {
  position: absolute;
  left: 0;
  top: 0;
  width: 12px;
  height: 12px;
  margin-left: -6px;
  margin-top: -6px;
  border-radius: 50%;
  background: radial-gradient(circle, #ffffff 0%, rgba(255, 250, 235, 0.92) 48%, rgba(255, 240, 200, 0.15) 100%);
  box-shadow: 0 0 10px rgba(255, 255, 255, 0.95), 0 0 22px rgba(255, 240, 210, 0.55);
  will-change: transform;
  display: none;
}

.sk-marker-lock::after {
  content: "";
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  border: 1px solid rgba(255, 245, 220, 0.55);
}

.sk-marker-deathblow {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  will-change: transform;
  display: none;
}

.sk-db-orb {
  position: absolute;
  left: -18px;
  top: -18px;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: radial-gradient(circle, #ffdfcc 0%, #ff2e1f 34%, rgba(205, 12, 12, 0.72) 62%, transparent 82%);
  box-shadow:
    0 0 18px rgba(255, 36, 20, 0.95),
    0 0 38px rgba(210, 14, 14, 0.75);
  animation: skDbPulse 0.48s ease-in-out infinite alternate;
}

.sk-db-ring {
  position: absolute;
  left: -24px;
  top: -24px;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  border: 2px solid rgba(255, 92, 68, 0.85);
  box-shadow: 0 0 14px rgba(255, 42, 24, 0.65);
}

.sk-db-prompt {
  position: absolute;
  left: 0;
  top: 30px;
  transform: translateX(-50%);
  white-space: nowrap;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: #ffe8de;
  background: rgba(20, 4, 4, 0.8);
  border: 1px solid rgba(255, 86, 62, 0.7);
  border-radius: 2px;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.95);
}

@keyframes skDbPulse {
  from { transform: scale(0.9); opacity: 0.9; }
  to   { transform: scale(1.16); opacity: 1; }
}

.sk-marker-bar {
  position: absolute;
  left: 0;
  top: 0;
  width: 76px;
  margin-left: -38px;
  margin-top: -12px;
  display: none;
  flex-direction: column;
  gap: 2px;
  will-change: transform;
}

.sk-mbar-hp {
  position: relative;
  height: 5px;
  background: rgba(12, 8, 8, 0.82);
  border: 1px solid rgba(220, 185, 130, 0.42);
  overflow: hidden;
}

.sk-mbar-hp-fill {
  height: 100%;
  width: 100%;
  background: linear-gradient(90deg, #7f1713 0%, #c9372b 100%);
}

.sk-mbar-posture {
  position: relative;
  height: 3.5px;
  background: rgba(12, 10, 8, 0.78);
  border: 1px solid rgba(220, 185, 130, 0.3);
  overflow: hidden;
}

.sk-mbar-posture-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 0%;
  transform: translateX(-50%);
  background: #e2b44b;
}

.sk-marker-awareness {
  position: absolute;
  left: 0;
  top: 0;
  width: 24px;
  height: 24px;
  margin-left: -12px;
  margin-top: -26px;
  display: none;
  align-items: center;
  justify-content: center;
  will-change: transform;
}

.sk-aw-triangle {
  position: relative;
  width: 16px;
  height: 18px;
  clip-path: polygon(50% 0%, 100% 100%, 0% 100%);
  background: rgba(18, 14, 10, 0.82);
  border: 1px solid rgba(240, 210, 120, 0.45);
  overflow: hidden;
}

.sk-aw-fill {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 0%;
  background: linear-gradient(0deg, #d89b18 0%, #ffe066 100%);
  box-shadow: 0 0 8px rgba(255, 212, 68, 0.8);
}

.sk-aw-bang {
  display: none;
  font-size: 20px;
  font-weight: 900;
  line-height: 1;
  color: #ff2c20;
  text-shadow: 0 0 10px rgba(255, 34, 18, 0.95), 0 2px 6px rgba(0, 0, 0, 0.95);
  animation: skAlertPop 0.25s ease-out;
}

.sk-marker-awareness.is-alert .sk-aw-triangle {
  display: none;
}

.sk-marker-awareness.is-alert .sk-aw-bang {
  display: block;
}

@keyframes skAlertPop {
  from { transform: scale(1.65); opacity: 0.6; }
  to   { transform: scale(1.0); opacity: 1.0; }
}
`;

function injectStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(MARKER_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MARKER_STYLE_ID;
  style.textContent = MARKER_CSS;
  document.head.appendChild(style);
}

/**
 * Pure 4x4 column-major projection (zero Three.js imports).
 * Works directly with Three.js Camera.matrixWorldInverse & projectionMatrix elements.
 */
function projectWithCamera(camera, wx, wy, wz, viewportWidth, viewportHeight) {
  const vm = camera?.matrixWorldInverse?.elements;
  const pm = camera?.projectionMatrix?.elements;
  if (!vm || !pm) {
    return { x: 0, y: 0, visible: false };
  }

  // View space: view = vm * [wx, wy, wz, 1]
  const vx = vm[0] * wx + vm[4] * wy + vm[8] * wz + vm[12];
  const vy = vm[1] * wx + vm[5] * wy + vm[9] * wz + vm[13];
  const vz = vm[2] * wx + vm[6] * wy + vm[10] * wz + vm[14];
  const vw = vm[3] * wx + vm[7] * wy + vm[11] * wz + vm[15];

  // Clip space: clip = pm * view
  const cx = pm[0] * vx + pm[4] * vy + pm[8] * vz + pm[12] * vw;
  const cy = pm[1] * vx + pm[5] * vy + pm[9] * vz + pm[13] * vw;
  const cw = pm[3] * vx + pm[7] * vy + pm[11] * vz + pm[15] * vw;

  if (cw <= 0.05) {
    return { x: 0, y: 0, visible: false };
  }

  const nx = cx / cw;
  const ny = cy / cw;
  const visible = nx >= -1.15 && nx <= 1.15 && ny >= -1.15 && ny <= 1.15;

  return {
    x: (nx * 0.5 + 0.5) * viewportWidth,
    y: (-ny * 0.5 + 0.5) * viewportHeight,
    visible,
  };
}

/**
 * 3D-to-2D projected DOM overlay for lock-on dots, crimson Deathblow orbs,
 * and floating enemy vitality/posture mini-bars.
 * Zero Three.js imports.
 */
export class WorldMarkers {
  constructor(mountEl) {
    this._mountEl = mountEl || (typeof document !== 'undefined' ? document.body : null);
    this._root = null;
    this._pool = new Map();

    if (!this._mountEl || typeof document === 'undefined') {
      return;
    }

    injectStyles();
    const root = document.createElement('div');
    root.className = 'sk-markers-root';
    this._mountEl.appendChild(root);
    this._root = root;
  }

  _getOrCreateEntry(id) {
    let entry = this._pool.get(id);
    if (entry) return entry;

    const lockEl = document.createElement('div');
    lockEl.className = 'sk-marker-lock';

    const dbEl = document.createElement('div');
    dbEl.className = 'sk-marker-deathblow';
    dbEl.innerHTML = `
      <div class="sk-db-ring"></div>
      <div class="sk-db-orb"></div>
      <div class="sk-db-prompt">[LMB] DEATHBLOW</div>
    `;

    const barEl = document.createElement('div');
    barEl.className = 'sk-marker-bar';
    barEl.innerHTML = `
      <div class="sk-mbar-hp"><div class="sk-mbar-hp-fill"></div></div>
      <div class="sk-mbar-posture"><div class="sk-mbar-posture-fill"></div></div>
    `;

    const awEl = document.createElement('div');
    awEl.className = 'sk-marker-awareness';
    awEl.innerHTML = `
      <div class="sk-aw-triangle"><div class="sk-aw-fill"></div></div>
      <div class="sk-aw-bang">!</div>
    `;

    this._root.appendChild(barEl);
    this._root.appendChild(awEl);
    this._root.appendChild(lockEl);
    this._root.appendChild(dbEl);

    entry = {
      lockEl,
      dbEl,
      dbPromptEl: dbEl.querySelector('.sk-db-prompt'),
      barEl,
      awEl,
      awFill: awEl.querySelector('.sk-aw-fill'),
      hpFill: barEl.querySelector('.sk-mbar-hp-fill'),
      postureFill: barEl.querySelector('.sk-mbar-posture-fill'),
    };
    this._pool.set(id, entry);
    return entry;
  }

  update(
    enemies = [],
    {
      camera = null,
      projectFn = null,
      lockedTargetId = null,
      deathblowTargetId = null,
      stealthTarget = null,
      viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280,
      viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 720,
    } = {},
  ) {
    if (!this._root) return;

    const seen = new Set();
    const list = Array.isArray(enemies) ? enemies : [];
    const proj =
      typeof projectFn === 'function'
        ? (wx, wy, wz) => projectFn(wx, wy, wz)
        : (wx, wy, wz) => projectWithCamera(camera, wx, wy, wz, viewportWidth, viewportHeight);

    for (const enemy of list) {
      if (!enemy || !enemy.id) continue;
      seen.add(enemy.id);
      const entry = this._getOrCreateEntry(enemy.id);

      if (!enemy.alive) {
        entry.lockEl.style.display = 'none';
        entry.dbEl.style.display = 'none';
        entry.barEl.style.display = 'none';
        entry.awEl.style.display = 'none';
        continue;
      }

      const px = enemy.pos?.x ?? 0;
      const py = enemy.pos?.y ?? 0;
      const pz = enemy.pos?.z ?? 0;
      const maxHp = Math.max(1, enemy.maxHp || 100);
      const hp = Math.max(0, Math.min(maxHp, enemy.hp ?? maxHp));
      const maxPosture = Math.max(1, enemy.maxPosture || 100);
      const posture = Math.max(0, Math.min(maxPosture, enemy.posture ?? 0));

      const isLocked = enemy.id === lockedTargetId;
      const isStealthTarget = Boolean(stealthTarget?.target?.id === enemy.id);
      const isDeathblow = enemy.id === deathblowTargetId || Boolean(enemy.deathblowEligible) || isStealthTarget;
      const showBar = isLocked || hp < maxHp || posture > 0.5;

      // 3-state stealth awareness chevron
      const awVal = Math.max(0, Math.min(100, enemy.awareness || 0));
      const awState = enemy.awarenessState || 'UNAWARE';
      const showAwareness = (awState === 'SUSPICIOUS' && awVal > 0) || awState === 'ALERT';
      if (showAwareness && !isLocked) {
        const ap = proj(px, py + 2.18, pz);
        if (ap?.visible) {
          entry.awEl.style.display = 'flex';
          entry.awEl.classList.toggle('is-alert', awState === 'ALERT');
          entry.awEl.style.transform = `translate3d(${ap.x.toFixed(1)}px, ${ap.y.toFixed(1)}px, 0)`;
          entry.awFill.style.height = `${awVal.toFixed(0)}%`;
        } else {
          entry.awEl.style.display = 'none';
        }
      } else {
        entry.awEl.style.display = 'none';
      }

      // Floating overhead mini-bar
      if (showBar) {
        const bp = proj(px, py + 1.95, pz);
        if (bp?.visible) {
          entry.barEl.style.display = 'flex';
          entry.barEl.style.transform = `translate3d(${bp.x.toFixed(1)}px, ${bp.y.toFixed(1)}px, 0)`;
          entry.hpFill.style.width = `${((hp / maxHp) * 100).toFixed(1)}%`;
          const pRatio = posture / maxPosture;
          entry.postureFill.style.width = `${(pRatio * 100).toFixed(1)}%`;
          entry.postureFill.style.backgroundColor =
            pRatio >= 0.75 ? '#e03524' : pRatio >= 0.45 ? '#e6842c' : '#e2b44b';
        } else {
          entry.barEl.style.display = 'none';
        }
      } else {
        entry.barEl.style.display = 'none';
      }

      // Lock-on dot
      if (isLocked && !isDeathblow) {
        const lp = proj(px, py + 1.35, pz);
        if (lp?.visible) {
          entry.lockEl.style.display = 'block';
          entry.lockEl.style.transform = `translate3d(${lp.x.toFixed(1)}px, ${lp.y.toFixed(1)}px, 0)`;
        } else {
          entry.lockEl.style.display = 'none';
        }
      } else {
        entry.lockEl.style.display = 'none';
      }

      // Crimson Deathblow orb + dynamic prompt (DEATHBLOW / BACKSTAB / PLUNGE)
      if (isDeathblow) {
        const dp = proj(px, py + 1.15, pz);
        if (dp?.visible) {
          entry.dbEl.style.display = 'block';
          entry.dbEl.style.transform = `translate3d(${dp.x.toFixed(1)}px, ${dp.y.toFixed(1)}px, 0)`;
          if (entry.dbPromptEl) {
            entry.dbPromptEl.textContent = isStealthTarget
              ? (stealthTarget.type === 'PLUNGE' ? '[LMB] PLUNGE' : '[LMB] BACKSTAB')
              : '[LMB] DEATHBLOW';
          }
        } else {
          entry.dbEl.style.display = 'none';
        }
      } else {
        entry.dbEl.style.display = 'none';
      }
    }

    // Hide pooled markers for enemies no longer present
    for (const [id, entry] of this._pool.entries()) {
      if (!seen.has(id)) {
        entry.lockEl.style.display = 'none';
        entry.dbEl.style.display = 'none';
        entry.barEl.style.display = 'none';
        entry.awEl.style.display = 'none';
      }
    }
  }

  dispose() {
    if (this._root) {
      this._root.remove();
      this._root = null;
    }
    this._pool.clear();
  }
}
