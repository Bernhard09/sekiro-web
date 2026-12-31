export const EVENTS = Object.freeze({
  COMBAT_DEFLECT: 'combat:deflect',
  COMBAT_BLOCK: 'combat:block',
  COMBAT_HIT: 'combat:hit',
  COMBAT_GUARD_BREAK: 'combat:guard_break',
  COMBAT_PERILOUS: 'combat:perilous',
  COMBAT_DEATHBLOW: 'combat:deathblow',
  COMBAT_MIKIRI: 'combat:mikiri',
  COMBAT_HEAD_STOMP: 'combat:head_stomp',
  PLAYER_RESURRECT: 'player:resurrect',
  PLAYER_HEAL: 'player:heal',
  STEALTH_SOUND: 'stealth:sound',
  STEALTH_AWARENESS: 'stealth:awareness',
  STEALTH_ALERT: 'stealth:alert',
  PLAYER_DIED: 'player:died',
  ACTOR_FOOTSTEP: 'actor:footstep',
  ACTOR_SWING: 'actor:swing',
  HITSTOP_REQUEST: 'hitstop:request',
  CAMERA_SHAKE: 'camera:shake',
  IDOL_REST: 'idol:rest',
});

export class EventBus {
  constructor() {
    this._listeners = new Map();
  }

  on(event, handler) {
    if (typeof handler !== 'function') return () => {};
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) {
      this._listeners.delete(event);
    }
  }

  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set || set.size === 0) return;
    for (const handler of [...set]) {
      handler(payload);
    }
  }

  clear() {
    this._listeners.clear();
  }
}

export const eventBus = new EventBus();
