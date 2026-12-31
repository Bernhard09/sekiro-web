import * as THREE from 'three';

import {
  FIXED_DT,
  HITSTOP_FRAMES,
  ACTIONS,
  FRAME_DATA,
  ATTACK_META,
  PERILOUS_TYPES,
} from './core/constants.js';
import { EVENTS, eventBus } from './core/eventBus.js';
import { createActorState } from './core/actorState.js';
import { FixedLoop } from './core/fixedLoop.js';
import { InputManager } from './core/input.js';

import { GameRenderer } from './render/renderer.js';
import { MoonlitEnvironment } from './render/environment.js';
import { CameraRig } from './render/cameraRig.js';
import { CombatVFX } from './render/vfx.js';
import { WorldBVH } from './physics/worldBVH.js';
import { resolveActorSeparation, SweptBladeDetector } from './physics/combatCollision.js';
import { CourtyardLevel } from './level/courtyardLevel.js';
import { HumanoidRig } from './rig/humanoidRig.js';

import { CombatStats } from './combat/combatStats.js';
import { DeflectSystem } from './combat/deflectSystem.js';
import { PlayerFSM } from './combat/playerFSM.js';
import { CombatResolver } from './combat/combatResolver.js';
import { GuardAI } from './ai/guardAI.js';
import { StealthDetection } from './stealth/detection.js';
import { BackstabSystem } from './stealth/backstab.js';
import { SoundEngine } from './audio/soundEngine.js';
import { HUD } from './ui/hud.js';
import { WorldMarkers } from './ui/worldMarkers.js';

function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function horizDist(a, b) {
  return Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
}

function isInsideAnyZone(pos, zones) {
  if (!pos || !Array.isArray(zones)) return false;
  const x = pos.x;
  const y = pos.y;
  const z = pos.z;
  for (let i = 0; i < zones.length; i += 1) {
    const z0 = zones[i];
    if (
      x >= z0.minX && x <= z0.maxX &&
      y >= z0.minY && y <= z0.maxY &&
      z >= z0.minZ && z <= z0.maxZ
    ) {
      return true;
    }
  }
  return false;
}

function isAttackActive(actor) {
  if (!actor || !actor.alive) return false;
  const fd = FRAME_DATA[actor.actionState];
  const meta = ATTACK_META[actor.actionState];
  if (!fd || !meta || typeof fd.startup !== 'number' || typeof fd.active !== 'number') {
    return false;
  }
  return actor.actionFrame >= fd.startup && actor.actionFrame < fd.startup + fd.active;
}

function isTrailActive(actor) {
  if (!actor || !actor.alive) return false;
  if (
    actor.actionState === ACTIONS.STEALTH_DEATHBLOW ||
    actor.actionState === ACTIONS.PLUNGE_DEATHBLOW ||
    actor.actionState === ACTIONS.DEATHBLOW
  ) {
    return actor.actionFrame >= 4 && actor.actionFrame <= 52;
  }
  const fd = FRAME_DATA[actor.actionState];
  const meta = ATTACK_META[actor.actionState];
  if (!fd || !meta || typeof fd.startup !== 'number' || typeof fd.active !== 'number') {
    return false;
  }
  const lead = meta.perilousType && meta.perilousType !== PERILOUS_TYPES.NONE ? 10 : 2;
  return (
    actor.actionFrame >= Math.max(0, fd.startup - lead) &&
    actor.actionFrame < fd.startup + fd.active + 3
  );
}

function requestPointerLockSafe(canvas) {
  if (!canvas || typeof canvas.requestPointerLock !== 'function') return;
  if (document.pointerLockElement === canvas) return;
  try {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  } catch {
    // Ignore synchronous rejection in restricted contexts
  }
}

