/**
 * Enemy Archetypes, Wave & Boss AI Director, Telegraphed Apostle Boss Attacks,
 * Ragdoll-like Dismemberment Chunks, and Soul Orb / Rage Shard Drops.
 */

import * as THREE from 'three';
import {
  ARENA_RADIUS,
  buildWavePlan,
  normalizeAngle,
  resolveArenaCollisions,
  resolveStrikeDamage,
} from './combatRules.js';

let NEXT_ENEMY_ID = 1;

export class EnemyDirector {
  constructor(gameScene, audio) {
    this.gameScene = gameScene;
    this.scene = gameScene.scene;
    this.audio = audio;

    this.enemies = [];
    this.debris = [];
    this.drops = [];
    this.telegraphs = [];

    this.wave = 1;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.maxAttackTokens = 3;

    this._initSharedAssets();
  }

  _initSharedAssets() {
    const ironTex = this.gameScene.textures.iron;

    this.mats = {
      swordsmanArmor: new THREE.MeshStandardMaterial({
        color: 0x585f6b,
        map: ironTex.map,
        roughness: 0.45,
        metalness: 0.72,
      }),
      knightArmor: new THREE.MeshStandardMaterial({
        color: 0x8f99a8,
        map: ironTex.map,
        roughness: 0.28,
        metalness: 0.88,
      }),
      knightShield: new THREE.MeshStandardMaterial({
        color: 0x3b4454,
        map: ironTex.map,
        roughness: 0.32,
        metalness: 0.82,
      }),
      ghoulSkin: new THREE.MeshStandardMaterial({
        color: 0x6b3a3e,
        roughness: 0.78,
        metalness: 0.08,
      }),
      apostleBody: new THREE.MeshStandardMaterial({
        color: 0x311e24,
        map: ironTex.map,
        roughness: 0.44,
        metalness: 0.55,
      }),
      apostleBone: new THREE.MeshStandardMaterial({
        color: 0xd4c7b4,
        roughness: 0.65,
        metalness: 0.12,
      }),
      crimsonCore: new THREE.MeshBasicMaterial({ color: 0xff2836 }),
      amberEye: new THREE.MeshBasicMaterial({ color: 0xffa630 }),
      bladeSteel: new THREE.MeshStandardMaterial({
        color: 0xcbd5e2,
        roughness: 0.24,
        metalness: 0.92,
      }),
      hitFlash: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      soulOrb: new THREE.MeshBasicMaterial({ color: 0x4ef5c8 }),
      rageShard: new THREE.MeshBasicMaterial({ color: 0xff2c3d }),
    };

    this.debrisGeo = new THREE.BoxGeometry(0.32, 0.38, 0.26);
    this.dropOrbGeo = new THREE.OctahedronGeometry(0.28, 1);
    this.dropShardGeo = new THREE.OctahedronGeometry(0.32, 0);
  }

  reset() {
    for (const e of this.enemies) {
      this.scene.remove(e.group);
    }
    this.enemies.length = 0;

    for (const d of this.debris) {
      this.scene.remove(d.mesh);
    }
    this.debris.length = 0;

    for (const dr of this.drops) {
      this.scene.remove(dr.mesh);
    }
    this.drops.length = 0;

    for (const tg of this.telegraphs) {
      this.scene.remove(tg.mesh);
      tg.mesh.material.dispose();
    }
    this.telegraphs.length = 0;

    this.spawnQueue.length = 0;
    this.wave = 1;
    this.spawnTimer = 0;
  }

  startWave(waveNumber) {
    this.wave = waveNumber;
    const plan = buildWavePlan(waveNumber);
    this.spawnQueue = [...plan.spawns];
    this.spawnTimer = 0.55;

    // Immediately materialize the opening vanguard (including Apostle Boss on boss waves)
    const immediateCount = plan.isBossWave ? 2 : 3;
    for (let i = 0; i < immediateCount && this.spawnQueue.length > 0; i++) {
      this._spawnEnemy(this.spawnQueue.shift());
    }

    if (plan.isBossWave) {
      this.audio.playDemonicRoar(true);
    }
    return plan;
  }

  isWaveCleared() {
    if (this.spawnQueue.length > 0) return false;
    for (const e of this.enemies) {
      if (e.alive) return false;
    }
    return true;
  }

  getActiveBoss() {
    for (const e of this.enemies) {
      if (e.alive && e.type === 'apostle') return e;
    }
    return null;
  }

  getStunnedBossInRange(px, pz, maxDist = 6.2) {
    const boss = this.getActiveBoss();
    if (!boss || !boss.stunned) return null;
    const dist = Math.hypot(boss.x - px, boss.z - pz);
    return dist <= maxDist ? boss : null;
  }

