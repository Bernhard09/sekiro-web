import { INPUT_BUFFER_FRAMES, PLAYER_CONFIG } from './constants.js';

const BUFFERED_ACTIONS = [
  'attack',
  'chargedThrust',
  'deflect',
  'dodge',
  'jump',
  'crouch',
  'heal',
  'lockOn',
  'interact',
];

const MOUSE_SENSITIVITY = 0.0024;

export class InputManager {
  constructor({ bufferFrames = INPUT_BUFFER_FRAMES } = {}) {
    this.bufferFrames = bufferFrames;
    this._canvas = null;
    this._attached = false;

    this._keys = new Set();
    this._mouseButtons = new Set();

    this._buffers = new Map();
    for (const name of BUFFERED_ACTIONS) {
      this._buffers.set(name, 0);
    }

    this._attackHeld = false;
    this._attackHoldFrames = 0;
    this._chargedEmitted = false;
    this._guardHeld = false;
    this._crouchToggled = false;
    this._pointerLocked = false;
    this._debugTogglePending = false;

    this._rawMouseDx = 0;
    this._rawMouseDy = 0;
    this._cameraYawDelta = 0;
    this._cameraPitchDelta = 0;
    this._moveX = 0;
    this._moveZ = 0;
    this._sprint = false;

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseUp = this._handleMouseUp.bind(this);
    this._onMouseMove = this._handleMouseMove.bind(this);
    this._onContextMenu = (e) => e.preventDefault();
    this._onPointerLockChange = this._handlePointerLockChange.bind(this);
    this._onBlur = this._handleBlur.bind(this);

    this._stateObj = {
      moveX: 0,
      moveZ: 0,
      sprint: false,
      guardHeld: false,
      attackHeld: false,
      attackHoldFrames: 0,
      crouchToggled: false,
      cameraYawDelta: 0,
      cameraPitchDelta: 0,
      pointerLocked: false,
      hasBuffered: (name) => (this._buffers.get(name) || 0) > 0,
      consumeBuffer: (name) => {
        const val = this._buffers.get(name) || 0;
        if (val > 0) {
          this._buffers.set(name, 0);
          return true;
        }
        return false;
      },
    };
  }

