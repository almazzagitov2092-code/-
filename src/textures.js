/**
 * Procedural PBR Texture Generator using offscreen HTML5 Canvas.
 * Generates seamless weathered gothic stone, scratched dark iron, leather/cloth weave,
 * glowing crimson runes, radial particle sprites, and soft radial contact shadows.
 */

import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function finalizeTexture(canvas, { isColor = true, repeat = 1, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Weathered gothic cathedral flagstones (diffuse + bump + roughness).
 */
export function createGothicStoneTextures(maxAnisotropy = 4) {
  const size = 512;
  const rand = mulberry32(41029);

  const diffCanvas = makeCanvas(size);
  const bumpCanvas = makeCanvas(size);
  const roughCanvas = makeCanvas(size);

  const dCtx = diffCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  // Deep mortar base
  dCtx.fillStyle = '#14171d';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);

  const rows = 4;
  const rowH = size / rows;

  for (let row = 0; row < rows; row++) {
    const cols = row % 2 === 0 ? 4 : 3;
    const offset = row % 2 === 0 ? 0 : size / 6;
    const colW = size / cols;

    for (let col = -1; col <= cols; col++) {
      const x = col * colW + offset;
      const y = row * rowH;
      const pad = 4;
      const w = colW - pad * 2;
      const h = rowH - pad * 2;

      const shade = 44 + Math.floor(rand() * 24);
      const blueTint = 6 + Math.floor(rand() * 10);
      dCtx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + blueTint})`;
      dCtx.fillRect(x + pad, y + pad, w, h);

      // Stone slab elevation in bump map
      const bVal = 155 + Math.floor(rand() * 45);
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.fillRect(x + pad, y + pad, w, h);

      // Subtle bevel edge
      bCtx.strokeStyle = 'rgb(90,90,90)';
      bCtx.lineWidth = 4;
      bCtx.strokeRect(x + pad + 2, y + pad + 2, w - 4, h - 4);

      // Roughness per block (damp patches vs dry stone)
      const rVal = 140 + Math.floor(rand() * 85);
      rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      rCtx.fillRect(x + pad, y + pad, w, h);
    }
  }

  // Pitting, weathered speckles, moss/ash stains
  for (let i = 0; i < 4200; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 1 + rand() * 3.5;
    const dark = rand() > 0.45;
    dCtx.fillStyle = dark ? 'rgba(10, 12, 16, 0.22)' : 'rgba(110, 122, 138, 0.12)';
    dCtx.beginPath();
    dCtx.arc(px, py, rad, 0, Math.PI * 2);
    dCtx.fill();

    bCtx.fillStyle = dark ? 'rgba(40,40,40,0.28)' : 'rgba(235,235,235,0.16)';
    bCtx.beginPath();
    bCtx.arc(px, py, rad * 0.9, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Cracks across flagstones
  for (let c = 0; c < 18; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    dCtx.strokeStyle = 'rgba(8, 10, 14, 0.72)';
    bCtx.strokeStyle = 'rgba(20, 20, 20, 0.85)';
    dCtx.lineWidth = 1.2 + rand() * 1.4;
    bCtx.lineWidth = 2.0;
    dCtx.beginPath();
    bCtx.beginPath();
    dCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rand() - 0.5) * 42;
      cy += (rand() - 0.5) * 42;
      dCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    dCtx.stroke();
    bCtx.stroke();
  }

  return {
    map: finalizeTexture(diffCanvas, { isColor: true, repeat: 8, anisotropy: maxAnisotropy }),
    bumpMap: finalizeTexture(bumpCanvas, { isColor: false, repeat: 8, anisotropy: maxAnisotropy }),
    roughnessMap: finalizeTexture(roughCanvas, { isColor: false, repeat: 8, anisotropy: maxAnisotropy }),
  };
}

/**
 * Forged dark iron metal with battle scratches and hammered grain (Dragonslayer, armor, pillars).
 */
export function createDarkIronTextures(maxAnisotropy = 4) {
  const size = 256;
  const rand = mulberry32(7731);

  const diffCanvas = makeCanvas(size);
  const bumpCanvas = makeCanvas(size);
  const roughCanvas = makeCanvas(size);

  const dCtx = diffCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  dCtx.fillStyle = '#333842';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#6e6e6e';
  rCtx.fillRect(0, 0, size, size);

  // Hammered iron mottling
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 11;
    const shade = 38 + Math.floor(rand() * 34);
    dCtx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 10}, 0.25)`;
    dCtx.beginPath();
    dCtx.arc(x, y, r, 0, Math.PI * 2);
    dCtx.fill();

    const bv = 100 + Math.floor(rand() * 55);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();

    const rv = 75 + Math.floor(rand() * 85);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Sharp metallic battle scratches
  for (let s = 0; s < 140; s++) {
    const x1 = rand() * size;
    const y1 = rand() * size;
    const angle = (rand() - 0.5) * 1.1;
    const len = 14 + rand() * 56;
    const x2 = x1 + Math.cos(angle) * len;
    const y2 = y1 + Math.sin(angle) * len;

    dCtx.strokeStyle = rand() > 0.35 ? 'rgba(170, 182, 198, 0.35)' : 'rgba(18, 20, 24, 0.45)';
    dCtx.lineWidth = 0.7 + rand() * 1.1;
    dCtx.beginPath();
    dCtx.moveTo(x1, y1);
    dCtx.lineTo(x2, y2);
    dCtx.stroke();

    bCtx.strokeStyle = 'rgba(215, 215, 215, 0.45)';
    bCtx.lineWidth = 1.0;
    bCtx.beginPath();
    bCtx.moveTo(x1, y1);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();

    rCtx.strokeStyle = 'rgba(40, 40, 40, 0.55)';
    rCtx.lineWidth = 1.2;
    rCtx.beginPath();
    rCtx.moveTo(x1, y1);
    rCtx.lineTo(x2, y2);
    rCtx.stroke();
  }

  return {
    map: finalizeTexture(diffCanvas, { isColor: true, repeat: 2, anisotropy: maxAnisotropy }),
    bumpMap: finalizeTexture(bumpCanvas, { isColor: false, repeat: 2, anisotropy: maxAnisotropy }),
    roughnessMap: finalizeTexture(roughCanvas, { isColor: false, repeat: 2, anisotropy: maxAnisotropy }),
  };
}

/**
 * Weathered leather & coarse dark cloth weave (cape, straps, tunics).
 */
export function createClothLeatherTextures(maxAnisotropy = 4) {
  const size = 256;
  const rand = mulberry32(99123);

  const diffCanvas = makeCanvas(size);
  const bumpCanvas = makeCanvas(size);
  const dCtx = diffCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  dCtx.fillStyle = '#1b191d';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  // Cross-hatch cloth weave
  const step = 6;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const parity = ((x / step) + (y / step)) % 2 === 0;
      const v = parity ? 34 : 22;
      dCtx.fillStyle = `rgb(${v}, ${v - 2}, ${v + 2})`;
      dCtx.fillRect(x, y, step - 1, step - 1);

      const bv = parity ? 145 : 95;
      bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bCtx.fillRect(x, y, step - 1, step - 1);
    }
  }

  // Dust & dried grime along fabric
  for (let i = 0; i < 400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    dCtx.fillStyle = 'rgba(48, 42, 46, 0.14)';
    dCtx.fillRect(x, y, 6 + rand() * 14, 2 + rand() * 5);
  }

  return {
    map: finalizeTexture(diffCanvas, { isColor: true, repeat: 3, anisotropy: maxAnisotropy }),
    bumpMap: finalizeTexture(bumpCanvas, { isColor: false, repeat: 3, anisotropy: maxAnisotropy }),
  };
}