function boot() {
  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud-root');
  const startOverlay = document.getElementById('start-overlay');

  if (!canvas || !hudRoot) {
    throw new Error('Missing #game-canvas or #hud-root in DOM');
  }

  // 1. Scene, Camera & Rendering Pipeline
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    56,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.12,
    260
  );

  const gameRenderer = new GameRenderer({
    canvas,
    scene,
    camera,
    width: window.innerWidth,
    height: window.innerHeight,
  });

  const environment = new MoonlitEnvironment(gameRenderer.renderer, scene);

  // 2. Static BVH World & 3-Guard Ashina Stealth Courtyard
  const worldBVH = new WorldBVH();
  const level = new CourtyardLevel(scene, worldBVH, environment);
  const shadowZones = level.getShadowZones();

  // 3. Combat, Stealth, Audio, VFX & UI Systems
  const stats = new CombatStats();
  const deflect = new DeflectSystem();
  const playerFSM = new PlayerFSM({ stats, deflect, eventBus });
  const resolver = new CombatResolver({ stats, eventBus });
  const bladeDetector = new SweptBladeDetector();
  const stealthDetection = new StealthDetection({ eventBus });
  const backstab = new BackstabSystem();

  const vfx = new CombatVFX(scene);
  vfx.bindEvents(eventBus);

  const soundEngine = new SoundEngine();
  soundEngine.bindEvents(eventBus);

  const hud = new HUD(hudRoot);
  const worldMarkers = new WorldMarkers(hudRoot);

  // 4. Player Actor, Shinobi Rig & Spring-Arm Camera
  const player = createActorState({
    id: 'player',
    faction: 'player',
    pos: {
      x: level.spawnPosition.x,
      y: level.spawnPosition.y,
      z: level.spawnPosition.z,
    },
    yaw: 0,
  });

  const shinobiRig = new HumanoidRig(scene, { variant: 'shinobi' });
  shinobiRig.setRenderTransform(player.pos.x, player.pos.y, player.pos.z, player.yaw);

  const cameraRig = new CameraRig(camera, { yaw: 0, pitch: 0.24 });
  cameraRig.snapTo(player.pos, 0);
  cameraRig.bindEvents(eventBus);

  // 5. 3-Guard Stealth Courtyard Enemies (Lookout, Patrol, Bridge Elite Sentry)
  const enemySpawns = level.getEnemySpawns();
  const enemyUnits = [];
  const enemies = [];
  const guardAIs = new Map();
  const rigByActorId = new Map([['player', shinobiRig]]);

  function createEnemyActor(spawn) {
    const isElite = spawn.variant === 'elite';
    const nodes = spawn.deathblowNodes ?? (isElite ? 2 : 1);
    const label =
      spawn.id === 'lookout'
        ? 'ASHIGARU LOOKOUT'
        : spawn.id === 'patrol'
          ? 'ASHIGARU PATROL'
          : isElite
            ? 'ASHINA ELITE SENTRY'
            : 'ASHIGARU GUARD';
    return createActorState({
      id: spawn.id,
      faction: 'enemy',
      variant: spawn.variant,
      name: label,
      pos: { x: spawn.pos.x, y: spawn.pos.y, z: spawn.pos.z },
      prevPos: { x: spawn.pos.x, y: spawn.pos.y, z: spawn.pos.z },
      yaw: spawn.yaw,
      prevYaw: spawn.yaw,
      radius: isElite ? 0.44 : 0.40,
      height: isElite ? 1.92 : 1.80,
      hp: isElite ? 135 : 95,
      maxHp: isElite ? 135 : 95,
      posture: 0,
      maxPosture: isElite ? 120 : 85,
      deathblowNodes: nodes,
      maxDeathblowNodes: nodes,
      resurrectionNodes: 0,
      maxResurrectionNodes: 0,
      awareness: 0,
      awarenessState: 'UNAWARE',
      lastKnownPos: null,
      investigateTimer: 0,
      loseLosTimer: 0,
      patrolWaypoints: Array.isArray(spawn.patrolWaypoints)
        ? spawn.patrolWaypoints.map((wp) => ({ x: wp.x, y: wp.y, z: wp.z }))
        : null,
      patrolIndex: 0,
      stealthManaged: true,
    });
  }

  for (const spawn of enemySpawns) {
    const actor = createEnemyActor(spawn);
    const rig = new HumanoidRig(scene, { variant: spawn.variant });
    rig.setRenderTransform(actor.pos.x, actor.pos.y, actor.pos.z, actor.yaw);
    const ai = new GuardAI({ stats, eventBus, variant: spawn.variant });

    enemyUnits.push({ spawn, actor, rig, ai });
    enemies.push(actor);
    guardAIs.set(actor.id, ai);
    rigByActorId.set(actor.id, rig);
  }

  stealthDetection.bindEvents(eventBus, () => enemies);

  function resetEnemies() {
    for (let i = 0; i < enemyUnits.length; i += 1) {
      const unit = enemyUnits[i];
      const fresh = createEnemyActor(unit.spawn);
      Object.assign(unit.actor, fresh);
      unit.actor.hitIds = new Set();
      unit.ai = new GuardAI({ stats, eventBus, variant: unit.spawn.variant });
      guardAIs.set(unit.actor.id, unit.ai);
      unit.rig.setRenderTransform(
        unit.actor.pos.x,
        unit.actor.pos.y,
        unit.actor.pos.z,
        unit.actor.yaw
      );
    }
  }

  // 6. Lock-on, Idol Respawn & Counter Target Queries
  let lockedEnemy = null;
  let deathOverlayShown = false;

  function setLockTarget(enemy) {
    lockedEnemy = enemy && enemy.alive ? enemy : null;
    player.lockedTargetId = lockedEnemy ? lockedEnemy.id : null;
    cameraRig.setLockedTarget(lockedEnemy);
  }

  function respawnAtIdol(bannerText = "SCULPTOR'S IDOL — RESTORED") {
    stats.restAtIdol(player);
    player.pos.x = level.spawnPosition.x;
    player.pos.y = level.spawnPosition.y;
    player.pos.z = level.spawnPosition.z;
    player.prevPos.x = level.spawnPosition.x;
    player.prevPos.y = level.spawnPosition.y;
    player.prevPos.z = level.spawnPosition.z;
    player.vel.x = 0;
    player.vel.y = 0;
    player.vel.z = 0;
    player.yaw = 0;
    player.prevYaw = 0;
    player.actionState = ACTIONS.IDLE;
    player.actionFrame = 0;
    player.actionDuration = 0;
    player.crouched = false;
    player.isGuarding = false;
    player.iFrames = 0;

    resetEnemies();
    setLockTarget(null);
    cameraRig.snapTo(player.pos, 0);

    if (deathOverlayShown) {
      deathOverlayShown = false;
      hud.showDeathOverlay({ visible: false });
    }

    eventBus.emit(EVENTS.IDOL_REST, {
      actorId: player.id,
      pos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
    });
    soundEngine.playHeal();
    hud.showBanner(bannerText, 2200);
  }

  function toggleLockOn() {
    if (lockedEnemy) {
      setLockTarget(null);
      return;
    }

    const camYaw = cameraRig.getYaw();
    const camFwdX = -Math.sin(camYaw);
    const camFwdZ = -Math.cos(camYaw);

    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (!e.alive) continue;
      const dx = e.pos.x - player.pos.x;
      const dz = e.pos.z - player.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 20.0) continue;

      const dot = dist > 0.01 ? (dx * camFwdX + dz * camFwdZ) / dist : 1;
      const score = dist - dot * 6.0;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }

    if (best) {
      setLockTarget(best);
    }
  }

  function findCombatTargets() {
    let deathblowTarget = null;
    let bestDbDist = 2.65;
    let mikiriTarget = null;
    let bestMikiriDist = 3.65;
    let stompTarget = null;
    let bestStompDist = 2.45;

    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (!e.alive) continue;
      const dist = horizDist(player, e);

      if (e.deathblowEligible && dist <= bestDbDist) {
        bestDbDist = dist;
        deathblowTarget = e;
      }

      if (
        e.actionState === ACTIONS.PERILOUS_THRUST &&
        e.actionFrame >= 22 &&
        e.actionFrame <= 45 &&
        dist <= bestMikiriDist
      ) {
        bestMikiriDist = dist;
        mikiriTarget = e;
      }

      const isSweep = e.actionState === ACTIONS.PERILOUS_SWEEP;
      const airborneNear = !player.grounded && (player.pos.y - e.pos.y >= 0.35);
      if ((isSweep || airborneNear) && dist <= bestStompDist) {
        bestStompDist = dist;
        stompTarget = e;
      }
    }

    return { deathblowTarget, mikiriTarget, stompTarget };
  }

  // 7. Input & Fixed 60Hz Loop
  const input = new InputManager();
  input.attach(canvas);

  let showDebug = false;
  let nearIdol = false;
  let elapsedSec = 0;
  let tickIndex = 0;
  let parrySide = 1;
  let activeDeathblowId = null;
  let activeStealthTarget = null;

  const interpPos = new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z);
  const worldWind = new THREE.Vector3(0.85, 0, 0.55);
  const allActors = [player, ...enemies];
  const IDOL_INTERACT_RADIUS_SQ = 3.2 * 3.2;
  const raycastLOS = (origin, dir, maxDist) => worldBVH.raycastStatic(origin, dir, maxDist);

  const loop = new FixedLoop({
    fixedDt: FIXED_DT,
    onPollInput: () => {
      input.pollTick();
      if (input.isDebugTogglePressed()) {
        showDebug = !showDebug;
      }
    },
    onFixedTick: (dt) => {
      tickIndex += 1;

      // Snapshot previous transforms for smooth render interpolation
      player.prevPos.x = player.pos.x;
      player.prevPos.y = player.pos.y;
      player.prevPos.z = player.pos.z;
      player.prevYaw = player.yaw;

      for (let i = 0; i < enemies.length; i += 1) {
        const e = enemies[i];
        e.prevPos.x = e.pos.x;
        e.prevPos.y = e.pos.y;
        e.prevPos.z = e.pos.z;
        e.prevYaw = e.yaw;
      }

      const inputState = input.getState();

      // Lock-on toggle & auto-clear
      if (inputState.consumeBuffer('lockOn')) {
        toggleLockOn();
      }
      if (lockedEnemy && (!lockedEnemy.alive || horizDist(player, lockedEnemy) > 22.0)) {
        setLockTarget(null);
      }

      cameraRig.applyInput(inputState.cameraYawDelta, inputState.cameraPitchDelta);

      // Update player shadow concealment
      player.insideShadow = isInsideAnyZone(player.pos, shadowZones);

      // Dead flow: E always respawns cleanly at Sculptor's Idol (LMB/J/R resurrects via PlayerFSM._tickDead)
      if (!player.alive) {
        const canResurrect = player.resurrectionNodes > 0 && !player.resurrectionLocked;
        if (!deathOverlayShown) {
          deathOverlayShown = true;
          hud.showDeathOverlay({
            visible: true,
            canResurrect,
            locked: Boolean(player.resurrectionLocked),
            nodes: player.resurrectionNodes || 0,
          });
        }
        if (inputState.consumeBuffer('interact')) {
          respawnAtIdol("SCULPTOR'S IDOL — AWAKENED");
          return;
        }
      } else if (deathOverlayShown) {
        deathOverlayShown = false;
        hud.showDeathOverlay({ visible: false });
      }

      // Sculptor's Idol rest interaction (when alive near Idol)
      const dxIdol = player.pos.x - level.idolPosition.x;
      const dzIdol = player.pos.z - level.idolPosition.z;
      nearIdol = player.alive && dxIdol * dxIdol + dzIdol * dzIdol <= IDOL_INTERACT_RADIUS_SQ;

      if (nearIdol && inputState.consumeBuffer('interact')) {
        stats.restAtIdol(player);
        resetEnemies();
        setLockTarget(null);
        eventBus.emit(EVENTS.IDOL_REST, {
          actorId: player.id,
          pos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
        });
        soundEngine.playHeal();
        hud.showBanner("SCULPTOR'S IDOL — RESTORED", 2200);
      }

      // Stealth Detection (FOV cones + throttled BVH LOS + concealment) & Backstab/Plunge queries
      stealthDetection.tick(enemies, player, { raycastLOS, dt, tickIndex });
      const stealthTarget = backstab.findStealthDeathblowTarget(player, enemies);
      activeStealthTarget = stealthTarget;

      // Combat Counter Targets (Combat Deathblow, Mikiri, Head Stomp)
      const { deathblowTarget, mikiriTarget, stompTarget } = findCombatTargets();
      activeDeathblowId = deathblowTarget ? deathblowTarget.id : null;

      // Tick Player FSM & fire crisp parry-raise impulse on entering GUARD!
      const prevPlayerAction = player.actionState;
      playerFSM.tick(player, inputState, cameraRig.getYaw(), dt, {
        lockedTarget: lockedEnemy,
        deathblowTarget,
        stealthTarget,
        mikiriTarget,
        stompTarget,
        resolver,
      });

      if (player.actionState === ACTIONS.GUARD && prevPlayerAction !== ACTIONS.GUARD) {
        shinobiRig.animator.triggerParryRaise(parrySide);
      }

      // Tick Guard AIs (respecting stealth awareness & patrol waypoints)
      for (let i = 0; i < enemyUnits.length; i += 1) {
        const unit = enemyUnits[i];
        const prevEnemyAction = unit.actor.actionState;
        unit.ai.tick(unit.actor, player, dt);
        if (unit.actor.actionState === ACTIONS.GUARD && prevEnemyAction !== ACTIONS.GUARD) {
          unit.rig.animator.triggerParryRaise(1);
        }
      }

      // Static BVH Capsule Collision for Player & Living Enemies
      worldBVH.resolveCapsule(player, dt);
      for (let i = 0; i < enemyUnits.length; i += 1) {
        const e = enemyUnits[i].actor;
        if (e.alive) {
          worldBVH.resolveCapsule(e, dt);
        }
      }

      // Soft Horizontal Actor Separation
      resolveActorSeparation(allActors);

      // Update Rigs' blade segments & swept katana ribbon trails
      shinobiRig.setRenderTransform(player.pos.x, player.pos.y, player.pos.z, player.yaw);
      const playerBlade = shinobiRig.getBladeWorldSegment();
      bladeDetector.updateActorBlade(player.id, playerBlade.base, playerBlade.tip);
      const isPlayerStealthExec =
        player.actionState === ACTIONS.STEALTH_DEATHBLOW ||
        player.actionState === ACTIONS.PLUNGE_DEATHBLOW ||
        player.actionState === ACTIONS.DEATHBLOW;
      vfx.updateBladeTrail(
        player.id,
        playerBlade.base,
        playerBlade.tip,
        isTrailActive(player),
        isPlayerStealthExec
      );

      for (let i = 0; i < enemyUnits.length; i += 1) {
        const unit = enemyUnits[i];
        const e = unit.actor;
        unit.rig.setRenderTransform(e.pos.x, e.pos.y, e.pos.z, e.yaw);
        const blade = unit.rig.getBladeWorldSegment();
        bladeDetector.updateActorBlade(e.id, blade.base, blade.tip);
        const isPerilous =
          e.actionState === ACTIONS.PERILOUS_THRUST ||
          e.actionState === ACTIONS.PERILOUS_SWEEP;
        vfx.updateBladeTrail(e.id, blade.base, blade.tip, isTrailActive(e), isPerilous);
      }

      // Swept Blade Hitbox Checks: Player -> Enemies
      if (isAttackActive(player)) {
        const baseMeta = ATTACK_META[player.actionState];
        const attackMeta = deflect.hasCounterSlashBonus()
          ? { ...baseMeta, postureDmg: Math.round(baseMeta.postureDmg * 1.15) }
          : baseMeta;

        for (let i = 0; i < enemyUnits.length; i += 1) {
          const unit = enemyUnits[i];
          const enemy = unit.actor;
          if (!enemy.alive) continue;

          const sweep = bladeDetector.checkSweepHit(player, enemy, attackMeta, 3);
          if (sweep.hit) {
            // Hitting an unaware/suspicious enemy immediately alerts them
            if (enemy.awarenessState !== 'ALERT') {
              enemy.awareness = 100;
              enemy.awarenessState = 'ALERT';
            }
            const res = resolver.resolveWeaponHit({
              attacker: player,
              defender: enemy,
              defenderAI: unit.ai,
              attackMeta,
              hitPos: sweep.hitPos,
              hitNormal: sweep.hitNormal,
            });
            if (res.outcome === 'HIT' && enemy.alive && !res.defenderPostureBroken) {
              unit.ai.enterHitstun(enemy);
            } else if (res.outcome === 'GUARD_BREAK' || res.defenderPostureBroken) {
              unit.ai.enterGuardBreak(enemy);
            }
            if (res.attackerPostureBroken && player.alive) {
              playerFSM.applyGuardBreak(player);
            }
          }
        }
      }

      // Swept Blade Hitbox Checks: Enemies -> Player
      for (let i = 0; i < enemyUnits.length; i += 1) {
        const unit = enemyUnits[i];
        const enemy = unit.actor;
        if (!enemy.alive || !isAttackActive(enemy)) continue;

        const attackMeta = ATTACK_META[enemy.actionState];
        const sweep = bladeDetector.checkSweepHit(enemy, player, attackMeta, 3);
        if (sweep.hit) {
          const res = resolver.resolveWeaponHit({
            attacker: enemy,
            defender: player,
            defenderDeflect: deflect,
            attackMeta,
            hitPos: sweep.hitPos,
            hitNormal: sweep.hitNormal,
          });
          if (res.outcome === 'HIT' && player.alive && !res.defenderPostureBroken) {
            playerFSM.applyHitstun(player);
          } else if (res.outcome === 'GUARD_BREAK' || res.defenderPostureBroken) {
            playerFSM.applyGuardBreak(player);
          }
          if (res.attackerPostureBroken && enemy.alive) {
            unit.ai.enterGuardBreak(enemy);
          }
        }
      }
    },
    onRender: (alpha, rawDt) => {
      elapsedSec += rawDt;

      // Smooth visual transform interpolation for player
      const ix = player.prevPos.x + (player.pos.x - player.prevPos.x) * alpha;
      const iy = player.prevPos.y + (player.pos.y - player.prevPos.y) * alpha;
      const iz = player.prevPos.z + (player.pos.z - player.prevPos.z) * alpha;
      const iyaw = lerpAngle(player.prevYaw, player.yaw, alpha);
      interpPos.set(ix, iy, iz);

      shinobiRig.setRenderTransform(ix, iy, iz, iyaw);
      shinobiRig.update(player, null, rawDt, worldWind);

      // Smooth visual interpolation & animation for enemies
      for (let i = 0; i < enemyUnits.length; i += 1) {
        const unit = enemyUnits[i];
        const e = unit.actor;
        const ex = e.prevPos.x + (e.pos.x - e.prevPos.x) * alpha;
        const ey = e.prevPos.y + (e.pos.y - e.prevPos.y) * alpha;
        const ez = e.prevPos.z + (e.pos.z - e.prevPos.z) * alpha;
        const eyaw = lerpAngle(e.prevYaw, e.yaw, alpha);
        unit.rig.setRenderTransform(ex, ey, ez, eyaw);
        unit.rig.update(e, null, rawDt, worldWind);
      }

      cameraRig.update(interpPos, player.crouched, worldBVH, rawDt);
      level.update(rawDt, elapsedSec, camera.position);
      environment.update(interpPos, camera.position, elapsedSec);
      vfx.update(rawDt);

      gameRenderer.render(rawDt);

      const renderStats = gameRenderer.getStats();
      hud.update(player, {
        fps: loop.getFps(),
        drawCalls: renderStats.drawCalls,
        cameraMode: cameraRig.getMode(),
        showDebug,
        spamCount: deflect.getSpamCount(),
        counterBonus: deflect.hasCounterSlashBonus(),
        nearIdol,
        insideGrass: player.insideGrass,
        insideShadow: player.insideShadow,
        lockedEnemy,
      });

      worldMarkers.update(enemies, {
        camera,
        lockedTargetId: lockedEnemy ? lockedEnemy.id : null,
        deathblowTargetId: activeDeathblowId,
        stealthTarget: activeStealthTarget,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      });
    },
  });

  // 8. Combat, Parry Impulse, Stealth & Resurrection Event Wiring
  eventBus.on(EVENTS.HITSTOP_REQUEST, (payload) => {
    loop.requestHitstop(payload?.frames ?? 3);
  });
  eventBus.on(EVENTS.COMBAT_DEFLECT, (payload) => {
    loop.requestHitstop(HITSTOP_FRAMES.DEFLECT);
    const defRig = rigByActorId.get(payload?.defenderId);
    if (defRig) {
      defRig.animator.triggerDeflectRecoil(parrySide);
    }
    parrySide = -parrySide;
  });
  eventBus.on(EVENTS.COMBAT_BLOCK, (payload) => {
    loop.requestHitstop(HITSTOP_FRAMES.BLOCK);
    const defRig = rigByActorId.get(payload?.defenderId);
    if (defRig) {
      defRig.animator.triggerBlockRecoil();
    }
  });
  eventBus.on(EVENTS.COMBAT_HIT, () => {
    loop.requestHitstop(HITSTOP_FRAMES.LIGHT_HIT);
  });
  eventBus.on(EVENTS.COMBAT_MIKIRI, () => {
    loop.requestHitstop(HITSTOP_FRAMES.MIKIRI);
  });
  eventBus.on(EVENTS.COMBAT_HEAD_STOMP, () => {
    loop.requestHitstop(HITSTOP_FRAMES.HEAD_STOMP);
  });
  eventBus.on(EVENTS.COMBAT_DEATHBLOW, (payload) => {
    loop.requestHitstop(HITSTOP_FRAMES.DEATHBLOW);
    hud.showBanner(payload?.isStealth ? 'STEALTH DEATHBLOW' : 'SHINOBI EXECUTION', 1600);
  });
  eventBus.on(EVENTS.COMBAT_PERILOUS, () => {
    hud.showPerilousKanji(750);
  });
  eventBus.on(EVENTS.PLAYER_RESURRECT, () => {
    deathOverlayShown = false;
    hud.showDeathOverlay({ visible: false });
    hud.showBanner('RESURRECTION', 1500);
    // Outward resurrection pulse staggers nearby enemies (< 3.5m)
    for (let i = 0; i < enemyUnits.length; i += 1) {
      const unit = enemyUnits[i];
      if (unit.actor.alive && horizDist(player, unit.actor) < 3.5) {
        unit.ai.enterHitstun(unit.actor, 28);
      }
    }
  });

  // 9. Start Overlay, Pointer Lock (promise-safe!) & Web Audio Gesture Unlock
  const enterGame = () => {
    if (startOverlay) {
      startOverlay.classList.add('hidden');
    }
    soundEngine.init();
    soundEngine.resume();
    requestPointerLockSafe(canvas);
  };

  if (startOverlay) {
    startOverlay.addEventListener('click', enterGame);
    startOverlay.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        enterGame();
      }
    });
  }

  canvas.addEventListener('click', () => {
    soundEngine.init();
    soundEngine.resume();
    requestPointerLockSafe(canvas);
  });

  // 10. Resize Handler
  window.addEventListener('resize', () => {
    gameRenderer.resize(window.innerWidth, window.innerHeight);
  });

  // 11. QA Debug Handle
  window.__GAME__ = {
    player,
    enemies,
    guardAIs,
    stats,
    deflect,
    resolver,
    bladeDetector,
    stealthDetection,
    backstab,
    eventBus,
    cameraRig,
    worldBVH,
    renderer: gameRenderer,
    level,
    rig: shinobiRig,
    enemyRigs: enemyUnits.map((u) => u.rig),
    vfx,
    hud,
    worldMarkers,
    soundEngine,
    loop,
  };

  loop.start();
}

boot();
