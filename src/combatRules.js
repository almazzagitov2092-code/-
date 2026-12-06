/**
 * Pure, decoupled gameplay rules, combat math, wave schedules, and responsive camera profiles.
 * Designed for deterministic unit testing and shared by player, enemy, weapon, and scene modules.
 */

export const ARENA_RADIUS = 23.5;

export const COMBO_STEPS = [
  {
    id: 0,
    name: 'right_cleave',
    duration: 0.48,
    windup: 0.13,
    activeStart: 0.13,
    activeEnd: 0.30,
    damageMult: 1.0,
    range: 4.1,
    arcRad: Math.PI * 0.92,
    knockback: 7.5,
    hitstop: 0.036,
    breaksGuard: false,
    lungeSpeed: 5.5,
  },
  {
    id: 1,
    name: 'left_cleave',
    duration: 0.48,
    windup: 0.12,
    activeStart: 0.12,
    activeEnd: 0.29,
    damageMult: 1.15,
    range: 4.2,
    arcRad: Math.PI * 0.96,
    knockback: 8.5,
    hitstop: 0.040,
    breaksGuard: false,
    lungeSpeed: 6.0,
  },
  {
    id: 2,
    name: 'upward_launch',
    duration: 0.56,
    windup: 0.15,
    activeStart: 0.15,
    activeEnd: 0.34,
    damageMult: 1.35,
    range: 4.4,
    arcRad: Math.PI * 0.85,
    knockback: 11.0,
    hitstop: 0.045,
    breaksGuard: false,
    lungeSpeed: 7.2,
  },
  {
    id: 3,
    name: 'overhead_slam',
    duration: 0.72,
    windup: 0.22,
    activeStart: 0.22,
    activeEnd: 0.42,
    damageMult: 1.85,
    range: 4.9,
    arcRad: Math.PI * 1.15,
    knockback: 16.5,
    hitstop: 0.055,
    breaksGuard: true,
    lungeSpeed: 8.5,
  },
];

export const DASH_ATTACK_SPEC = {
  id: 4,
  name: 'dash_cleave',
  duration: 0.44,
  windup: 0.08,
  activeStart: 0.08,
  activeEnd: 0.26,
  damageMult: 1.4,
  range: 4.6,
  arcRad: Math.PI * 1.05,
  knockback: 13.0,
  hitstop: 0.045,
  breaksGuard: true,
  lungeSpeed: 10.5,
};

export const COUNTER_SLASH_SPEC = {
  id: 5,
  name: 'counter_slash',
  duration: 0.50,
  windup: 0.06,
  activeStart: 0.06,
  activeEnd: 0.28,
  damageMult: 2.2,
  range: 5.0,
  arcRad: Math.PI * 1.35,
  knockback: 17.0,
  hitstop: 0.055,
  breaksGuard: true,
  lungeSpeed: 9.0,
};

export const UPGRADE_POOL = [
  {
    id: 'sword_damage',
    nameKey: 'upgSwordName',
    descKey: 'upgSwordDesc',
    statBadge: '+25% DMG',
    apply(stats) {
      stats.swordDamageMult *= 1.25;
      stats.knockbackMult *= 1.15;
    },
  },
  {
    id: 'cannon_reload',
    nameKey: 'upgCannonName',
    descKey: 'upgCannonDesc',
    statBadge: '-28% CD',
    apply(stats) {
      stats.cooldownMult *= 0.72;
      stats.cannonRadiusMult *= 1.2;
    },
  },
  {
    id: 'berserk_duration',
    nameKey: 'upgBerserkName',
    descKey: 'upgBerserkDesc',
    statBadge: '+3.5s RAGE',
    apply(stats) {
      stats.berserkDuration += 3.5;
      stats.rageGainMult *= 1.25;
    },
  },
  {
    id: 'max_vitality',
    nameKey: 'upgVitalityName',
    descKey: 'upgVitalityDesc',
    statBadge: '+35 HP',
    apply(stats) {
      stats.maxHp += 35;
      stats.healAmount = 55;
    },
  },
];

/**
 * Normalize an angle in radians to [-PI, PI].
 */
export function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Sector / arc hitbox test on the XZ plane.
 * Forward vector is (Math.sin(facingYaw), Math.cos(facingYaw)).
 */
export function isTargetInSwordArc(
  originX,
  originZ,
  facingYaw,
  targetX,
  targetZ,
  targetRadius,
  range,
  arcRad
) {
  const dx = targetX - originX;
  const dz = targetZ - originZ;
  const distSq = dx * dx + dz * dz;
  const maxDist = range + targetRadius;
  if (distSq > maxDist * maxDist) return false;
  if (distSq < 0.0001) return true;

  // Very close targets inside sword hilt radius always connect
  if (distSq <= (targetRadius + 0.9) * (targetRadius + 0.9)) return true;

  const angleToTarget = Math.atan2(dx, dz);
  const diff = Math.abs(normalizeAngle(angleToTarget - facingYaw));
  const dist = Math.sqrt(distSq);
  const angularSlack = Math.asin(Math.min(1, targetRadius / Math.max(dist, 0.01)));
  return diff <= arcRad * 0.5 + angularSlack;
}

