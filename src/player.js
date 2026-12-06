/**
 * Procedural 3D Black Swordsman Hero, Dragonslayer Greatsword,
 * Flowing Multi-Segment Cape, BladeTrail Mesh Ribbon,
 * 4-Hit Sweeping Combo, Dash/Dodge, Parry/Counter, and Berserker Armor Transformation.
 */

import * as THREE from 'three';
import { createClothLeatherTextures } from './textures.js';
import {
  COMBO_STEPS,
  DASH_ATTACK_SPEC,
  COUNTER_SLASH_SPEC,
  normalizeAngle,
  resolveArenaCollisions,
} from './combatRules.js';

const _tipWorld = new THREE.Vector3();
const _baseWorld = new THREE.Vector3();
const _moveVec = new THREE.Vector3();

/**
 * Dynamic glowing sword-swing ribbon mesh tracking Dragonslayer tip & hilt in world space.
 */
class BladeTrail {
  constructor(scene, maxSegments = 14) {
    this.maxSegments = maxSegments;
    this.pointsTip = [];
    this.pointsBase = [];
    for (let i = 0; i < maxSegments; i++) {
      this.pointsTip.push(new THREE.Vector3());
      this.pointsBase.push(new THREE.Vector3());
    }
    this.active = false;
    this.count = 0;

    const vertCount = maxSegments * 2;
    this.positions = new Float32Array(vertCount * 3);
    this.colors = new Float32Array(vertCount * 3);
    const indices = [];
    for (let i = 0; i < maxSegments - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setIndex(indices);

    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  reset() {
    this.count = 0;
    this.mesh.visible = false;
  }

  sample(basePos, tipPos, isActive, isBerserk, isParryCounter) {
    if (!isActive) {
      if (this.count > 0) {
        this.count = Math.max(0, this.count - 2);
        if (this.count < 2) this.mesh.visible = false;
      }
      return;
    }

    // Shift history back
    for (let i = this.maxSegments - 1; i > 0; i--) {
      this.pointsTip[i].copy(this.pointsTip[i - 1]);
      this.pointsBase[i].copy(this.pointsBase[i - 1]);
    }
    this.pointsTip[0].copy(tipPos);
    this.pointsBase[0].copy(basePos);
    this.count = Math.min(this.maxSegments, this.count + 1);

    if (this.count < 2) {
      this.mesh.visible = false;
      return;
    }

    this.mesh.visible = true;
    // Steel-white normally, violent crimson in Berserker Armor, blazing gold-white on Counter-Slash
    const r = isParryCounter ? 1.0 : isBerserk ? 1.0 : 0.78;
    const g = isParryCounter ? 0.85 : isBerserk ? 0.14 : 0.86;
    const b = isParryCounter ? 0.35 : isBerserk ? 0.18 : 1.0;

    for (let i = 0; i < this.maxSegments; i++) {
      const idx = Math.min(i, this.count - 1);
      const t = 1 - i / (this.maxSegments - 1);
      const fade = t * t;
      const v0 = i * 6;

      this.positions[v0] = this.pointsBase[idx].x;
      this.positions[v0 + 1] = this.pointsBase[idx].y;
      this.positions[v0 + 2] = this.pointsBase[idx].z;

      this.positions[v0 + 3] = this.pointsTip[idx].x;
      this.positions[v0 + 4] = this.pointsTip[idx].y;
      this.positions[v0 + 5] = this.pointsTip[idx].z;

      this.colors[v0] = r * fade * 0.25;
      this.colors[v0 + 1] = g * fade * 0.25;
      this.colors[v0 + 2] = b * fade * 0.25;

      this.colors[v0 + 3] = r * fade;
      this.colors[v0 + 4] = g * fade;
      this.colors[v0 + 5] = b * fade;
    }

    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
}

export class Player {
  constructor(gameScene, audio) {
    this.gameScene = gameScene;
    this.scene = gameScene.scene;
    this.audio = audio;

    this.root = new THREE.Group();
    this.root.position.set(0, 0, 7.5); // Open courtyard facing the grand north cathedral arch
    this.facingYaw = Math.PI; // Facing -Z (north toward the cathedral arch)
    this.root.rotation.y = this.facingYaw;

    this.radius = 0.65;
    this.velX = 0;
    this.velZ = 0;
    this.walkDistance = 0;

    // Combat & vitality stats
    this.stats = {
      maxHp: 120,
      swordDamageMult: 1.0,
      knockbackMult: 1.0,
      cooldownMult: 1.0,
      cannonRadiusMult: 1.0,
      berserkDuration: 11.0,
      rageGainMult: 1.0,
    };

    this.hp = this.stats.maxHp;
    this.rage = 25; // Start with 1 segment charged for visual clarity
    this.maxRage = 100;
    this.isBerserk = false;
    this.berserkTimer = 0;

    // Combat state machine
    this.state = 'idle'; // idle | move | attack | dash | parry | hurt | execute | dead
    this.attackSpec = null;
    this.attackTimer = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.attackHitTargets = new Set();
    this.bufferedAttack = 0;
    this.bufferedDash = 0;
    this.bufferedParry = 0;

    // Dash / Dodge i-frames
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashDirX = 0;
    this.dashDirZ = -1;
    this.invulnTimer = 0;

    // Parry / Block
    this.parryTimer = 0;
    this.perfectParryWindow = 0;
    this.parryCooldown = 0;

    // Stagger / Hit flash
    this.hurtTimer = 0;
    this.hitFlashTimer = 0;
    this.auraTimer = 0;

    // Cape simulation angles
    this.capeSegments = [];
    this.capeAngles = [0.18, 0.14, 0.1, 0.08];

    this._buildModel();
    this.scene.add(this.root);

    this.bladeTrail = new BladeTrail(this.scene, 14);
  }

  _buildModel() {
    const maxAniso = this.gameScene.renderer.capabilities.getMaxAnisotropy();
    const clothTex = createClothLeatherTextures(maxAniso);
    const ironTex = this.gameScene.textures.iron;

    this.armorMat = new THREE.MeshStandardMaterial({
      color: 0xb6c0d0,
      map: ironTex.map,
      bumpMap: ironTex.bumpMap,
      bumpScale: 0.04,
      roughnessMap: ironTex.roughnessMap,
      roughness: 0.34,
      metalness: 0.82,
    });

    this.berserkArmorMat = new THREE.MeshStandardMaterial({
      color: 0x262934,
      map: ironTex.map,
      bumpMap: ironTex.bumpMap,
      bumpScale: 0.06,
      roughness: 0.24,
      metalness: 0.92,
      emissive: 0x3b0408,
      emissiveIntensity: 0.65,
    });

    this.capeMat = new THREE.MeshStandardMaterial({
      color: 0x222028,
      map: clothTex.map,
      bumpMap: clothTex.bumpMap,
      bumpScale: 0.05,
      roughness: 0.9,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc29e88,
      roughness: 0.72,
      metalness: 0.04,
    });

    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x121319,
      roughness: 0.86,
      metalness: 0.05,
    });

    const prostheticMat = new THREE.MeshStandardMaterial({
      color: 0x8f99a8,
      map: ironTex.map,
      roughness: 0.28,
      metalness: 0.9,
    });

    this.eyeGlowMat = new THREE.MeshBasicMaterial({ color: 0xff2834 });

    // Grounded soft radial contact shadow disc
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 20),
      new THREE.MeshBasicMaterial({
        map: this.gameScene.textures.contactShadow,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.02;
    this.root.add(shadowDisc);

    // Body pivot for crouch / lean / lunge
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    // Legs (articulated left & right hip pivots)
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.21, 0.92, 0);
    const thighGeo = new THREE.BoxGeometry(0.24, 0.48, 0.26);
    const greaveGeo = new THREE.BoxGeometry(0.22, 0.46, 0.26);
    const lThigh = new THREE.Mesh(thighGeo, this.capeMat);
    lThigh.position.y = -0.22;
    const lGreave = new THREE.Mesh(greaveGeo, this.armorMat);
    lGreave.position.y = -0.68;
    lGreave.castShadow = !this.gameScene.isSoftwareGl;
    this.leftLeg.add(lThigh, lGreave);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.21, 0.92, 0);
    const rThigh = new THREE.Mesh(thighGeo, this.capeMat);
    rThigh.position.y = -0.22;
    const rGreave = new THREE.Mesh(greaveGeo, this.armorMat);
    rGreave.position.y = -0.68;
    rGreave.castShadow = !this.gameScene.isSoftwareGl;
    this.rightLeg.add(rThigh, rGreave);

    this.bodyPivot.add(this.leftLeg, this.rightLeg);

    // Torso pivot (twists powerfully during greatsword swings)
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.95, 0);
    this.bodyPivot.add(this.torsoPivot);