  attach(canvas) {
    if (this._attached || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this._canvas = canvas || null;
    this._attached = true;

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    if (this._canvas) {
      this._canvas.addEventListener('contextmenu', this._onContextMenu);
    } else {
      window.addEventListener('contextmenu', this._onContextMenu);
    }
  }

  detach() {
    if (!this._attached || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this._attached = false;

    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    if (this._canvas) {
      this._canvas.removeEventListener('contextmenu', this._onContextMenu);
    } else {
      window.removeEventListener('contextmenu', this._onContextMenu);
    }
    this._canvas = null;
    this._handleBlur();
  }

  _pushBuffer(name) {
    if (!this._buffers.has(name)) return;
    // +1 so that the upcoming pollTick() decrement leaves full bufferFrames ticks
    this._buffers.set(name, this.bufferFrames + 1);
  }

  _handleKeyDown(e) {
    const code = e.code;

    if (code === 'F1') {
      e.preventDefault();
      if (!e.repeat) {
        this._debugTogglePending = true;
      }
      return;
    }

    if (code === 'Tab' || code === 'Space' || code.startsWith('Arrow')) {
      e.preventDefault();
    }

    const isFresh = !e.repeat && !this._keys.has(code);
    this._keys.add(code);

    if (!isFresh) return;

    if (code === 'KeyJ') {
      this._startAttackHold();
    } else if (code === 'KeyK') {
      this._guardHeld = true;
      this._pushBuffer('deflect');
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this._pushBuffer('dodge');
    } else if (code === 'Space') {
      this._pushBuffer('jump');
    } else if (code === 'KeyC' || code === 'ControlLeft' || code === 'ControlRight') {
      this._crouchToggled = !this._crouchToggled;
      this._pushBuffer('crouch');
    } else if (code === 'KeyR') {
      this._pushBuffer('heal');
    } else if (code === 'KeyE') {
      this._pushBuffer('interact');
    } else if (code === 'Tab' || code === 'KeyQ') {
      this._pushBuffer('lockOn');
    }
  }

  _handleKeyUp(e) {
    const code = e.code;
    this._keys.delete(code);

    if (code === 'KeyJ' && !this._mouseButtons.has(0)) {
      this._endAttackHold();
    } else if (code === 'KeyK' && !this._mouseButtons.has(2)) {
      this._guardHeld = false;
    }
  }

  _handleMouseDown(e) {
    // Ignore clicks on start overlay buttons before pointer lock
    if (this._canvas && e.target !== this._canvas && !this._pointerLocked) {
      return;
    }
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
    }
    this._mouseButtons.add(e.button);

    if (e.button === 0) {
      this._startAttackHold();
    } else if (e.button === 2) {
      this._guardHeld = true;
      this._pushBuffer('deflect');
    } else if (e.button === 1) {
      this._pushBuffer('lockOn');
    }
  }

  _handleMouseUp(e) {
    this._mouseButtons.delete(e.button);

    if (e.button === 0 && !this._keys.has('KeyJ')) {
      this._endAttackHold();
    } else if (e.button === 2 && !this._keys.has('KeyK')) {
      this._guardHeld = false;
    }
  }

  _handleMouseMove(e) {
    if (!this._pointerLocked) return;
    // Clamp runaway spikes when pointer lock first engages
    const dx = Math.max(-180, Math.min(180, e.movementX || 0));
    const dy = Math.max(-180, Math.min(180, e.movementY || 0));
    this._rawMouseDx += dx;
    this._rawMouseDy += dy;
  }

  _handlePointerLockChange() {
    if (typeof document === 'undefined') return;
    this._pointerLocked = Boolean(
      this._canvas
        ? document.pointerLockElement === this._canvas
        : document.pointerLockElement
    );
    if (!this._pointerLocked) {
      this._mouseButtons.clear();
      if (!this._keys.has('KeyJ')) this._endAttackHold();
      if (!this._keys.has('KeyK')) this._guardHeld = false;
      this._rawMouseDx = 0;
      this._rawMouseDy = 0;
    }
  }

  _handleBlur() {
    this._keys.clear();
    this._mouseButtons.clear();
    this._endAttackHold();
    this._guardHeld = false;
    this._rawMouseDx = 0;
    this._rawMouseDy = 0;
  }

  _startAttackHold() {
    this._attackHeld = true;
    this._attackHoldFrames = 0;
    this._chargedEmitted = false;
    this._pushBuffer('attack');
  }

  _endAttackHold() {
    this._attackHeld = false;
    this._attackHoldFrames = 0;
    this._chargedEmitted = false;
  }

  pollTick() {
    // Decrement all buffered TTLs
    for (const [name, ttl] of this._buffers.entries()) {
      if (ttl > 0) {
        this._buffers.set(name, ttl - 1);
      }
    }

    // Track charged thrust hold duration
    if (this._attackHeld) {
      this._attackHoldFrames += 1;
      if (
        !this._chargedEmitted &&
        this._attackHoldFrames >= PLAYER_CONFIG.chargedThrustHoldFrames
      ) {
        this._chargedEmitted = true;
        this._buffers.set('chargedThrust', this.bufferFrames);
      }
    }

    // Compute normalized directional movement
    const right = (this._keys.has('KeyD') || this._keys.has('ArrowRight')) ? 1 : 0;
    const left = (this._keys.has('KeyA') || this._keys.has('ArrowLeft')) ? 1 : 0;
    const forward = (this._keys.has('KeyW') || this._keys.has('ArrowUp')) ? 1 : 0;
    const back = (this._keys.has('KeyS') || this._keys.has('ArrowDown')) ? 1 : 0;

    let mx = right - left;
    let mz = forward - back;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }

    this._moveX = mx;
    this._moveZ = mz;

    const shiftHeld = this._keys.has('ShiftLeft') || this._keys.has('ShiftRight');
    this._sprint = shiftHeld && len > 0.1;

    this._cameraYawDelta = -this._rawMouseDx * MOUSE_SENSITIVITY;
    this._cameraPitchDelta = -this._rawMouseDy * MOUSE_SENSITIVITY;
    this._rawMouseDx = 0;
    this._rawMouseDy = 0;
  }

  isDebugTogglePressed() {
    if (!this._debugTogglePending) return false;
    this._debugTogglePending = false;
    return true;
  }

  getState() {
    const s = this._stateObj;
    s.moveX = this._moveX;
    s.moveZ = this._moveZ;
    s.sprint = this._sprint;
    s.guardHeld = this._guardHeld;
    s.attackHeld = this._attackHeld;
    s.attackHoldFrames = this._attackHoldFrames;
    s.crouchToggled = this._crouchToggled;
    s.cameraYawDelta = this._cameraYawDelta;
    s.cameraPitchDelta = this._cameraPitchDelta;
    s.pointerLocked = this._pointerLocked;
    return s;
  }
}
