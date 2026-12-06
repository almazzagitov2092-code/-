/**
 * Three.js Scene, Renderer (with Software-WebGL guard & RoomEnvironment IBL),
 * Ruined Gothic Cathedral Courtyard Arena, Dynamic Responsive Camera Rig,
 * and Pooled Zero-GC Particle System.
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createGothicStoneTextures,
  createDarkIronTextures,
  createRuneCircleTexture,
  createRadialParticleTexture,
  createContactShadowTexture,
} from './textures.js';
import { ARENA_RADIUS, getResponsiveCameraProfile } from './combatRules.js';

// Scratch objects to avoid per-frame GC allocations
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

function detectSoftwareWebGL() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Fixed-capacity pooled particle system (zero per-frame heap allocations).
 */
export class ParticlePool {
  constructor(scene, texture, maxParticles = 520) {
    this.max = maxParticles;
    this.cursor = 0;

    this.positions = new Float32Array(maxParticles * 3);
    this.colors = new Float32Array(maxParticles * 3);
    this.vx = new Float32Array(maxParticles);
    this.vy = new Float32Array(maxParticles);
    this.vz = new Float32Array(maxParticles);
    this.life = new Float32Array(maxParticles);
    this.maxLife = new Float32Array(maxParticles);
    this.gravity = new Float32Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.positions[i * 3 + 1] = -999;
      this.life[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.42,
      map: texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit({
    x,
    y,
    z,
    vx = 0,
    vy = 2,
    vz = 0,
    r = 1,
    g = 0.4,
    b = 0.2,
    life = 0.6,
    gravity = -8,
  }) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;

    const i3 = i * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;

    this.colors[i3] = r;
    this.colors[i3 + 1] = g;
    this.colors[i3 + 2] = b;

    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.maxLife[i] = Math.max(0.01, life);
    this.gravity[i] = gravity;
  }

  burst(x, y, z, count, opts = {}) {
    const {
      speedMin = 2,
      speedMax = 8,
      upMin = 1.5,
      upMax = 6,
      r = 0.9,
      g = 0.12,
      b = 0.14,
      lifeMin = 0.28,
      lifeMax = 0.68,
      gravity = -11,
      spread = 0.3,
    } = opts;

    for (let k = 0; k < count; k++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      this.emit({
        x: x + (Math.random() - 0.5) * spread,
        y: y + (Math.random() - 0.5) * spread,
        z: z + (Math.random() - 0.5) * spread,
        vx: Math.cos(angle) * spd,
        vy: upMin + Math.random() * (upMax - upMin),
        vz: Math.sin(angle) * spd,
        r: Math.min(1, r * (0.85 + Math.random() * 0.3)),
        g: Math.min(1, g * (0.85 + Math.random() * 0.3)),
        b: Math.min(1, b * (0.85 + Math.random() * 0.3)),
        life: lifeMin + Math.random() * (lifeMax - lifeMin),
        gravity,
      });
    }
  }

  update(dt) {
    const pos = this.positions;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        pos[i3 + 1] = -999;
        continue;
      }
      this.vy[i] += this.gravity[i] * dt;
      pos[i3] += this.vx[i] * dt;
      pos[i3 + 1] += this.vy[i] * dt;
      pos[i3 + 2] += this.vz[i] * dt;
      if (pos[i3 + 1] < 0.06) {
        pos[i3 + 1] = 0.06;
        this.vy[i] *= -0.25;
        this.vx[i] *= 0.72;
        this.vz[i] *= 0.72;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

export class GameScene {
  constructor(mountEl) {
    this.mountEl = mountEl;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e16);
    this.scene.fog = new THREE.FogExp2(0x0b0e16, 0.021);

    const w = mountEl.clientWidth || window.innerWidth;
    const h = mountEl.clientHeight || window.innerHeight;
    this.cameraProfile = getResponsiveCameraProfile(w, h);

    this.camera = new THREE.PerspectiveCamera(this.cameraProfile.fov, w / Math.max(1, h), 0.15, 180);
    this.camera.position.set(0, 6.2, 12.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');

    mountEl.innerHTML = '';
    mountEl.appendChild(this.renderer.domElement);

    // Handle WebGL context loss gracefully
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    // Studio IBL reflections via RoomEnvironment so dark iron & steel armor gleam realistically
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = {
      stone: createGothicStoneTextures(maxAniso),
      iron: createDarkIronTextures(maxAniso),
      rune: createRuneCircleTexture(maxAniso),
      particle: createRadialParticleTexture(),
      contactShadow: createContactShadowTexture(),
    };

    this.particles = new ParticlePool(this.scene, this.textures.particle, 560);
    this.pillars = [];
    this.brazierLights = [];
    this.brazierPositions = [];
    this.flameMeshes = [];
    this.wallColliders = [];

    // Camera rig state
    this.cameraYaw = 0; // Orbit angle around player
    this.cameraPitch = 0.34;
    this.currentCamPos = new THREE.Vector3(0, 6.2, 12.5);
    this.currentLookAt = new THREE.Vector3(0, 1.5, 0);
    this.shakeTrauma = 0;
    this.shakeDir = new THREE.Vector3(1, 0.5, 0);
    this.fovKick = 0;
    this.titleOrbitAngle = 0.35;
    this.emberTimer = 0;

    this._buildLighting();
    this._buildCathedralCourtyard();
  }

  _buildLighting() {
    // Cold moonlit blue-grey sky vs deep shadow stone hemisphere fill
    const hemi = new THREE.HemisphereLight(0x4b6896, 0x120f18, 0.58);
    hemi.position.set(0, 40, 0);
    this.scene.add(hemi);

    // Moonlit key directional light with tight orthographic shadow frustum
    const moonKey = new THREE.DirectionalLight(0xa6c8ff, 1.65);
    moonKey.position.set(-16, 28, -22);
    moonKey.castShadow = !this.isSoftwareGl;
    moonKey.shadow.mapSize.width = 1024;
    moonKey.shadow.mapSize.height = 1024;
    moonKey.shadow.camera.near = 2;
    moonKey.shadow.camera.far = 75;
    const d = 27;
    moonKey.shadow.camera.left = -d;
    moonKey.shadow.camera.right = d;
    moonKey.shadow.camera.top = d;
    moonKey.shadow.camera.bottom = -d;
    moonKey.shadow.bias = -0.0005;
    moonKey.shadow.normalBias = 0.02;
    this.scene.add(moonKey);
    this.moonKey = moonKey;

    // Dramatic warm crimson-amber rim backlight for silhouette separation
    const rimLight = new THREE.DirectionalLight(0xe04c34, 0.85);
    rimLight.position.set(18, 12, 22);
    this.scene.add(rimLight);
  }

  _buildCathedralCourtyard() {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xa6b0c0,
      map: this.textures.stone.map,
      bumpMap: this.textures.stone.bumpMap,
      bumpScale: 0.11,
      roughnessMap: this.textures.stone.roughnessMap,
      roughness: 0.86,
      metalness: 0.12,
    });

    const pillarStoneMat = new THREE.MeshStandardMaterial({
      color: 0xb0b8c8,
      map: this.textures.stone.map,
      bumpMap: this.textures.stone.bumpMap,
      bumpScale: 0.14,
      roughness: 0.82,
      metalness: 0.12,
    });

    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.iron.map,
      bumpMap: this.textures.iron.bumpMap,
      bumpScale: 0.05,
      roughnessMap: this.textures.iron.roughnessMap,
      roughness: 0.36,
      metalness: 0.82,
    });