/**
 * Compute melee or projectile hit result against a target (handles Armored Knight front shields).
 */
export function resolveStrikeDamage({
  baseDamage,
  damageMult = 1.0,
  isBerserk = false,
  breaksGuard = false,
  targetShielded = false,
  targetFacingAngle = 0,
  strikeFromX = 0,
  strikeFromZ = 0,
  targetX = 0,
  targetZ = 0,
}) {
  const berserkMult = isBerserk ? 1.65 : 1.0;
  let finalDamage = Math.round(baseDamage * damageMult * berserkMult);
  let blocked = false;
  let guardBroken = false;

  if (targetShielded) {
    const angleToAttacker = Math.atan2(strikeFromX - targetX, strikeFromZ - targetZ);
    const frontDiff = Math.abs(normalizeAngle(angleToAttacker - targetFacingAngle));
    const hitFront = frontDiff < Math.PI * 0.52;

    if (hitFront) {
      if (breaksGuard || isBerserk) {
        guardBroken = true;
        finalDamage = Math.round(finalDamage * 0.85);
      } else {
        blocked = true;
        finalDamage = Math.max(4, Math.round(finalDamage * 0.15));
      }
    }
  }

  return {
    damage: finalDamage,
    blocked,
    guardBroken,
    heavyDismember: isBerserk || breaksGuard || finalDamage >= 55,
  };
}

/**
 * Wave composition generator:
 * - Every 3rd wave includes the Towering Apostle Boss + supporting minions.
 * - Difficulty ramps across wave count via enemy count, archetype mix, and HP scaling.
 */
export function buildWavePlan(waveNumber) {
  const wave = Math.max(1, Math.floor(waveNumber));
  const isBossWave = wave % 3 === 0;
  const hpScale = 1 + (wave - 1) * 0.14;
  const spawns = [];

  if (isBossWave) {
    spawns.push({ type: 'apostle', hpScale: 1 + Math.floor(wave / 3 - 1) * 0.35 });
    const escortCount = Math.min(5, 2 + Math.floor(wave / 3));
    for (let i = 0; i < escortCount; i++) {
      spawns.push({
        type: i % 2 === 0 ? 'swordsman' : 'ghoul',
        hpScale,
      });
    }
  } else {
    const baseCount = Math.min(14, 4 + wave * 2);
    for (let i = 0; i < baseCount; i++) {
      let type = 'swordsman';
      if (wave >= 2 && i % 4 === 2) {
        type = 'ghoul';
      }
      if (wave >= 2 && i % 5 === 3) {
        type = 'knight';
      }
      if (wave >= 4 && i % 3 === 1) {
        type = 'ghoul';
      }
      spawns.push({ type, hpScale });
    }
  }

  return {
    wave,
    isBossWave,
    spawns,
  };
}

/**
 * Should an upgrade modal trigger after clearing `clearedWave`?
 * Prompt specifies: "Quick 3-card roguelite choice every 2 waves".
 */
export function shouldOfferUpgradeAfterWave(clearedWave) {
  return clearedWave > 0 && clearedWave % 2 === 0;
}

/**
 * Pick 3 distinct upgrade cards deterministically or randomly.
 */
export function pickUpgradeChoices(rng = Math.random) {
  const pool = [...UPGRADE_POOL];
  const chosen = [];
  while (chosen.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}

/**
 * Compute responsive camera profile based on viewport width & height.
 * Covers Desktop Landscape, Mobile Landscape, and Mobile Portrait cleanly.
 */
export function getResponsiveCameraProfile(width, height) {
  const safeH = Math.max(1, height);
  const aspect = width / safeH;

  if (aspect < 0.85) {
    // Mobile Portrait: wider vertical FOV and pulled-back distance so surrounding threats stay visible
    return {
      mode: 'mobile-portrait',
      fov: 66,
      distance: 13.8,
      heightOffset: 6.4,
      lookAheadY: 1.5,
    };
  }
  if (width <= 960 && aspect >= 0.85) {
    // Mobile Landscape
    return {
      mode: 'mobile-landscape',
      fov: 58,
      distance: 10.6,
      heightOffset: 4.8,
      lookAheadY: 1.45,
    };
  }
  // Desktop Landscape
  return {
    mode: 'desktop-landscape',
    fov: 54,
    distance: 9.8,
    heightOffset: 4.6,
    lookAheadY: 1.55,
  };
}

/**
 * Clamp a point inside the circular courtyard arena and push out of pillar colliders.
 */
export function resolveArenaCollisions(x, z, radius, pillars) {
  let outX = x;
  let outZ = z;

  // Push out of circular pillars
  if (pillars) {
    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      const dx = outX - p.x;
      const dz = outZ - p.z;
      const minDist = radius + p.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = minDist - dist;
          outX += (dx / dist) * push;
          outZ += (dz / dist) * push;
        } else {
          outX += minDist;
        }
      }
    }
  }

  // Clamp inside courtyard radius
  const maxR = ARENA_RADIUS - radius;
  const rSq = outX * outX + outZ * outZ;
  if (rSq > maxR * maxR) {
    const r = Math.sqrt(rSq);
    outX = (outX / r) * maxR;
    outZ = (outZ / r) * maxR;
  }

  return { x: outX, z: outZ };
}
