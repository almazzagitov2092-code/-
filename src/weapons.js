/**
 * Prosthetic Sub-Weapons & Projectiles:
 * 1. Hand Cannon (1 / E): High-impulse explosive blast, breaks enemy shields/armor, strong camera recoil.
 * 2. Repeating Crossbow (2 / Q): Rapid 5-bolt spread volley that interrupts & staggers enemies.
 * 3. Throwing Knives (3 / F): Fast low-cooldown homing daggers to maintain combo timer.
 */

import * as THREE from 'three';
import { ARENA_RADIUS } from './combatRules.js';

const _muzzle = new THREE.Vector3();

export class WeaponSystem {
  constructor(gameScene, audio) {
    this.gameScene = gameScene;
    this.scene = gameScene.scene;
    this.audio = audio;

    this.cooldowns = {
      cannon: 0,
      crossbow: 0,
      knives: 0,
    };

    this.baseCooldowns = {
      cannon: 5.5,
      crossbow: 2.8,
      knives: 1.6,
    };

    this.projectiles = [];
    this.burstQueue = [];
    this.shockwaves = [];

    // Shared geometries & materials for zero runtime leaks
    this.cannonBallGeo = new THREE.SphereGeometry(0.28, 10, 10);
    this.cannonBallMat = new THREE.MeshBasicMaterial({ color: 0xff8c2b });

    this.boltGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.65, 6);
    this.boltGeo.rotateX(Math.PI * 0.5);
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });

    this.knifeGeo = new THREE.ConeGeometry(0.065, 0.48, 4);
    this.knifeGeo.rotateX(Math.PI * 0.5);
    this.knifeMat = new THREE.MeshBasicMaterial({ color: 0xd0e2ff });

    this.shockwaveGeo = new THREE.RingGeometry(0.35, 0.65, 24);
    this.shockwaveGeo.rotateX(-Math.PI / 2);
  }

  reset() {
    this.cooldowns.cannon = 0;
    this.cooldowns.crossbow = 0;
    this.cooldowns.knives = 0;
    this.burstQueue.length = 0;
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles.length = 0;
    for (const s of this.shockwaves) {
      this.scene.remove(s.mesh);
      s.mesh.material.dispose();
    }
    this.shockwaves.length = 0;
  }

  getCooldownInfo(cdMult = 1) {
    return {
      cannon: {
        remaining: this.cooldowns.cannon,
        max: this.baseCooldowns.cannon * cdMult,
      },
      crossbow: {
        remaining: this.cooldowns.crossbow,
        max: this.baseCooldowns.crossbow * cdMult,
      },
      knives: {
        remaining: this.cooldowns.knives,
        max: this.baseCooldowns.knives * cdMult,
      },
    };
  }

  _getAimYaw(player, enemies) {
    const pPos = player.getPosition();
    let bestEnemy = null;
    let bestDistSq = 18 * 18;
    const pForwardX = Math.sin(player.facingYaw);
    const pForwardZ = Math.cos(player.facingYaw);

    for (const e of enemies) {
      if (!e.alive) continue;
      const dx = e.x - pPos.x;
      const dz = e.z - pPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > bestDistSq) continue;
      const len = Math.sqrt(dSq) || 1;
      const dot = (dx * pForwardX + dz * pForwardZ) / len;
      if (dot > 0.25) {
        bestDistSq = dSq;
        bestEnemy = e;
      }
    }

    if (bestEnemy) {
      return Math.atan2(bestEnemy.x - pPos.x, bestEnemy.z - pPos.z);
    }
    return player.facingYaw;
  }

  fireCannon(player, enemies) {
    if (this.cooldowns.cannon > 0 || player.state === 'dead') return false;
    this.cooldowns.cannon = this.baseCooldowns.cannon * player.stats.cooldownMult;

    const aimYaw = this._getAimYaw(player, enemies);
    player.facingYaw = aimYaw;
    player.getMuzzleWorldPos(_muzzle);

    const mesh = new THREE.Mesh(this.cannonBallGeo, this.cannonBallMat);
    mesh.position.set(_muzzle.x, Math.max(1.15, _muzzle.y), _muzzle.z);
    this.scene.add(mesh);

    const speed = 26;
    this.projectiles.push({
      type: 'cannon',
      mesh,
      vx: Math.sin(aimYaw) * speed,
      vz: Math.cos(aimYaw) * speed,
      life: 1.4,
      damage: 78 * player.stats.swordDamageMult,
      blastRadius: 4.8 * player.stats.cannonRadiusMult,
      breaksGuard: true,
    });

    // Strong muzzle flash, smoke burst, and camera recoil!
    this.audio.playCannonBlast();
    this.gameScene.addTrauma(0.72, -Math.sin(aimYaw), 0.35, -Math.cos(aimYaw));
    this.gameScene.kickFov(5.5);
    this.gameScene.particles.burst(_muzzle.x, 1.3, _muzzle.z, 26, {
      speedMin: 3,
      speedMax: 11,
      upMin: 1,
      upMax: 5,
      r: 1.0,
      g: 0.52,
      b: 0.14,
      lifeMin: 0.25,
      lifeMax: 0.65,
      gravity: -2,
    });

    return true;
  }

  fireCrossbow(player, enemies) {
    if (this.cooldowns.crossbow > 0 || player.state === 'dead') return false;
    this.cooldowns.crossbow = this.baseCooldowns.crossbow * player.stats.cooldownMult;

    const baseYaw = this._getAimYaw(player, enemies);
    player.facingYaw = baseYaw;

    // Schedule rapid 5-bolt spread volley
    const spreads = [-0.14, -0.07, 0, 0.07, 0.14];
    for (let i = 0; i < spreads.length; i++) {
      this.burstQueue.push({
        delay: i * 0.055,
        yawOffset: spreads[i],
        baseYaw,
        player,
      });
    }
    return true;
  }

  fireKnives(player, enemies) {
    if (this.cooldowns.knives > 0 || player.state === 'dead') return false;
    this.cooldowns.knives = this.baseCooldowns.knives * player.stats.cooldownMult;

    const baseYaw = this._getAimYaw(player, enemies);
    player.facingYaw = baseYaw;
    player.getMuzzleWorldPos(_muzzle);

    const living = enemies.filter((e) => e.alive);
    const fan = [-0.22, 0, 0.22];
    for (let i = 0; i < fan.length; i++) {
      const yaw = baseYaw + fan[i];
      const mesh = new THREE.Mesh(this.knifeGeo, this.knifeMat);
      mesh.position.set(_muzzle.x, 1.32, _muzzle.z);
      mesh.rotation.y = yaw;
      this.scene.add(mesh);

      const target = living.length > 0 ? living[i % living.length] : null;
      const speed = 22;
      this.projectiles.push({
        type: 'knife',
        mesh,
        vx: Math.sin(yaw) * speed,
        vz: Math.cos(yaw) * speed,
        speed,
        life: 1.5,
        damage: 18 * player.stats.swordDamageMult,
        homingTarget: target,
      });
    }

    this.audio.playKnifeThrow();
    return true;
  }

  _spawnExplosionShockwave(x, z, radius) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff6e24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
    mesh.position.set(x, 0.08, z);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, age: 0, maxAge: 0.34, targetScale: radius * 1.65 });
  }

  update(dt, enemies, onHitEnemy) {
    // Decrement cooldowns
    this.cooldowns.cannon = Math.max(0, this.cooldowns.cannon - dt);
    this.cooldowns.crossbow = Math.max(0, this.cooldowns.crossbow - dt);
    this.cooldowns.knives = Math.max(0, this.cooldowns.knives - dt);

    // Process repeating crossbow volley queue
    for (let i = this.burstQueue.length - 1; i >= 0; i--) {
      const item = this.burstQueue[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.burstQueue.splice(i, 1);
        if (item.player.state === 'dead') continue;
        item.player.getMuzzleWorldPos(_muzzle);
        const yaw = item.baseYaw + item.yawOffset;
        const mesh = new THREE.Mesh(this.boltGeo, this.boltMat);
        mesh.position.set(_muzzle.x, 1.32, _muzzle.z);
        mesh.rotation.y = yaw;
        this.scene.add(mesh);

        const speed = 32;
        this.projectiles.push({
          type: 'bolt',
          mesh,
          vx: Math.sin(yaw) * speed,
          vz: Math.cos(yaw) * speed,
          life: 1.1,
          damage: 16 * item.player.stats.swordDamageMult,
          staggers: true,
        });
        this.audio.playCrossbowShot();
      }
    }

    // Update projectiles & collisions
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;

      // Homing curve for Throwing Knives
      if (p.type === 'knife' && p.homingTarget && p.homingTarget.alive) {
        const dx = p.homingTarget.x - p.mesh.position.x;
        const dz = p.homingTarget.z - p.mesh.position.z;
        const len = Math.hypot(dx, dz) || 1;
        const desiredVx = (dx / len) * p.speed;
        const desiredVz = (dz / len) * p.speed;
        const turn = 1 - Math.exp(-7.5 * dt);
        p.vx += (desiredVx - p.vx) * turn;
        p.vz += (desiredVz - p.vz) * turn;
        p.mesh.rotation.y = Math.atan2(p.vx, p.vz);
      }

      p.mesh.position.x += p.vx * dt;
      p.mesh.position.z += p.vz * dt;

      // Cannon smoke trail
      if (p.type === 'cannon') {
        this.gameScene.particles.emit({
          x: p.mesh.position.x,
          y: p.mesh.position.y,
          z: p.mesh.position.z,
          vx: (Math.random() - 0.5) * 1.2,
          vy: 1.2,
          vz: (Math.random() - 0.5) * 1.2,
          r: 1.0,
          g: 0.45,
          b: 0.12,
          life: 0.25,
          gravity: -1,
        });
      }

      let exploded = false;
      const outOfBounds = Math.hypot(p.mesh.position.x, p.mesh.position.z) > ARENA_RADIUS + 0.5;

      // Check collision against living enemies
      for (const e of enemies) {
        if (!e.alive) continue;
        const hitR = e.radius + (p.type === 'cannon' ? 0.55 : 0.35);
        const dx = e.x - p.mesh.position.x;
        const dz = e.z - p.mesh.position.z;
        if (dx * dx + dz * dz <= hitR * hitR) {
          if (p.type === 'cannon') {
            exploded = true;
            break;
          } else {
            onHitEnemy(e, {
              damage: p.damage,
              knockback: p.type === 'bolt' ? 5.5 : 2.5,
              breaksGuard: false,
              stagger: !!p.staggers,
              fromX: p.mesh.position.x,
              fromZ: p.mesh.position.z,
              source: p.type,
            });
            p.life = 0;
            break;
          }
        }
      }

      if (p.type === 'cannon' && (exploded || outOfBounds || p.life <= 0)) {
        const bx = p.mesh.position.x;
        const bz = p.mesh.position.z;
        this._spawnExplosionShockwave(bx, bz, p.blastRadius);
        this.audio.playCannonBlast();
        this.gameScene.addTrauma(0.65);
        this.gameScene.particles.burst(bx, 1.0, bz, 36, {
          speedMin: 4,
          speedMax: 14,
          upMin: 2,
          upMax: 9,
          r: 1.0,
          g: 0.46,
          b: 0.12,
          lifeMin: 0.35,
          lifeMax: 0.85,
          gravity: -7,
        });
        for (const e of enemies) {
          if (!e.alive) continue;
          const dist = Math.hypot(e.x - bx, e.z - bz);
          if (dist <= p.blastRadius + e.radius) {
            onHitEnemy(e, {
              damage: p.damage,
              knockback: 18,
              breaksGuard: true,
              stagger: true,
              fromX: bx,
              fromZ: bz,
              source: 'cannon',
            });
          }
        }
        p.life = 0;
      }

      if (p.life <= 0 || outOfBounds) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Update explosion shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const scale = 0.6 + t * s.targetScale;
      s.mesh.scale.set(scale, scale, 1);
      s.mesh.material.opacity = (1 - t) * 0.85;
    }
  }
}