    const outerTerrainMat = new THREE.MeshStandardMaterial({
      color: 0x161a24,
      roughness: 0.96,
      metalness: 0.04,
    });

    // Extended surrounding dark wasteland ground (prevents floating box in empty void)
    const outerGround = new THREE.Mesh(new THREE.CircleGeometry(140, 40), outerTerrainMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.18;
    this.scene.add(outerGround);

    // Main circular gothic cathedral stone courtyard floor
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS + 1.6, ARENA_RADIUS + 2.2, 0.36, 48), stoneMat);
    floor.position.y = -0.18;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Elevated carved ritual stone ring + subtle crimson eclipse rune inlay at courtyard center
    const centerDisc = new THREE.Mesh(
      new THREE.CircleGeometry(6.8, 36),
      new THREE.MeshBasicMaterial({
        map: this.textures.rune,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    centerDisc.rotation.x = -Math.PI / 2;
    centerDisc.position.y = 0.025;
    this.scene.add(centerDisc);
    this.centerRuneDisc = centerDisc;

    // Monumental Blood Moon / Eclipse landmark looming behind the main northern cathedral arch
    const moonGroup = new THREE.Group();
    moonGroup.position.set(0, 26, -68);
    const moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(9.2, 36),
      new THREE.MeshBasicMaterial({ color: 0xe8d9ce, fog: false })
    );
    const moonHalo = new THREE.Mesh(
      new THREE.CircleGeometry(15.5, 36),
      new THREE.MeshBasicMaterial({
        map: this.textures.particle,
        color: 0xc22b2b,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    );
    moonHalo.position.z = -0.2;
    const eclipseCore = new THREE.Mesh(
      new THREE.CircleGeometry(7.2, 32),
      new THREE.MeshBasicMaterial({ color: 0x090b12, fog: false })
    );
    eclipseCore.position.set(1.1, 0.4, 0.15);
    moonGroup.add(moonHalo, moonDisc, eclipseCore);
    this.scene.add(moonGroup);
    this.moonGroup = moonGroup;

    // 8 inner ruined gothic pillars (composite plinth + shaft + ring + jagged broken top)
    const innerPillarRing = 16.2;
    const pillarGeoShaft = new THREE.CylinderGeometry(0.78, 0.92, 1, 10);
    const pillarGeoPlinth = new THREE.BoxGeometry(2.35, 0.72, 2.35);
    const pillarGeoCap = new THREE.BoxGeometry(2.05, 0.45, 2.05);

    for (let i = 0; i < 8; i++) {
      // Leave clear central northern sightline to the grand cathedral arch
      const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(angle) * innerPillarRing;
      const pz = Math.sin(angle) * innerPillarRing;
      const isBroken = i % 2 === 1;
      const height = isBroken ? 4.4 + (i % 3) * 1.1 : 9.4;

      const pGroup = new THREE.Group();
      pGroup.position.set(px, 0, pz);
      pGroup.rotation.y = -angle;

      const plinth = new THREE.Mesh(pillarGeoPlinth, pillarStoneMat);
      plinth.position.y = 0.36;
      plinth.castShadow = !this.isSoftwareGl;
      plinth.receiveShadow = true;

      const shaft = new THREE.Mesh(pillarGeoShaft, pillarStoneMat);
      shaft.scale.set(1, height, 1);
      shaft.position.y = 0.72 + height * 0.5;
      shaft.castShadow = !this.isSoftwareGl;
      shaft.receiveShadow = true;

      const ironBand = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.32, 10), darkIronMat);
      ironBand.position.y = 2.1;

      pGroup.add(plinth, shaft, ironBand);

      if (!isBroken) {
        const cap = new THREE.Mesh(pillarGeoCap, pillarStoneMat);
        cap.position.y = 0.72 + height + 0.22;
        cap.castShadow = !this.isSoftwareGl;
        pGroup.add(cap);
      } else {
        // Jagged stone fracture wedge + fallen column drum nearby
        const shard = new THREE.Mesh(new THREE.ConeGeometry(0.78, 1.3, 6), pillarStoneMat);
        shard.position.set(0.1, 0.72 + height + 0.5, 0);
        shard.rotation.z = 0.22;
        pGroup.add(shard);
      }

      this.scene.add(pGroup);
      this.pillars.push({ x: px, z: pz, radius: 1.25 });
      this.wallColliders.push(shaft);
    }

    // Grand Ruined Gothic Cathedral Arch Landmark on the North Edge (z = -24.5)
    // Clearly framed in initial spawn camera view!
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -ARENA_RADIUS - 0.8);
    const towerGeo = new THREE.BoxGeometry(3.2, 15.5, 3.2);
    const leftTower = new THREE.Mesh(towerGeo, pillarStoneMat);
    leftTower.position.set(-6.4, 7.75, 0);
    leftTower.castShadow = !this.isSoftwareGl;
    leftTower.receiveShadow = true;

    const rightTower = new THREE.Mesh(towerGeo, pillarStoneMat);
    rightTower.position.set(6.4, 7.75, 0);
    rightTower.castShadow = !this.isSoftwareGl;
    rightTower.receiveShadow = true;

    // Pointed gothic arch lintel spanning towers
    const archLeftRib = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.6, 2.2), pillarStoneMat);
    archLeftRib.position.set(-3.1, 13.8, 0);
    archLeftRib.rotation.z = 0.44;
    const archRightRib = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.6, 2.2), pillarStoneMat);
    archRightRib.position.set(3.1, 13.8, 0);
    archRightRib.rotation.z = -0.44;

    // Tall iron gothic spire finials crowning the ruined arch
    const spireGeo = new THREE.ConeGeometry(1.1, 5.2, 5);
    const leftSpire = new THREE.Mesh(spireGeo, darkIronMat);
    leftSpire.position.set(-6.4, 18.1, 0);
    const rightSpire = new THREE.Mesh(spireGeo, darkIronMat);
    rightSpire.position.set(6.4, 18.1, 0);

    // Wrought-iron gothic gate spears flanking the arch
    for (let s = -4; s <= 4; s++) {
      if (Math.abs(s) <= 1) continue;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 7.5, 6), darkIronMat);
      bar.position.set(s * 1.15, 3.75, 0.6);
      archGroup.add(bar);
    }

    archGroup.add(leftTower, rightTower, archLeftRib, archRightRib, leftSpire, rightSpire);
    this.scene.add(archGroup);

    // Outer perimeter ruined stone parapet segments + jagged crags (natural outdoor gothic bastion ring)
    const wallCount = 16;
    const wallSegGeo = new THREE.BoxGeometry(6.2, 2.2, 1.4);
    for (let i = 0; i < wallCount; i++) {
      const a = (i / wallCount) * Math.PI * 2;
      // Leave open north arch vista
      if (Math.abs(Math.sin(a) + 1) < 0.12 && Math.abs(Math.cos(a)) < 0.35) continue;

      const wx = Math.cos(a) * (ARENA_RADIUS + 1.2);
      const wz = Math.sin(a) * (ARENA_RADIUS + 1.2);
      const seg = new THREE.Mesh(wallSegGeo, pillarStoneMat);
      const hScale = 0.75 + ((i * 7) % 5) * 0.28;
      seg.scale.set(1, hScale, 1);
      seg.position.set(wx, 1.1 * hScale, wz);
      seg.rotation.y = -a + Math.PI / 2;
      seg.receiveShadow = true;
      this.scene.add(seg);

      // Buttress iron spikes / ruined gothic arches on outer ring
      if (i % 3 === 0) {
        const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.5, 7.8, 1.9), pillarStoneMat);
        buttress.position.set(Math.cos(a) * (ARENA_RADIUS + 2.4), 3.9, Math.sin(a) * (ARENA_RADIUS + 2.4));
        buttress.rotation.y = -a;
        this.scene.add(buttress);
      }
    }

    // Distant jagged mountain crags & broken cathedral silhouettes beyond arena in fog
    const cragGeo = new THREE.ConeGeometry(7.5, 22, 5);
    const cragCount = 18;
    const cragMesh = new THREE.InstancedMesh(cragGeo, outerTerrainMat, cragCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < cragCount; i++) {
      const a = (i / cragCount) * Math.PI * 2 + 0.15;
      const dist = 46 + (i % 3) * 14;
      const sx = 0.85 + (i % 4) * 0.25;
      const sy = 0.7 + ((i * 3) % 5) * 0.32;
      dummy.position.set(Math.cos(a) * dist, 7 * sy - 2, Math.sin(a) * dist);
      dummy.rotation.set((i % 3 - 1) * 0.08, i * 1.1, (i % 2 - 0.5) * 0.1);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      cragMesh.setMatrixAt(i, dummy.matrix);
    }
    cragMesh.computeBoundingSphere();
    this.scene.add(cragMesh);

    // 4 Burning Gothic Braziers with flickering warm orange point lights and layered flame cores
    const brazierAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    const brazierRadius = 11.8;
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff6a1a,
      transparent: true,
      opacity: 0.82,
    });
    const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe48a });
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0x301008,
      emissive: 0xff4510,
      emissiveIntensity: 2.2,
      roughness: 0.9,
    });

    for (let i = 0; i < brazierAngles.length; i++) {
      const a = brazierAngles[i];
      const bx = Math.cos(a) * brazierRadius;
      const bz = Math.sin(a) * brazierRadius;

      const bGroup = new THREE.Group();
      bGroup.position.set(bx, 0, bz);

      // Composite wrought-iron tripod & fire bowl
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.65, 0.35, 8), pillarStoneMat);
      pedestal.position.y = 0.175;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.35, 8), darkIronMat);
      stem.position.y = 0.95;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.36, 0.52, 8), darkIronMat);
      bowl.position.y = 1.78;
      const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.55, 0.18, 8), coalMat);
      coals.position.y = 2.02;

      const flameGroup = new THREE.Group();
      flameGroup.position.y = 2.1;
      const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.35, 6), flameOuterMat);
      flameOuter.position.y = 0.58;
      const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.85, 6), flameCoreMat);
      flameInner.position.y = 0.36;
      flameGroup.add(flameOuter, flameInner);
      this.flameMeshes.push(flameGroup);

      bGroup.add(pedestal, stem, bowl, coals, flameGroup);
      this.scene.add(bGroup);

      // Rich warm orange torchlight contrasting against cold moonlit scene
      const pLight = new THREE.PointLight(0xff7424, 7.6, 21, 1.65);
      pLight.position.set(bx, 2.9, bz);
      this.scene.add(pLight);
      this.brazierLights.push({ light: pLight, baseIntensity: 7.6, phase: i * 1.7 });
      this.brazierPositions.push(new THREE.Vector3(bx, 2.45, bz));

      this.pillars.push({ x: bx, z: bz, radius: 0.72 });
    }

    // Scattered gothic debris stones near perimeter pillars (InstancedMesh)
    const rubbleGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const rubbleCount = 28;
    const rubbleInst = new THREE.InstancedMesh(rubbleGeo, pillarStoneMat, rubbleCount);
    for (let i = 0; i < rubbleCount; i++) {
      const a = (i / rubbleCount) * Math.PI * 2 + 0.3;
      const r = 14.5 + (i % 5) * 1.9;
      const s = 0.65 + (i % 4) * 0.32;
      dummy.position.set(Math.cos(a) * r, s * 0.22, Math.sin(a) * r);
      dummy.rotation.set(i * 0.7, i * 1.3, i * 0.4);
      dummy.scale.set(s * 1.2, s * 0.68, s);
      dummy.updateMatrix();
      rubbleInst.setMatrixAt(i, dummy.matrix);
    }
    rubbleInst.computeBoundingSphere();
    this.scene.add(rubbleInst);

    // Pre-warm shaders on GPU devices
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  addTrauma(amount, dirX = 1, dirY = 0.4, dirZ = 0) {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
    this.shakeDir.set(dirX, dirY, dirZ).normalize();
  }

  kickFov(amount) {
    this.fovKick = Math.min(12, this.fovKick + amount);
  }

  rotateCamera(deltaYaw, deltaPitch = 0) {
    this.cameraYaw -= deltaYaw;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + deltaPitch, 0.14, 0.78);
  }

  resize() {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = this.mountEl.clientHeight || window.innerHeight;
    this.cameraProfile = getResponsiveCameraProfile(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.fov = this.cameraProfile.fov + this.fovKick;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    return this.cameraProfile;
  }

  updateAtmosphere(dt, elapsed, isBerserk = false) {
    // Flicker brazier lights & flames
    for (let i = 0; i < this.brazierLights.length; i++) {
      const b = this.brazierLights[i];
      const flicker =
        Math.sin(elapsed * 9.5 + b.phase) * 0.65 +
        Math.sin(elapsed * 17.3 + b.phase * 2.1) * 0.35;
      b.light.intensity = b.baseIntensity + flicker;
      const flame = this.flameMeshes[i];
      if (flame) {
        flame.scale.set(
          1 + flicker * 0.12,
          1 + Math.sin(elapsed * 14 + b.phase) * 0.22,
          1 + flicker * 0.12
        );
      }
    }

    // Center ritual rune subtle pulse
    if (this.centerRuneDisc) {
      this.centerRuneDisc.rotation.z = elapsed * 0.08;
      this.centerRuneDisc.material.opacity = isBerserk
        ? 0.68 + Math.sin(elapsed * 7) * 0.18
        : 0.32 + Math.sin(elapsed * 2.2) * 0.08;
    }

    // Emit rising brazier embers periodically
    this.emberTimer += dt;
    if (this.emberTimer >= 0.065) {
      this.emberTimer = 0;
      for (let i = 0; i < this.brazierPositions.length; i++) {
        const bp = this.brazierPositions[i];
        this.particles.emit({
          x: bp.x + (Math.random() - 0.5) * 0.6,
          y: bp.y + 0.15,
          z: bp.z + (Math.random() - 0.5) * 0.6,
          vx: (Math.random() - 0.5) * 0.9,
          vy: 1.8 + Math.random() * 1.9,
          vz: (Math.random() - 0.5) * 0.9,
          r: 1.0,
          g: 0.42 + Math.random() * 0.35,
          b: 0.08,
          life: 0.9 + Math.random() * 0.9,
          gravity: 0.4,
        });
      }
    }

    // Slightly tint fog crimson during Berserker Armor mode
    const targetFogR = isBerserk ? 0.12 : 0.043;
    const targetFogG = isBerserk ? 0.032 : 0.055;
    const targetFogB = isBerserk ? 0.045 : 0.086;
    const fLerp = 1 - Math.exp(-3.5 * dt);
    this.scene.fog.color.r += (targetFogR - this.scene.fog.color.r) * fLerp;
    this.scene.fog.color.g += (targetFogG - this.scene.fog.color.g) * fLerp;
    this.scene.fog.color.b += (targetFogB - this.scene.fog.color.b) * fLerp;
    this.scene.background.copy(this.scene.fog.color);

    this.particles.update(dt);
  }

  updateCamera(dt, targetPos, mode = 'playing', isBerserk = false) {
    const dampAlpha = 1 - Math.exp(-8.5 * dt);

    if (mode === 'title') {
      // Dramatic atmospheric hero showcase orbit with cathedral arch & blood moon behind
      this.titleOrbitAngle += dt * 0.18;
      const orbitR = this.cameraProfile.mode === 'mobile-portrait' ? 8.8 : 6.6;
      const offsetX = Math.sin(this.titleOrbitAngle) * 2.1 + (this.cameraProfile.mode === 'mobile-portrait' ? 0 : -1.5);
      _v1.set(targetPos.x + offsetX, targetPos.y + 2.35, targetPos.z + orbitR);
      _v2.set(targetPos.x + (this.cameraProfile.mode === 'mobile-portrait' ? 0 : -1.4), targetPos.y + 1.55, targetPos.z - 2.2);
      this.currentCamPos.lerp(_v1, 1 - Math.exp(-4.0 * dt));
      this.currentLookAt.lerp(_v2, 1 - Math.exp(-4.0 * dt));
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    const prof = this.cameraProfile;
    const dist = prof.distance + (isBerserk ? 0.9 : 0);
    const horizDist = dist * Math.cos(this.cameraPitch);
    const vertDist = Math.max(2.1, dist * Math.sin(this.cameraPitch) + prof.heightOffset * 0.35);

    const desiredX = targetPos.x + Math.sin(this.cameraYaw) * horizDist;
    const desiredZ = targetPos.z + Math.cos(this.cameraYaw) * horizDist;
    const desiredY = targetPos.y + vertDist;

    // Keep camera inside outer perimeter to avoid clipping behind parapet
    const maxCamR = ARENA_RADIUS - 0.6;
    const camR = Math.hypot(desiredX, desiredZ);
    if (camR > maxCamR) {
      const scale = maxCamR / camR;
      _v1.set(desiredX * scale, desiredY + 0.6, desiredZ * scale);
    } else {
      _v1.set(desiredX, desiredY, desiredZ);
    }

    _v2.set(targetPos.x, targetPos.y + prof.lookAheadY, targetPos.z);

    this.currentCamPos.lerp(_v1, dampAlpha);
    this.currentLookAt.lerp(_v2, 1 - Math.exp(-12.0 * dt));

    // Directional trauma^2 screen shake
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    const shakeMag = this.shakeTrauma * this.shakeTrauma * 0.65;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (shakeMag > 0.001) {
      const jitter = Math.sin(performance.now() * 0.095);
      sx = (this.shakeDir.x * jitter + (Math.random() - 0.5) * 0.6) * shakeMag;
      sy = (this.shakeDir.y * jitter + (Math.random() - 0.5) * 0.5) * shakeMag;
      sz = (this.shakeDir.z * jitter + (Math.random() - 0.5) * 0.6) * shakeMag;
    }

    // Smooth FOV kick decay
    const targetFov = prof.fov + this.fovKick + (isBerserk ? 4.5 : 0);
    this.fovKick = Math.max(0, this.fovKick - dt * 18);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-10 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(
      this.currentCamPos.x + sx,
      Math.max(1.2, this.currentCamPos.y + sy),
      this.currentCamPos.z + sz
    );
    _rayDir.set(this.currentLookAt.x + sx * 0.3, this.currentLookAt.y + sy * 0.3, this.currentLookAt.z + sz * 0.3);
    this.camera.lookAt(_rayDir);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Software-WebGL pacing helper (per threejs skill): waits for CPU WebGL draw fence
   * to complete before pausing 80ms so headless Chromium never starves.
   */
  afterDraw(cb) {
    const gl = this.renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      return window.setTimeout(cb, 80);
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this._pendingTimer = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this._pendingTimer = window.setTimeout(cb, 80);
      }
    };
    this._pendingTimer = window.setTimeout(poll, 5);
    return this._pendingTimer;
  }

  dispose() {
    if (this._pendingTimer) clearTimeout(this._pendingTimer);
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.renderer.dispose();
  }
}