    // Armored breastplate + waist belt + crimson neck clasp
    this.chestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.78, 0.44), this.armorMat);
    this.chestMesh.position.y = 0.42;
    this.chestMesh.castShadow = !this.gameScene.isSoftwareGl;
    this.torsoPivot.add(this.chestMesh);

    const waistSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.48, 0.34, 8), this.capeMat);
    waistSkirt.position.y = 0.02;
    this.torsoPivot.add(waistSkirt);

    // Heavy layered shoulder pauldrons
    const pauldronGeo = new THREE.BoxGeometry(0.38, 0.28, 0.48);
    this.rightPauldron = new THREE.Mesh(pauldronGeo, this.armorMat);
    this.rightPauldron.position.set(0.52, 0.72, 0);
    this.rightPauldron.rotation.z = -0.26;
    this.rightPauldron.castShadow = !this.gameScene.isSoftwareGl;

    this.leftPauldron = new THREE.Mesh(pauldronGeo, this.armorMat);
    this.leftPauldron.position.set(-0.52, 0.72, 0);
    this.leftPauldron.rotation.z = 0.26;
    this.leftPauldron.castShadow = !this.gameScene.isSoftwareGl;
    this.torsoPivot.add(this.rightPauldron, this.leftPauldron);

    // Head + Normal windswept hair vs. Berserker Beast Helmet
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.96, 0);
    this.torsoPivot.add(this.headGroup);

    this.normalHead = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.36), skinMat);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.4), hairMat);
    hair.position.set(0, 0.14, -0.02);
    const hairSpike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 4), hairMat);
    hairSpike.position.set(0.05, 0.26, 0.08);
    hairSpike.rotation.x = 0.5;
    this.normalHead.add(skull, hair, hairSpike);

    // Berserker Armor Beast-Wolf Helmet (jagged snout, wolf ears, blazing crimson eyes)
    this.berserkHelm = new THREE.Group();
    const helmCore = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.46), this.berserkArmorMat);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 4), this.berserkArmorMat);
    snout.rotation.x = Math.PI * 0.5;
    snout.position.set(0, -0.02, 0.3);
    const earGeo = new THREE.ConeGeometry(0.09, 0.44, 4);
    const lEar = new THREE.Mesh(earGeo, this.berserkArmorMat);
    lEar.position.set(-0.16, 0.32, -0.06);
    lEar.rotation.set(-0.35, 0, 0.2);
    const rEar = new THREE.Mesh(earGeo, this.berserkArmorMat);
    rEar.position.set(0.16, 0.32, -0.06);
    rEar.rotation.set(-0.35, 0, -0.2);

    const eyeGeo = new THREE.BoxGeometry(0.11, 0.045, 0.06);
    const lEye = new THREE.Mesh(eyeGeo, this.eyeGlowMat);
    lEye.position.set(-0.1, 0.06, 0.23);
    lEye.rotation.z = -0.25;
    const rEye = new THREE.Mesh(eyeGeo, this.eyeGlowMat);
    rEye.position.set(0.1, 0.06, 0.23);
    rEye.rotation.z = 0.25;
    this.berserkHelm.add(helmCore, snout, lEar, rEar, lEye, rEye);
    this.berserkHelm.visible = false;

    this.headGroup.add(this.normalHead, this.berserkHelm);

    // Flowing Multi-Segment Simulated Black Cape (4 hinged cloth plates behind shoulders)
    let parentCape = this.torsoPivot;
    const segHeights = [0.42, 0.44, 0.44, 0.42];
    const segWidths = [0.82, 0.94, 1.06, 1.18];
    for (let i = 0; i < 4; i++) {
      const segGroup = new THREE.Group();
      segGroup.position.set(0, i === 0 ? 0.78 : -segHeights[i - 1], i === 0 ? -0.24 : 0);
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(segWidths[i], segHeights[i], 0.045),
        this.capeMat
      );
      cloth.position.y = -segHeights[i] * 0.5;
      cloth.castShadow = !this.gameScene.isSoftwareGl;
      segGroup.add(cloth);
      parentCape.add(segGroup);
      this.capeSegments.push(segGroup);
      parentCape = segGroup;
    }

    // Mechanical Iron Prosthetic Left Arm (houses Hand Cannon & Crossbow mount)
    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(-0.54, 0.66, 0);
    const lUpper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 0.22), this.armorMat);
    lUpper.position.y = -0.18;
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.44, 8), prostheticMat);
    lForearm.position.y = -0.54;
    const cannonMuzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 8), darkIronEdgeMat(ironTex));
    cannonMuzzle.position.y = -0.78;
    this.cannonMuzzleAnchor = new THREE.Object3D();
    this.cannonMuzzleAnchor.position.set(0, -0.85, 0.12);
    this.leftArmPivot.add(lUpper, lForearm, cannonMuzzle, this.cannonMuzzleAnchor);
    this.torsoPivot.add(this.leftArmPivot);

    // Armored Right Arm + Massive DRAGONSLAYER Greatsword
    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(0.54, 0.66, 0);
    const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.4, 0.24), this.armorMat);
    rUpper.position.y = -0.18;
    const rForearm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.4, 0.22), this.armorMat);
    rForearm.position.set(0, -0.54, 0.06);
    this.rightArmPivot.add(rUpper, rForearm);

    // Weapon pivot at gauntlet hand
    this.swordPivot = new THREE.Group();
    this.swordPivot.position.set(0, -0.72, 0.14);
    this.rightArmPivot.add(this.swordPivot);

    this.swordMesh = this._buildDragonslayer(ironTex);
    this.swordPivot.add(this.swordMesh);

    // Trail sampling anchors along the Dragonslayer blade
    this.bladeBaseAnchor = new THREE.Object3D();
    this.bladeBaseAnchor.position.set(0, 0.55, 0);
    this.bladeTipAnchor = new THREE.Object3D();
    this.bladeTipAnchor.position.set(0, 3.05, 0);
    this.swordPivot.add(this.bladeBaseAnchor, this.bladeTipAnchor);

    this.torsoPivot.add(this.rightArmPivot);

    // Parry energy shield ring visual (visible during active parry)
    this.parryRing = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 1.05, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf4d27a,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.parryRing.position.set(0, 1.35, 0.95);
    this.parryRing.visible = false;
    this.root.add(this.parryRing);
  }

  _buildDragonslayer(ironTex) {
    const group = new THREE.Group();

    const slabMat = new THREE.MeshStandardMaterial({
      color: 0x3b414c,
      map: ironTex.map,
      bumpMap: ironTex.bumpMap,
      bumpScale: 0.05,
      roughnessMap: ironTex.roughnessMap,
      roughness: 0.42,
      metalness: 0.85,
    });

    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0xd0dae8,
      map: ironTex.map,
      roughness: 0.2,
      metalness: 0.95,
    });

    const wrapMat = new THREE.MeshStandardMaterial({
      color: 0x452d24,
      roughness: 0.9,
      metalness: 0.05,
    });

    // Wrapped long two-handed hilt
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.62, 8), wrapMat);
    hilt.position.y = -0.18;

    // Iron pommel ring
    const pommel = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 6, 12), edgeMat);
    pommel.position.y = -0.52;

    // Heavy forged iron collar guard
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.22), slabMat);
    guard.position.y = 0.16;

    // Oversized Dragonslayer beveled iron slab via ExtrudeGeometry
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.26, 0);
    bladeShape.lineTo(0.26, 0);
    bladeShape.lineTo(0.22, 2.25);
    bladeShape.lineTo(0, 2.88);
    bladeShape.lineTo(-0.22, 2.25);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.038,
      bevelSegments: 2,
    });
    bladeGeo.translate(0, 0.22, -0.0325);

    const bladeCore = new THREE.Mesh(bladeGeo, slabMat);
    bladeCore.castShadow = !this.gameScene.isSoftwareGl;

    // Bright sharpened steel bevel ridges along both cutting edges
    const leftEdge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 2.28, 0.022), edgeMat);
    leftEdge.position.set(-0.255, 1.36, 0);
    leftEdge.rotation.z = -0.018;
    const rightEdge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 2.28, 0.022), edgeMat);
    rightEdge.position.set(0.255, 1.36, 0);
    rightEdge.rotation.z = 0.018;

    // Central raised spine
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.075, 2.32, 0.125), edgeMat);
    spine.position.set(0, 1.38, 0);

    group.add(hilt, pommel, guard, bladeCore, leftEdge, rightEdge, spine);
    return group;
  }

  reset() {
    this.stats = {
      maxHp: 120,
      swordDamageMult: 1.0,
      knockbackMult: 1.0,
      cooldownMult: 1.0,
      cannonRadiusMult: 1.0,
      berserkDuration: 11.0,
      rageGainMult: 1.0,
    };
    this.hp = this.stats.maxHp;
    this.rage = 25;
    this.isBerserk = false;
    this.berserkTimer = 0;
    this._applyBerserkVisuals(false);

    this.root.position.set(0, 0, 7.5);
    this.facingYaw = Math.PI;
    this.root.rotation.y = this.facingYaw;
    this.velX = 0;
    this.velZ = 0;
    this.state = 'idle';
    this.attackSpec = null;
    this.attackTimer = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.invulnTimer = 0;
    this.parryTimer = 0;
    this.perfectParryWindow = 0;
    this.parryCooldown = 0;
    this.hurtTimer = 0;
    this.bladeTrail.reset();
  }

  _applyBerserkVisuals(active) {
    this.normalHead.visible = !active;
    this.berserkHelm.visible = active;
    const mat = active ? this.berserkArmorMat : this.armorMat;
    this.chestMesh.material = mat;
    this.rightPauldron.material = mat;
    this.leftPauldron.material = mat;
  }

  getPosition() {
    return this.root.position;
  }

  getMuzzleWorldPos(outVec) {
    this.root.updateMatrixWorld(true);
    this.cannonMuzzleAnchor.getWorldPosition(outVec);
    return outVec;
  }

  addRage(amount) {
    if (this.isBerserk) return;
    this.rage = Math.min(this.maxRage, this.rage + amount * this.stats.rageGainMult);
  }

  heal(amount) {
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
  }

  tryActivateBerserk() {
    if (this.isBerserk || this.rage < this.maxRage || this.state === 'dead') return false;
    this.isBerserk = true;
    this.berserkTimer = this.stats.berserkDuration;
    this.rage = this.maxRage;
    this._applyBerserkVisuals(true);
    this.audio.playBerserkActivate();
    this.gameScene.addTrauma(0.65, 0, 1, 0);
    this.gameScene.kickFov(6);
    this.gameScene.particles.burst(this.root.position.x, 1.4, this.root.position.z, 34, {
      speedMin: 4,
      speedMax: 12,
      upMin: 2,
      upMax: 8,
      r: 1.0,
      g: 0.1,
      b: 0.14,
      lifeMin: 0.45,
      lifeMax: 0.95,
      gravity: -3,
    });
    return true;
  }

  triggerExecutionPose(targetX, targetZ) {
    this.facingYaw = Math.atan2(targetX - this.root.position.x, targetZ - this.root.position.z);
    this.root.rotation.y = this.facingYaw;
    this.state = 'attack';
    this.attackSpec = {
      ...COMBO_STEPS[3],
      name: 'execution_cleave',
      duration: 0.72,
      damageMult: 3.5,
      hitstop: 0.075,
    };
    this.attackTimer = 0;
    this.attackHitTargets.clear();
    this.invulnTimer = 0.85;
    this.audio.playSwordSwing(true);
  }

  /**
   * Handle incoming enemy strike. Returns { outcome: 'dodged' | 'parried' | 'blocked' | 'hit', damage }
   */
  receiveAttack(rawDamage, attackerX, attackerZ) {
    if (this.state === 'dead') return { outcome: 'dead', damage: 0 };
    if (this.invulnTimer > 0 || this.state === 'dash') {
      return { outcome: 'dodged', damage: 0 };
    }

    // Perfect parry triggers Counter-Slash + chime + rage burst!
    if (this.perfectParryWindow > 0) {
      this.perfectParryWindow = 0;
      this.parryTimer = 0;
      this.parryRing.visible = false;
      this.facingYaw = Math.atan2(attackerX - this.root.position.x, attackerZ - this.root.position.z);
      this.root.rotation.y = this.facingYaw;
      this.state = 'attack';
      this.attackSpec = COUNTER_SLASH_SPEC;
      this.attackTimer = 0;
      this.attackHitTargets.clear();
      this.invulnTimer = 0.35;
      this.addRage(24);
      this.audio.playParryChime();
      this.gameScene.addTrauma(0.55, 0.8, 0.4, 0.2);
      this.gameScene.particles.burst(this.root.position.x, 1.4, this.root.position.z, 26, {
        speedMin: 4,
        speedMax: 11,
        r: 1.0,
        g: 0.85,
        b: 0.35,
        lifeMin: 0.25,
        lifeMax: 0.55,
      });
      return { outcome: 'parried', damage: 0 };
    }

    // Regular late block reduces damage by 65%
    if (this.state === 'parry') {
      const chip = Math.max(2, Math.round(rawDamage * 0.35));
      this.hp = Math.max(0, this.hp - chip);
      this.audio.playClangHit(false, true);
      this.gameScene.addTrauma(0.25);
      if (this.hp <= 0) this.state = 'dead';
      return { outcome: 'blocked', damage: chip };
    }

    // Direct hit
    const dmg = this.isBerserk ? Math.max(3, Math.round(rawDamage * 0.65)) : Math.round(rawDamage);
    this.hp = Math.max(0, this.hp - dmg);
    this.hitFlashTimer = 0.16;
    this.audio.playPlayerHurt();
    this.gameScene.addTrauma(0.48, 1, 0.2, 0.5);
    this.gameScene.particles.burst(this.root.position.x, 1.2, this.root.position.z, 16, {
      r: 0.92,
      g: 0.08,
      b: 0.1,
    });

    if (this.hp <= 0) {
      this.state = 'dead';
      this.bladeTrail.reset();
    } else if (!this.isBerserk) {
      // Berserker Armor prevents stagger!
      this.state = 'hurt';
      this.hurtTimer = 0.22;
      this.attackSpec = null;
      this.bladeTrail.reset();
    }

    return { outcome: 'hit', damage: dmg };
  }

  _startAttack(spec, autoAimTarget) {
    this.state = 'attack';
    this.attackSpec = spec;
    this.attackTimer = 0;
    this.attackHitTargets.clear();
    this.comboResetTimer = 0.95;

    if (autoAimTarget) {
      const dx = autoAimTarget.x - this.root.position.x;
      const dz = autoAimTarget.z - this.root.position.z;
      if (dx * dx + dz * dz < 6.5 * 6.5) {
        this.facingYaw = Math.atan2(dx, dz);
      }
    }

    this.audio.playSwordSwing(spec.id === 3 || spec.id === 5 || this.isBerserk);
  }

  /**
   * Main simulation step. Returns active sword hitbox descriptor if currently inside active swing frames.
   */
  update(dt, input, cameraYaw, pillars, nearestEnemyPos, isTitle = false) {
    if (isTitle) {
      // Idle resting hero animation on Title Screen
      this._animateTitleIdle(dt);
      return null;
    }

    if (this.state === 'dead') {
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -1.35, 1 - Math.exp(-6 * dt));
      this.bladeTrail.reset();
      return null;
    }

    // Cooldowns & timers
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.bufferedAttack = Math.max(0, this.bufferedAttack - dt);
    this.bufferedDash = Math.max(0, this.bufferedDash - dt);
    this.bufferedParry = Math.max(0, this.bufferedParry - dt);

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0 && this.state !== 'attack') {
        this.comboStep = 0;
      }
    }

    // Berserker Armor duration & aura embers
    if (this.isBerserk) {
      this.berserkTimer -= dt;
      this.rage = Math.max(0, (this.berserkTimer / this.stats.berserkDuration) * this.maxRage);
      this.auraTimer += dt;
      if (this.auraTimer >= 0.045) {
        this.auraTimer = 0;
        const a = Math.random() * Math.PI * 2;
        this.gameScene.particles.emit({
          x: this.root.position.x + Math.cos(a) * 0.65,
          y: 0.3 + Math.random() * 1.4,
          z: this.root.position.z + Math.sin(a) * 0.65,
          vx: (Math.random() - 0.5) * 1.2,
          vy: 2.2 + Math.random() * 2.0,
          vz: (Math.random() - 0.5) * 1.2,
          r: 0.98,
          g: 0.1,
          b: 0.14,
          life: 0.45,
          gravity: 0.8,
        });
      }
      if (this.berserkTimer <= 0) {
        this.isBerserk = false;
        this.rage = 0;
        this._applyBerserkVisuals(false);
      }
    }

    // Buffer combat inputs
    if (input.attackPressed) this.bufferedAttack = 0.14;
    if (input.dashPressed) this.bufferedDash = 0.14;
    if (input.parryPressed) this.bufferedParry = 0.14;

    // Compute camera-relative movement vector on XZ plane
    const forwardX = -Math.sin(cameraYaw);
    const forwardZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    const mx = input.moveX * rightX + -input.moveY * forwardX;
    const mz = input.moveX * rightZ + -input.moveY * forwardZ;
    const moveMag = Math.min(1, Math.hypot(mx, mz));
    const dirX = moveMag > 0.05 ? mx / Math.hypot(mx, mz) : 0;
    const dirZ = moveMag > 0.05 ? mz / Math.hypot(mx, mz) : 0;

    // Trigger Dash (cancels recovery frames!)
    if (this.bufferedDash > 0 && this.dashCooldown <= 0 && this.state !== 'dash' && this.state !== 'hurt') {
      this.bufferedDash = 0;
      this.state = 'dash';
      this.dashTimer = 0.24;
      this.dashCooldown = 0.52;
      this.invulnTimer = 0.28;
      this.attackSpec = null;
      this.parryRing.visible = false;
      if (moveMag > 0.1) {
        this.dashDirX = dirX;
        this.dashDirZ = dirZ;
        this.facingYaw = Math.atan2(dirX, dirZ);
      } else {
        this.dashDirX = Math.sin(this.facingYaw);
        this.dashDirZ = Math.cos(this.facingYaw);
      }
      this.audio.playDash();
      this.gameScene.particles.burst(this.root.position.x, 0.5, this.root.position.z, 10, {
        speedMin: 1,
        speedMax: 4,
        r: 0.65,
        g: 0.72,
        b: 0.85,
        lifeMin: 0.2,
        lifeMax: 0.4,
      });
    }

    // Trigger Parry / Block
    if (
      this.bufferedParry > 0 &&
      this.parryCooldown <= 0 &&
      (this.state === 'idle' || this.state === 'move' || (this.state === 'attack' && this.attackTimer > (this.attackSpec?.activeEnd || 0)))
    ) {
      this.bufferedParry = 0;
      this.state = 'parry';
      this.parryTimer = 0.36;
      this.perfectParryWindow = 0.22;
      this.parryCooldown = 0.45;
      this.attackSpec = null;
      this.parryRing.visible = true;
      this.audio.playSwordSwing(false);
    }

    // Dash-Attack trigger during dash
    if (this.state === 'dash' && this.bufferedAttack > 0 && this.dashTimer < 0.14) {
      this.bufferedAttack = 0;
      this._startAttack(DASH_ATTACK_SPEC, nearestEnemyPos);
    }

    // Combo Attack trigger from idle/move or late recovery of previous hit
    if (this.bufferedAttack > 0) {
      const canStartFromIdle = this.state === 'idle' || this.state === 'move';
      const canChain =
        this.state === 'attack' &&
        this.attackSpec &&
        this.attackSpec.id < 4 &&
        this.attackTimer >= this.attackSpec.activeEnd * 0.92;

      if (canStartFromIdle || canChain) {
        this.bufferedAttack = 0;
        const nextIdx = canChain ? (this.comboStep + 1) % COMBO_STEPS.length : this.comboStep;
        this.comboStep = nextIdx;
        if (moveMag > 0.15) {
          this.facingYaw = Math.atan2(dirX, dirZ);
        }
        this._startAttack(COMBO_STEPS[nextIdx], nearestEnemyPos);
      }
    }

    let activeStrike = null;
    const speedMult = this.isBerserk ? 1.42 : 1.0;
    const animSpeed = this.isBerserk ? 1.52 : 1.0;

    if (this.state === 'hurt') {
      this.hurtTimer -= dt;
      this.velX *= Math.exp(-10 * dt);
      this.velZ *= Math.exp(-10 * dt);
      if (this.hurtTimer <= 0) this.state = 'idle';
    } else if (this.state === 'dash') {
      this.dashTimer -= dt;
      const dashSpeed = 20.5 * (this.isBerserk ? 1.25 : 1.0);
      this.velX = this.dashDirX * dashSpeed;
      this.velZ = this.dashDirZ * dashSpeed;
      if (this.dashTimer <= 0) {
        this.state = 'idle';
      }
    } else if (this.state === 'parry') {
      this.parryTimer -= dt;
      this.perfectParryWindow = Math.max(0, this.perfectParryWindow - dt);
      this.velX *= Math.exp(-14 * dt);
      this.velZ *= Math.exp(-14 * dt);
      this.parryRing.visible = true;
      this.parryRing.scale.setScalar(1 + Math.sin(this.parryTimer * 26) * 0.08);
      if (this.parryTimer <= 0) {
        this.state = 'idle';
        this.parryRing.visible = false;
      }
    } else if (this.state === 'attack' && this.attackSpec) {
      this.attackTimer += dt * animSpeed;
      const spec = this.attackSpec;
      const inLunge = this.attackTimer >= spec.windup * 0.6 && this.attackTimer <= spec.activeEnd;
      const lunge = inLunge ? spec.lungeSpeed * speedMult : 0;
      this.velX = Math.sin(this.facingYaw) * lunge;
      this.velZ = Math.cos(this.facingYaw) * lunge;

      if (this.attackTimer >= spec.activeStart && this.attackTimer <= spec.activeEnd) {
        activeStrike = {
          originX: this.root.position.x,
          originZ: this.root.position.z,
          facingYaw: this.facingYaw,
          range: spec.range,
          arcRad: spec.arcRad,
          baseDamage: 30 * this.stats.swordDamageMult,
          damageMult: spec.damageMult,
          knockback: spec.knockback * this.stats.knockbackMult,
          hitstop: spec.hitstop,
          breaksGuard: spec.breaksGuard,
          isBerserk: this.isBerserk,
          isCounter: spec.id === 5,
          hitTargets: this.attackHitTargets,
        };
      }

      if (this.attackTimer >= spec.duration) {
        this.state = 'idle';
        this.attackSpec = null;
        this.comboStep = (this.comboStep + 1) % COMBO_STEPS.length;
      }
    } else {
      // Idle or Move
      const maxSpeed = 8.4 * speedMult;
      if (moveMag > 0.05) {
        this.state = 'move';
        this.velX = THREE.MathUtils.lerp(this.velX, dirX * maxSpeed * moveMag, 1 - Math.exp(-16 * dt));
        this.velZ = THREE.MathUtils.lerp(this.velZ, dirZ * maxSpeed * moveMag, 1 - Math.exp(-16 * dt));
        const targetYaw = Math.atan2(dirX, dirZ);
        const diff = normalizeAngle(targetYaw - this.facingYaw);
        this.facingYaw += diff * (1 - Math.exp(-15 * dt));
      } else {
        this.state = 'idle';
        this.velX *= Math.exp(-14 * dt);
        this.velZ *= Math.exp(-14 * dt);
      }
    }

    // Integrate position and resolve arena + pillar collisions
    const nextX = this.root.position.x + this.velX * dt;
    const nextZ = this.root.position.z + this.velZ * dt;
    const resolved = resolveArenaCollisions(nextX, nextZ, this.radius, pillars);
    const stepDist = Math.hypot(resolved.x - this.root.position.x, resolved.z - this.root.position.z);
    this.walkDistance += stepDist;
    this.root.position.x = resolved.x;
    this.root.position.z = resolved.z;
    this.root.rotation.y = this.facingYaw;

    // Update procedural limb, greatsword, cape, and blade trail visuals
    this._animateProceduralRig(dt, stepDist / Math.max(dt, 0.001));

    // Update blade trail world-space vertices
    const trailActive =
      this.state === 'attack' &&
      this.attackSpec != null &&
      this.attackTimer >= this.attackSpec.windup * 0.8 &&
      this.attackTimer <= this.attackSpec.activeEnd + 0.08;

    this.root.updateMatrixWorld(true);
    this.bladeBaseAnchor.getWorldPosition(_baseWorld);
    this.bladeTipAnchor.getWorldPosition(_tipWorld);
    this.bladeTrail.sample(
      _baseWorld,
      _tipWorld,
      trailActive,
      this.isBerserk,
      this.attackSpec?.id === 5
    );

    return activeStrike;
  }

  _animateTitleIdle(dt) {
    const t = performance.now() * 0.001;
    this.bodyPivot.position.y = Math.sin(t * 1.8) * 0.03;
    this.bodyPivot.rotation.set(0.04, 0, 0);
    this.torsoPivot.rotation.set(0.05, -0.32, 0);
    // Iconic Black Swordsman pose: Dragonslayer held diagonally across right flank/shoulder
    this.rightArmPivot.rotation.set(-0.35, -0.35, -0.42);
    this.swordPivot.rotation.set(-0.42, 0.25, -1.08);
    this.leftArmPivot.rotation.set(0.18, 0, 0.18);
    this.leftLeg.rotation.x = 0.08;
    this.rightLeg.rotation.x = -0.08;
    this._updateCape(dt, 1.6, -0.2);
  }

  _animateProceduralRig(dt, speed) {
    const t = performance.now() * 0.001;
    const damp = 1 - Math.exp(-18 * dt);

    // Default battle stance: Dragonslayer held heroically at a diagonal right-side sweep
    let bodyLeanX = 0.06;
    let bodyY = 0;
    let torsoYaw = -0.16;
    let torsoPitch = 0;
    let rArmX = -0.22;
    let rArmY = -0.35;
    let rArmZ = -0.45;
    let swordX = -0.38;
    let swordY = 0.22;
    let swordZ = -1.05;
    let lArmX = 0.25;
    let lArmZ = 0.18;

    // Distance-synced stride cycle (no skating)
    const strideAmp = Math.min(0.72, speed * 0.075);
    const gait = Math.sin(this.walkDistance * 2.2);
    this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, gait * strideAmp, damp);
    this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, -gait * strideAmp, damp);

    if (this.state === 'move') {
      bodyLeanX = 0.22;
      bodyY = Math.abs(Math.cos(this.walkDistance * 2.2)) * 0.09;
      torsoYaw = -0.24;
      rArmX = -0.18;
      rArmY = -0.42;
      rArmZ = -0.52;
      swordX = -0.45;
      swordZ = -1.18;
      lArmX = -gait * 0.55;
    } else if (this.state === 'dash') {
      bodyLeanX = 0.52;
      bodyY = -0.18;
      torsoYaw = -0.42;
      rArmX = -0.35;
      rArmZ = -0.65;
      swordX = -0.55;
      swordZ = -1.25;
      lArmX = 0.85;
    } else if (this.state === 'parry') {
      bodyLeanX = -0.08;
      torsoYaw = -0.45;
      rArmX = -1.25;
      rArmY = -0.75;
      swordX = 0.15;
      swordZ = 1.15;
      lArmX = -0.85;
    } else if (this.state === 'hurt') {
      bodyLeanX = -0.35;
      torsoPitch = -0.25;
    } else if (this.state === 'attack' && this.attackSpec) {
      const p = THREE.MathUtils.clamp(this.attackTimer / this.attackSpec.duration, 0, 1);
      const id = this.attackSpec.id;

      if (id === 0 || id === 4 || id === 5) {
        // Wide horizontal right-to-left cleave
        const swing = smoothSwingCurve(p, 0.24, 0.65);
        torsoYaw = THREE.MathUtils.lerp(-1.15, 1.35, swing);
        bodyLeanX = 0.28;
        rArmX = -1.38;
        rArmY = THREE.MathUtils.lerp(-0.9, 1.15, swing);
        rArmZ = -1.2;
        swordX = 0.1;
        swordZ = -0.15;
        lArmX = -0.5;
      } else if (id === 1) {
        // Reverse horizontal left-to-right cleave
        const swing = smoothSwingCurve(p, 0.22, 0.62);
        torsoYaw = THREE.MathUtils.lerp(1.25, -1.25, swing);
        bodyLeanX = 0.26;
        rArmX = -1.35;
        rArmY = THREE.MathUtils.lerp(1.2, -1.1, swing);
        rArmZ = -1.35;
        swordX = 0.12;
        swordZ = 0.18;
      } else if (id === 2) {
        // Upward diagonal launch slash
        const swing = smoothSwingCurve(p, 0.25, 0.64);
        torsoYaw = THREE.MathUtils.lerp(-0.7, 0.85, swing);
        torsoPitch = THREE.MathUtils.lerp(0.32, -0.28, swing);
        rArmX = THREE.MathUtils.lerp(0.65, -2.55, swing);
        rArmZ = -0.45;
        swordX = THREE.MathUtils.lerp(0.45, -0.35, swing);
      } else {
        // 4th hit / Finisher: Crushing overhead Dragonslayer slam!
        const swing = smoothSwingCurve(p, 0.30, 0.62);
        bodyLeanX = THREE.MathUtils.lerp(-0.18, 0.45, swing);
        torsoPitch = THREE.MathUtils.lerp(-0.35, 0.48, swing);
        rArmX = THREE.MathUtils.lerp(-2.75, 0.42, swing);
        rArmY = 0;
        rArmZ = -0.18;
        swordX = THREE.MathUtils.lerp(-0.3, 0.65, swing);
        lArmX = THREE.MathUtils.lerp(-2.3, 0.3, swing);
      }
    } else {
      // Idle battle stance breathing
      bodyY = Math.sin(t * 2.4) * 0.035;
      rArmX = -0.22 + Math.sin(t * 2.4) * 0.04;
    }

    const rigRate = this.state === 'attack' ? 1 - Math.exp(-32 * dt) : damp;
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, bodyY, rigRate);
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, bodyLeanX, rigRate);
    this.torsoPivot.rotation.y = THREE.MathUtils.lerp(this.torsoPivot.rotation.y, torsoYaw, rigRate);
    this.torsoPivot.rotation.x = THREE.MathUtils.lerp(this.torsoPivot.rotation.x, torsoPitch, rigRate);
    this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, rArmX, rigRate);
    this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(this.rightArmPivot.rotation.y, rArmY, rigRate);
    this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, rArmZ, rigRate);
    this.swordPivot.rotation.x = THREE.MathUtils.lerp(this.swordPivot.rotation.x, swordX, rigRate);
    this.swordPivot.rotation.y = THREE.MathUtils.lerp(this.swordPivot.rotation.y, swordY, rigRate);
    this.swordPivot.rotation.z = THREE.MathUtils.lerp(this.swordPivot.rotation.z, swordZ, rigRate);
    this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, lArmX, rigRate);
    this.leftArmPivot.rotation.z = THREE.MathUtils.lerp(this.leftArmPivot.rotation.z, lArmZ, rigRate);

    this._updateCape(dt, speed, torsoYaw);
  }

  _updateCape(dt, speed, torsoYaw) {
    const t = performance.now() * 0.001;
    const windBase = 0.22 + Math.min(0.85, speed * 0.095) + (this.isBerserk ? 0.28 : 0);
    for (let i = 0; i < this.capeSegments.length; i++) {
      const wave = Math.sin(t * (4.5 + i * 1.1) - i * 0.85) * (0.09 + i * 0.045);
      const targetX = windBase * (i === 0 ? 0.65 : 0.35) + wave;
      this.capeAngles[i] = THREE.MathUtils.lerp(this.capeAngles[i], targetX, 1 - Math.exp(-9 * dt));
      this.capeSegments[i].rotation.x = this.capeAngles[i];
      this.capeSegments[i].rotation.z = -torsoYaw * (0.12 + i * 0.05);
    }
  }
}

function darkIronEdgeMat(ironTex) {
  return new THREE.MeshStandardMaterial({
    color: 0x525a66,
    map: ironTex.map,
    roughness: 0.3,
    metalness: 0.9,
  });
}

function smoothSwingCurve(p, windupFrac, activeEndFrac) {
  if (p < windupFrac) {
    // Anticipation pull-back
    return -0.14 * Math.sin((p / windupFrac) * Math.PI * 0.5);
  }
  if (p < activeEndFrac) {
    // Fast explosive cleave
    const u = (p - windupFrac) / Math.max(0.01, activeEndFrac - windupFrac);
    return 1 - Math.pow(1 - u, 3);
  }
  // Heavy follow-through settle
  return 1.0;
}