  getNearestEnemyPos(px, pz) {
    let best = null;
    let bestSq = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dSq = (e.x - px) ** 2 + (e.z - pz) ** 2;
      if (dSq < bestSq) {
        bestSq = dSq;
        best = e;
      }
    }
    return best;
  }

  _spawnEnemy(spec) {
    const id = NEXT_ENEMY_ID++;
    const isBoss = spec.type === 'apostle';

    // Spawn around outer courtyard perimeter (boss spawns dramatically beneath the North Cathedral Arch)
    let sx = 0;
    let sz = -16.5;
    if (!isBoss) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 14.5 + Math.random() * 5.0;
      sx = Math.cos(angle) * dist;
      sz = Math.sin(angle) * dist;
    }

    const group = new THREE.Group();
    group.position.set(sx, 0, sz);

    // Contact shadow disc
    const shadowSize = isBoss ? 2.5 : spec.type === 'knight' ? 1.1 : 0.82;
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(shadowSize, 18),
      new THREE.MeshBasicMaterial({
        map: this.gameScene.textures.contactShadow,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.022;
    group.add(shadow);

    const meshRefs = this._buildEnemyMesh(spec.type, group);
    this.scene.add(group);

    // Archetype stats
    let maxHp = 65;
    let speed = 4.5;
    let radius = 0.65;
    let attackDamage = 14;
    let scoreValue = 100;
    let shielded = false;

    if (spec.type === 'knight') {
      maxHp = 115;
      speed = 3.1;
      radius = 0.85;
      attackDamage = 22;
      scoreValue = 180;
      shielded = true;
    } else if (spec.type === 'ghoul') {
      maxHp = 48;
      speed = 6.7;
      radius = 0.58;
      attackDamage = 13;
      scoreValue = 120;
    } else if (spec.type === 'apostle') {
      maxHp = 680;
      speed = 3.6;
      radius = 1.65;
      attackDamage = 30;
      scoreValue = 1200;
    }

    maxHp = Math.round(maxHp * spec.hpScale);

    const enemy = {
      id,
      type: spec.type,
      group,
      meshRefs,
      x: sx,
      z: sz,
      vx: 0,
      vz: 0,
      facingYaw: 0,
      radius,
      hp: maxHp,
      maxHp,
      speed,
      attackDamage,
      scoreValue,
      shielded,
      alive: true,
      koTimer: 0,
      aiState: 'approach', // approach | flank | windup | strike | leap | recover | stagger | charge_windup | charge | slam_windup | stunned
      aiTimer: 0.4 + Math.random() * 0.7,
      flankSign: Math.random() > 0.5 ? 1 : -1,
      hitFlash: 0,
      hasDealtDamage: false,
      posture: 0,
      postureMax: isBoss ? 140 : 999,
      stunned: false,
      stunTimer: 0,
      hasTriggeredThresholdStun: false,
      walkCycle: Math.random() * 6,
      targetX: 0,
      targetZ: 0,
    };

    // Spawn dark portal ember burst
    this.gameScene.particles.burst(sx, 1.2, sz, isBoss ? 38 : 12, {
      speedMin: 1.5,
      speedMax: isBoss ? 9 : 4.5,
      r: 0.85,
      g: 0.14,
      b: 0.2,
    });

    this.enemies.push(enemy);
  }

  _buildEnemyMesh(type, rootGroup) {
    const body = new THREE.Group();
    rootGroup.add(body);
    const cast = !this.gameScene.isSoftwareGl;
    const refs = { body, flashMeshes: [], rightArm: null, leftArm: null, shieldMesh: null, stunHalo: null };

    if (type === 'swordsman') {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.76, 0.38), this.mats.swordsmanArmor);
      torso.position.y = 1.28;
      torso.castShadow = cast;
      const legs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.86, 0.3), this.mats.swordsmanArmor);
      legs.position.y = 0.44;
      const helm = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.46, 6), this.mats.swordsmanArmor);
      helm.position.y = 1.92;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.18), this.mats.amberEye);
      visor.position.set(0, 1.78, 0.15);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.42, 1.52, 0);
      const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.18), this.mats.swordsmanArmor);
      armMesh.position.y = -0.22;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.45, 0.16), this.mats.bladeSteel);
      blade.position.set(0, -0.45, 0.48);
      blade.rotation.x = Math.PI * 0.45;
      rightArm.add(armMesh, blade);

      body.add(torso, legs, helm, visor, rightArm);
      refs.rightArm = rightArm;
      refs.flashMeshes.push(torso, helm);
    } else if (type === 'knight') {
      // Heavy Armored Knight with towering kite shield
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.96, 0.56), this.mats.knightArmor);
      torso.position.y = 1.42;
      torso.castShadow = cast;
      const legs = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.92, 0.44), this.mats.knightArmor);
      legs.position.y = 0.46;
      const helm = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.46), this.mats.knightArmor);
      helm.position.y = 2.15;
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.35, 0.52), this.mats.crimsonCore);
      crest.position.y = 2.48;

      const leftArm = new THREE.Group();
      leftArm.position.set(-0.62, 1.55, 0.2);
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.42, 0.86), this.mats.knightShield);
      shield.position.set(0, -0.25, 0.32);
      shield.rotation.y = Math.PI * 0.42;
      shield.castShadow = cast;
      leftArm.add(shield);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.62, 1.62, 0);
      const maceShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.65, 6), this.mats.knightArmor);
      maceShaft.position.set(0, -0.25, 0.45);
      maceShaft.rotation.x = Math.PI * 0.42;
      const maceHead = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), this.mats.bladeSteel);
      maceHead.position.set(0, -0.05, 1.2);
      rightArm.add(maceShaft, maceHead);

      body.add(torso, legs, helm, crest, leftArm, rightArm);
      refs.rightArm = rightArm;
      refs.leftArm = leftArm;
      refs.shieldMesh = shield;
      refs.flashMeshes.push(torso, helm);
    } else if (type === 'ghoul') {
      // Hunched swift Demonic Ghoul
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.72), this.mats.ghoulSkin);
      torso.position.set(0, 0.88, 0.08);
      torso.rotation.x = 0.45;
      torso.castShadow = cast;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.42), this.mats.ghoulSkin);
      head.position.set(0, 1.15, 0.46);
      const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.08), this.mats.crimsonCore);
      eyes.position.set(0, 1.18, 0.66);
      const spine1 = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.38, 4), this.mats.apostleBone);
      spine1.position.set(0, 1.24, -0.15);
      spine1.rotation.x = -0.4;

      const rightArm = new THREE.Group();
      rightArm.position.set(0.38, 0.92, 0.2);
      const clawR = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.78, 4), this.mats.ghoulSkin);
      clawR.position.set(0, -0.35, 0.18);
      clawR.rotation.x = 0.35;
      rightArm.add(clawR);

      const leftArm = new THREE.Group();
      leftArm.position.set(-0.38, 0.92, 0.2);
      const clawL = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.78, 4), this.mats.ghoulSkin);
      clawL.position.set(0, -0.35, 0.18);
      clawL.rotation.x = 0.35;
      leftArm.add(clawL);

      body.add(torso, head, eyes, spine1, rightArm, leftArm);
      refs.rightArm = rightArm;
      refs.leftArm = leftArm;
      refs.flashMeshes.push(torso, head);
    } else if (type === 'apostle') {
      // Towering 4-Armed Apostle Boss (~4.4m tall)
      const pelvis = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.35, 1.1), this.mats.apostleBody);
      pelvis.position.y = 0.95;
      const torso = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.85, 1.35), this.mats.apostleBody);
      torso.position.y = 2.45;
      torso.castShadow = cast;
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), this.mats.crimsonCore);
      core.position.set(0, 2.45, 0.68);

      const skull = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.05, 0.98), this.mats.apostleBone);
      skull.position.set(0, 3.82, 0.18);
      const hornGeo = new THREE.ConeGeometry(0.22, 1.35, 5);
      const lHorn = new THREE.Mesh(hornGeo, this.mats.apostleBone);
      lHorn.position.set(-0.56, 4.42, 0.05);
      lHorn.rotation.z = 0.55;
      const rHorn = new THREE.Mesh(hornGeo, this.mats.apostleBone);
      rHorn.position.set(0.56, 4.42, 0.05);
      rHorn.rotation.z = -0.55;
      const bossEyes = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.15), this.mats.crimsonCore);
      bossEyes.position.set(0, 3.85, 0.68);

      // Upper giant cleaver arms
      const rightArm = new THREE.Group();
      rightArm.position.set(1.38, 3.05, 0);
      const rBicep = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.5, 0.52), this.mats.apostleBody);
      rBicep.position.y = -0.6;
      const rCleaver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.1, 0.52), this.mats.bladeSteel);
      rCleaver.position.set(0, -1.2, 1.25);
      rCleaver.rotation.x = Math.PI * 0.42;
      rCleaver.castShadow = cast;
      rightArm.add(rBicep, rCleaver);

      const leftArm = new THREE.Group();
      leftArm.position.set(-1.38, 3.05, 0);
      const lBicep = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.5, 0.52), this.mats.apostleBody);
      lBicep.position.y = -0.6;
      const lCleaver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.1, 0.52), this.mats.bladeSteel);
      lCleaver.position.set(0, -1.2, 1.25);
      lCleaver.rotation.x = Math.PI * 0.42;
      lCleaver.castShadow = cast;
      leftArm.add(lBicep, lCleaver);

      // Lower demonic claw arms
      const lowerL = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.65, 5), this.mats.apostleBone);
      lowerL.position.set(-1.2, 1.9, 0.72);
      lowerL.rotation.set(0.9, 0, 0.35);
      const lowerR = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.65, 5), this.mats.apostleBone);
      lowerR.position.set(1.2, 1.9, 0.72);
      lowerR.rotation.set(0.9, 0, -0.35);

      // Stunned execution halo ring (visible when Staggered for V Finisher!)
      const stunHalo = new THREE.Mesh(
        new THREE.RingGeometry(1.75, 2.25, 28),
        new THREE.MeshBasicMaterial({
          color: 0xff2c3a,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      stunHalo.rotation.x = -Math.PI / 2;
      stunHalo.position.y = 0.09;
      stunHalo.visible = false;

      body.add(pelvis, torso, core, skull, lHorn, rHorn, bossEyes, rightArm, leftArm, lowerL, lowerR);
      rootGroup.add(stunHalo);
      refs.rightArm = rightArm;
      refs.leftArm = leftArm;
      refs.stunHalo = stunHalo;
      refs.flashMeshes.push(torso, skull);
    }

    return refs;
  }

  _spawnTelegraphCircle(x, z, radius, duration) {
    const mat = new THREE.MeshBasicMaterial({
      map: this.gameScene.textures.rune,
      color: 0xff3038,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.055, z);
    this.scene.add(mesh);
    this.telegraphs.push({ mesh, age: 0, duration, maxRadius: radius });
  }

  applyDamage(enemy, opts) {
    if (!enemy.alive) return null;

    const result = resolveStrikeDamage({
      baseDamage: opts.damage,
      damageMult: 1.0,
      isBerserk: !!opts.isBerserk,
      breaksGuard: !!opts.breaksGuard,
      targetShielded: enemy.shielded,
      targetFacingAngle: enemy.facingYaw,
      strikeFromX: opts.fromX,
      strikeFromZ: opts.fromZ,
      targetX: enemy.x,
      targetZ: enemy.z,
    });

    // Guard break strips the Armored Knight's tower shield!
    if (result.guardBroken) {
      enemy.shielded = false;
      if (enemy.meshRefs.shieldMesh) {
        enemy.meshRefs.shieldMesh.visible = false;
        this._spawnDebris(enemy.x, 1.3, enemy.z, 2, this.mats.knightShield);
      }
      enemy.aiState = 'stagger';
      enemy.aiTimer = 0.65;
    }

    enemy.hp = Math.max(0, enemy.hp - result.damage);
    enemy.hitFlash = 0.09;

    // Knockback away from strike source
    const dx = enemy.x - opts.fromX;
    const dz = enemy.z - opts.fromZ;
    const dist = Math.hypot(dx, dz) || 1;
    const kbResist = enemy.type === 'apostle' ? 0.16 : enemy.type === 'knight' ? 0.45 : 1.0;
    const kb = (opts.knockback || 6) * kbResist * (result.blocked ? 0.3 : 1.0);
    enemy.vx += (dx / dist) * kb;
    enemy.vz += (dz / dist) * kb;

    // Posture / stagger handling
    if (enemy.type === 'apostle' && !enemy.stunned) {
      enemy.posture += result.damage * (opts.breaksGuard ? 1.4 : 0.75);
      const belowThreshold = enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.35 && !enemy.hasTriggeredThresholdStun;
      if (enemy.posture >= enemy.postureMax || belowThreshold) {
        enemy.posture = 0;
        enemy.stunned = true;
        enemy.stunTimer = 6.5;
        enemy.aiState = 'stunned';
        if (belowThreshold) enemy.hasTriggeredThresholdStun = true;
        if (enemy.meshRefs.stunHalo) enemy.meshRefs.stunHalo.visible = true;
        this.audio.playDemonicRoar(true);
      }
    } else if (!result.blocked && (opts.stagger || opts.breaksGuard || result.damage >= 26)) {
      if (enemy.type !== 'apostle') {
        enemy.aiState = 'stagger';
        enemy.aiTimer = 0.34;
      }
    }

    // Visual particle burst on hit
    this.gameScene.particles.burst(enemy.x, enemy.type === 'apostle' ? 2.2 : 1.25, enemy.z, result.blocked ? 10 : 18, {
      speedMin: 2.5,
      speedMax: 9,
      r: result.blocked ? 1.0 : 0.92,
      g: result.blocked ? 0.85 : 0.08,
      b: result.blocked ? 0.35 : 0.12,
      lifeMin: 0.25,
      lifeMax: 0.58,
    });

    let killed = false;
    if (enemy.hp <= 0) {
      killed = true;
      this._killEnemy(enemy, result.heavyDismember || !!opts.isExecution);
    }

    return {
      ...result,
      killed,
      scoreValue: killed ? enemy.scoreValue : 0,
    };
  }

  executeBoss(boss) {
    if (!boss || !boss.alive) return null;
    boss.hp = 0;
    this._killEnemy(boss, true);
    this.audio.playDemonicRoar(true);
    this.audio.playClangHit(true, false);
    this.gameScene.addTrauma(0.92, 0, 1, 0);
    this.gameScene.kickFov(8);
    return { scoreValue: boss.scoreValue + 500 };
  }

  _killEnemy(enemy, dismember) {
    enemy.alive = false;
    enemy.koTimer = dismember ? 0.12 : 0.42;
    if (enemy.meshRefs.stunHalo) enemy.meshRefs.stunHalo.visible = false;

    if (dismember) {
      // Split enemy into flying ragdoll-like armor/limb parts + massive blood/ember burst
      const count = enemy.type === 'apostle' ? 12 : 5;
      const mat =
        enemy.type === 'apostle'
          ? this.mats.apostleBody
          : enemy.type === 'knight'
          ? this.mats.knightArmor
          : enemy.type === 'ghoul'
          ? this.mats.ghoulSkin
          : this.mats.swordsmanArmor;

      this._spawnDebris(enemy.x, enemy.type === 'apostle' ? 2.1 : 1.1, enemy.z, count, mat);
      this.gameScene.particles.burst(enemy.x, 1.3, enemy.z, enemy.type === 'apostle' ? 52 : 26, {
        speedMin: 4,
        speedMax: 13,
        upMin: 2.5,
        upMax: 9,
        r: 0.95,
        g: 0.06,
        b: 0.1,
        lifeMin: 0.4,
        lifeMax: 0.95,
      });
    }

    // Drop Soul Orbs (restore HP) and Rage Shards (restore Berserk gauge)
    const dropCount = enemy.type === 'apostle' ? 4 : Math.random() < 0.65 ? 1 : 0;
    for (let i = 0; i < dropCount; i++) {
      const isRage = enemy.type === 'apostle' ? i % 2 === 0 : Math.random() < 0.55;
      this._spawnDrop(
        enemy.x + (Math.random() - 0.5) * 1.1,
        enemy.z + (Math.random() - 0.5) * 1.1,
        isRage ? 'rage' : 'soul'
      );
    }
  }

  _spawnDebris(x, y, z, count, mat) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      mesh.position.set(x + (Math.random() - 0.5) * 0.6, y + Math.random() * 0.5, z + (Math.random() - 0.5) * 0.6);
      mesh.scale.setScalar(0.6 + Math.random() * 0.7);
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 7;
      this.debris.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 4.5 + Math.random() * 5.5,
        vz: Math.sin(angle) * spd,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        life: 1.35 + Math.random() * 0.65,
      });
    }
  }

  _spawnDrop(x, z, kind) {
    const mesh = new THREE.Mesh(
      kind === 'rage' ? this.dropShardGeo : this.dropOrbGeo,
      kind === 'rage' ? this.mats.rageShard : this.mats.soulOrb
    );
    mesh.position.set(x, 0.72, z);
    this.scene.add(mesh);
    this.drops.push({
      kind,
      mesh,
      x,
      z,
      age: 0,
      maxAge: 16,
    });
  }

  update(dt, player, pillars, onPlayerDamaged, onPickup) {
    // Process wave spawn queue smoothly
    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const next = this.spawnQueue.shift();
        this._spawnEnemy(next);
        this.spawnTimer = next.type === 'apostle' ? 1.1 : 0.42;
      }
    }

    const pPos = player.getPosition();

    // Count currently active crowd attackers for attack-token fairness
    let activeAttackers = 0;
    for (const e of this.enemies) {
      if (
        e.alive &&
        e.type !== 'apostle' &&
        (e.aiState === 'windup' || e.aiState === 'strike' || e.aiState === 'leap')
      ) {
        activeAttackers++;
      }
    }

    // Update each enemy
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (!e.alive) {
        e.koTimer -= dt;
        // KO topple / dissolve transition
        e.meshRefs.body.rotation.x = THREE.MathUtils.lerp(e.meshRefs.body.rotation.x, -1.45, 1 - Math.exp(-10 * dt));
        e.meshRefs.body.scale.multiplyScalar(Math.max(0.01, 1 - dt * 2.2));
        if (e.koTimer <= 0) {
          this.scene.remove(e.group);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // Hit-flash white emissive feedback
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        for (const m of e.meshRefs.flashMeshes) {
          if (!m.userData.origMat) m.userData.origMat = m.material;
          m.material = e.hitFlash > 0 ? this.mats.hitFlash : m.userData.origMat;
        }
      }

      const dx = pPos.x - e.x;
      const dz = pPos.z - e.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const angleToPlayer = Math.atan2(dx, dz);

      // Decay knockback velocity
      e.vx *= Math.exp(-9 * dt);
      e.vz *= Math.exp(-9 * dt);

      let moveX = 0;
      let moveZ = 0;

      if (e.aiState === 'stagger') {
        e.aiTimer -= dt;
        e.meshRefs.body.rotation.x = -0.22;
        if (e.aiTimer <= 0) {
          e.aiState = 'approach';
          e.meshRefs.body.rotation.x = 0;
        }
      } else if (e.aiState === 'stunned') {
        // Boss kneeling stunned state awaiting Finisher Execution!
        e.stunTimer -= dt;
        e.meshRefs.body.position.y = -0.55;
        e.meshRefs.body.rotation.x = 0.32;
        if (e.meshRefs.stunHalo) {
          e.meshRefs.stunHalo.rotation.z += dt * 2.5;
          const pulse = 1 + Math.sin(performance.now() * 0.009) * 0.12;
          e.meshRefs.stunHalo.scale.set(pulse, pulse, 1);
        }
        if (e.stunTimer <= 0) {
          e.stunned = false;
          e.aiState = 'approach';
          e.meshRefs.body.position.y = 0;
          e.meshRefs.body.rotation.x = 0;
          if (e.meshRefs.stunHalo) e.meshRefs.stunHalo.visible = false;
        }
      } else if (e.type === 'apostle') {
        // === TOWERING APOSTLE BOSS AI ===
        this._updateBossAI(e, dt, dx, dz, dist, dirX, dirZ, angleToPlayer, player, onPlayerDamaged);
      } else if (e.type === 'ghoul') {
        // === FAST DEMONIC GHOUL: WEAVE + TELEGRAPHED LEAP ATTACK ===
        const yawDiff = normalizeAngle(angleToPlayer - e.facingYaw);
        e.facingYaw += yawDiff * (1 - Math.exp(-10 * dt));

        if (e.aiState === 'approach') {
          if (dist > 6.8) {
            moveX = dirX * e.speed;
            moveZ = dirZ * e.speed;
          } else {
            // Weave sideways before leaping
            moveX = (-dirZ * e.flankSign * 0.8 + dirX * 0.35) * e.speed;
            moveZ = (dirX * e.flankSign * 0.8 + dirZ * 0.35) * e.speed;
            e.aiTimer -= dt;
            if (e.aiTimer <= 0 && activeAttackers < this.maxAttackTokens) {
              activeAttackers++;
              e.aiState = 'windup';
              e.aiTimer = 0.42;
              e.targetX = pPos.x;
              e.targetZ = pPos.z;
              e.hasDealtDamage = false;
              this.audio.playDemonicRoar(false);
            }
          }
        } else if (e.aiState === 'windup') {
          e.aiTimer -= dt;
          e.meshRefs.body.position.y = -0.25;
          e.meshRefs.body.scale.set(1.18, 0.78, 1.18);
          if (e.aiTimer <= 0) {
            e.aiState = 'leap';
            e.aiTimer = 0.36;
            e.meshRefs.body.scale.set(0.88, 1.22, 0.88);
          }
        } else if (e.aiState === 'leap') {
          e.aiTimer -= dt;
          const leapSpd = 15.5;
          moveX = Math.sin(e.facingYaw) * leapSpd;
          moveZ = Math.cos(e.facingYaw) * leapSpd;
          e.meshRefs.body.position.y = Math.sin((e.aiTimer / 0.36) * Math.PI) * 1.45;
          if (!e.hasDealtDamage && dist < e.radius + player.radius + 0.75) {
            e.hasDealtDamage = true;
            onPlayerDamaged(e.attackDamage, e.x, e.z, e);
          }
          if (e.aiTimer <= 0) {
            e.meshRefs.body.position.y = 0;
            e.meshRefs.body.scale.set(1, 1, 1);
            e.aiState = 'recover';
            e.aiTimer = 0.65;
          }
        } else if (e.aiState === 'recover') {
          e.aiTimer -= dt;
          if (e.aiTimer <= 0) {
            e.aiState = 'approach';
            e.aiTimer = 0.9 + Math.random() * 0.7;
          }
        }
      } else {
        // === POSSESSED SWORDSMAN (Flanking AI) & ARMORED KNIGHT (Shielded Front AI) ===
        const yawDiff = normalizeAngle(angleToPlayer - e.facingYaw);
        e.facingYaw += yawDiff * (1 - Math.exp(-8 * dt));

        const desiredRange = e.type === 'knight' ? 2.45 : 2.15;

        if (e.aiState === 'approach') {
          if (dist > desiredRange + 0.5) {
            const flankWeight = e.type === 'swordsman' ? 0.42 : 0.12;
            moveX = (dirX - dirZ * e.flankSign * flankWeight) * e.speed;
            moveZ = (dirZ + dirX * e.flankSign * flankWeight) * e.speed;
          } else {
            // Orbit flank waiting for attack token
            moveX = -dirZ * e.flankSign * e.speed * 0.62;
            moveZ = dirX * e.flankSign * e.speed * 0.62;
            e.aiTimer -= dt;
            if (e.aiTimer <= 0 && activeAttackers < this.maxAttackTokens) {
              activeAttackers++;
              e.aiState = 'windup';
              e.aiTimer = e.type === 'knight' ? 0.56 : 0.42;
              e.hasDealtDamage = false;
            }
          }
        } else if (e.aiState === 'windup') {
          e.aiTimer -= dt;
          if (e.meshRefs.rightArm) {
            e.meshRefs.rightArm.rotation.x = THREE.MathUtils.lerp(e.meshRefs.rightArm.rotation.x, -2.3, 1 - Math.exp(-12 * dt));
          }
          if (e.aiTimer <= 0) {
            e.aiState = 'strike';
            e.aiTimer = 0.24;
          }
        } else if (e.aiState === 'strike') {
          e.aiTimer -= dt;
          moveX = Math.sin(e.facingYaw) * 4.2;
          moveZ = Math.cos(e.facingYaw) * 4.2;
          if (e.meshRefs.rightArm) {
            e.meshRefs.rightArm.rotation.x = THREE.MathUtils.lerp(e.meshRefs.rightArm.rotation.x, 0.75, 1 - Math.exp(-24 * dt));
          }
          if (!e.hasDealtDamage && dist < desiredRange + 0.85) {
            e.hasDealtDamage = true;
            onPlayerDamaged(e.attackDamage, e.x, e.z, e);
          }
          if (e.aiTimer <= 0) {
            e.aiState = 'recover';
            e.aiTimer = e.type === 'knight' ? 0.95 : 0.65;
          }
        } else if (e.aiState === 'recover') {
          e.aiTimer -= dt;
          if (e.meshRefs.rightArm) {
            e.meshRefs.rightArm.rotation.x = THREE.MathUtils.lerp(e.meshRefs.rightArm.rotation.x, -0.2, 1 - Math.exp(-8 * dt));
          }
          if (e.aiTimer <= 0) {
            e.aiState = 'approach';
            e.aiTimer = 0.5 + Math.random() * 0.7;
          }
        }
      }

      // Soft separation between enemies so crowds don't stack into one point
      let sepX = 0;
      let sepZ = 0;
      for (let j = 0; j < this.enemies.length; j++) {
        if (i === j) continue;
        const other = this.enemies[j];
        if (!other.alive) continue;
        const sdx = e.x - other.x;
        const sdz = e.z - other.z;
        const minSep = e.radius + other.radius + 0.35;
        const dSq = sdx * sdx + sdz * sdz;
        if (dSq < minSep * minSep && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const push = ((minSep - d) / minSep) * 4.2;
          sepX += (sdx / d) * push;
          sepZ += (sdz / d) * push;
        }
      }

      // Integrate non-boss movement (boss handles its own move integration inside _updateBossAI)
      if (e.type !== 'apostle') {
        const nextX = e.x + (moveX + e.vx + sepX) * dt;
        const nextZ = e.z + (moveZ + e.vz + sepZ) * dt;
        const clamped = resolveArenaCollisions(nextX, nextZ, e.radius, pillars);
        e.x = clamped.x;
        e.z = clamped.z;
      } else {
        const clamped = resolveArenaCollisions(e.x + e.vx * dt, e.z + e.vz * dt, e.radius, pillars);
        e.x = clamped.x;
        e.z = clamped.z;
      }

      e.group.position.set(e.x, 0, e.z);
      e.group.rotation.y = e.facingYaw;

      // Subtle bob during walk
      const spd = Math.hypot(moveX, moveZ);
      if (spd > 0.4 && e.aiState === 'approach') {
        e.walkCycle += dt * spd * 1.4;
        e.meshRefs.body.position.y = Math.abs(Math.sin(e.walkCycle)) * 0.1;
      }
    }

    // Update flying dismemberment chunks
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.vy -= 18 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      if (d.mesh.position.y < 0.16) {
        d.mesh.position.y = 0.16;
        d.vy *= -0.35;
        d.vx *= 0.65;
        d.vz *= 0.65;
      }
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.debris.splice(i, 1);
      }
    }

    // Update Soul Orbs & Rage Shards drops
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const dr = this.drops[i];
      dr.age += dt;
      dr.mesh.rotation.y += dt * 3.0;
      dr.mesh.position.y = 0.72 + Math.sin(dr.age * 4.5) * 0.16;

      // Magnetically pull toward player when nearby
      const ddx = pPos.x - dr.x;
      const ddz = pPos.z - dr.z;
      const dist = Math.hypot(ddx, ddz);
      if (dist < 4.5 && dist > 0.05) {
        const pull = (1 - dist / 4.5) * 11 * dt;
        dr.x += (ddx / dist) * pull;
        dr.z += (ddz / dist) * pull;
        dr.mesh.position.x = dr.x;
        dr.mesh.position.z = dr.z;
      }

      if (dist < 1.15) {
        onPickup(dr.kind);
        this.scene.remove(dr.mesh);
        this.drops.splice(i, 1);
        continue;
      }

      if (dr.age >= dr.maxAge) {
        this.scene.remove(dr.mesh);
        this.drops.splice(i, 1);
      }
    }

    // Update boss ground-slam telegraph rings
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      tg.age += dt;
      const u = Math.min(1, tg.age / tg.duration);
      tg.mesh.scale.setScalar(0.35 + u * 0.65);
      tg.mesh.rotation.z += dt * 2.2;
      tg.mesh.material.opacity = 0.45 + u * 0.5;
      if (tg.age >= tg.duration) {
        this.scene.remove(tg.mesh);
        tg.mesh.material.dispose();
        this.telegraphs.splice(i, 1);
      }
    }
  }

  _updateBossAI(e, dt, dx, dz, dist, dirX, dirZ, angleToPlayer, player, onPlayerDamaged) {
    const pPos = player.getPosition();

    if (e.aiState === 'approach') {
      const yawDiff = normalizeAngle(angleToPlayer - e.facingYaw);
      e.facingYaw += yawDiff * (1 - Math.exp(-5.5 * dt));

      if (dist > 4.2) {
        e.x += dirX * e.speed * dt;
        e.z += dirZ * e.speed * dt;
      }
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.hasDealtDamage = false;
        if (dist < 6.8) {
          // Telegraphed Crimson Ground-Slam AoE!
          e.aiState = 'slam_windup';
          e.aiTimer = 0.92;
          e.targetX = e.x + Math.sin(e.facingYaw) * 2.2;
          e.targetZ = e.z + Math.cos(e.facingYaw) * 2.2;
          this._spawnTelegraphCircle(e.targetX, e.targetZ, 5.4, 0.92);
          this.audio.playDemonicRoar(true);
        } else {
          // Furious Boss Charge Attack!
          e.aiState = 'charge_windup';
          e.aiTimer = 0.68;
          e.facingYaw = angleToPlayer;
          this._spawnTelegraphCircle(e.x + dirX * 5.0, e.z + dirZ * 5.0, 2.8, 0.68);
          this.audio.playDemonicRoar(true);
        }
      }
    } else if (e.aiState === 'slam_windup') {
      e.aiTimer -= dt;
      if (e.meshRefs.rightArm && e.meshRefs.leftArm) {
        e.meshRefs.rightArm.rotation.x = THREE.MathUtils.lerp(e.meshRefs.rightArm.rotation.x, -2.55, 1 - Math.exp(-8 * dt));
        e.meshRefs.leftArm.rotation.x = THREE.MathUtils.lerp(e.meshRefs.leftArm.rotation.x, -2.55, 1 - Math.exp(-8 * dt));
      }
      if (e.aiTimer <= 0) {
        // Execute AoE ground slam!
        if (e.meshRefs.rightArm && e.meshRefs.leftArm) {
          e.meshRefs.rightArm.rotation.x = 0.65;
          e.meshRefs.leftArm.rotation.x = 0.65;
        }
        this.audio.playCannonBlast();
        this.gameScene.addTrauma(0.75, 0, 1, 0);
        this.gameScene.particles.burst(e.targetX, 0.4, e.targetZ, 38, {
          speedMin: 4,
          speedMax: 13,
          upMin: 2,
          upMax: 8,
          r: 1.0,
          g: 0.22,
          b: 0.14,
        });
        const slamDist = Math.hypot(pPos.x - e.targetX, pPos.z - e.targetZ);
        if (slamDist <= 5.4 + player.radius) {
          onPlayerDamaged(e.attackDamage, e.targetX, e.targetZ, e);
        }
        e.aiState = 'recover';
        e.aiTimer = 1.05;
      }
    } else if (e.aiState === 'charge_windup') {
      e.aiTimer -= dt;
      e.meshRefs.body.rotation.x = 0.28;
      if (e.aiTimer <= 0) {
        e.aiState = 'charge';
        e.aiTimer = 0.62;
      }
    } else if (e.aiState === 'charge') {
      e.aiTimer -= dt;
      const chargeSpeed = 16.5;
      e.x += Math.sin(e.facingYaw) * chargeSpeed * dt;
      e.z += Math.cos(e.facingYaw) * chargeSpeed * dt;
      if (!e.hasDealtDamage && dist < e.radius + player.radius + 0.9) {
        e.hasDealtDamage = true;
        onPlayerDamaged(e.attackDamage * 0.9, e.x, e.z, e);
      }
      if (e.aiTimer <= 0) {
        e.meshRefs.body.rotation.x = 0;
        e.aiState = 'recover';
        e.aiTimer = 0.95;
      }
    } else if (e.aiState === 'recover') {
      e.aiTimer -= dt;
      if (e.meshRefs.rightArm && e.meshRefs.leftArm) {
        e.meshRefs.rightArm.rotation.x = THREE.MathUtils.lerp(e.meshRefs.rightArm.rotation.x, -0.25, 1 - Math.exp(-6 * dt));
        e.meshRefs.leftArm.rotation.x = THREE.MathUtils.lerp(e.meshRefs.leftArm.rotation.x, -0.25, 1 - Math.exp(-6 * dt));
      }
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
        e.aiTimer = 1.35;
      }
    }
  }
}