/**
 * Glowing crimson ritual rune circle for arena center & boss telegraphs.
 */
export function createRuneCircleTexture(maxAnisotropy = 4) {
  const size = 512;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft outer crimson glow
  const grad = ctx.createRadialGradient(cx, cy, size * 0.12, cx, cy, size * 0.49);
  grad.addColorStop(0, 'rgba(180, 20, 28, 0.0)');
  grad.addColorStop(0.65, 'rgba(200, 24, 34, 0.16)');
  grad.addColorStop(0.88, 'rgba(255, 50, 50, 0.55)');
  grad.addColorStop(1, 'rgba(160, 10, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 78, 68, 0.92)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.43, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp Brand-inspired angular runes around the ring
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rx = cx + Math.cos(a) * size * 0.395;
    const ry = cy + Math.sin(a) * size * 0.395;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(a + Math.PI / 2);
    ctx.strokeStyle = 'rgba(255, 110, 88, 0.95)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 11);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.moveTo(0, -14);
    ctx.lineTo(0, 14);
    ctx.stroke();
    ctx.restore();
  }

  // Inner dark eclipse sigil
  ctx.strokeStyle = 'rgba(255, 65, 55, 0.72)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 86);
  ctx.lineTo(cx + 42, cy - 18);
  ctx.lineTo(cx - 42, cy + 28);
  ctx.lineTo(cx, cy + 86);
  ctx.lineTo(cx + 42, cy + 28);
  ctx.lineTo(cx - 42, cy - 18);
  ctx.closePath();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial particle sprite for embers, blood bursts, cannon fire, and soul orbs.
 */
export function createRadialParticleTexture() {
  const size = 64;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.35, 'rgba(255, 230, 200, 0.8)');
  g.addColorStop(0.75, 'rgba(255, 120, 80, 0.25)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial dark contact shadow disc for grounding hero, enemies, and pickups.
 */
export function createContactShadowTexture() {
  const size = 128;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(2, 4, 8, 0.85)');
  g.addColorStop(0.55, 'rgba(2, 4, 8, 0.42)');
  g.addColorStop(1, 'rgba(2, 4, 8, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
