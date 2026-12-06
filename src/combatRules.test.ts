import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_RADIUS,
  buildWavePlan,
  getResponsiveCameraProfile,
  isTargetInSwordArc,
  pickUpgradeChoices,
  resolveArenaCollisions,
  resolveStrikeDamage,
  shouldOfferUpgradeAfterWave,
} from './combatRules.js';

test('sword arc hitbox detects enemies in front within range and rejects enemies behind', () => {
  // Facing +Z (yaw = 0)
  assert.equal(isTargetInSwordArc(0, 0, 0, 0, 3.2, 0.6, 4.1, Math.PI * 0.9), true);
  assert.equal(isTargetInSwordArc(0, 0, 0, 0, -3.5, 0.6, 4.1, Math.PI * 0.9), false);
  assert.equal(isTargetInSwordArc(0, 0, 0, 0, 6.5, 0.6, 4.1, Math.PI * 0.9), false);
});

test('Armored Knight front shield blocks light strikes and shatters on guard-break or Berserk strikes', () => {
  // Knight at (0, 5) facing -Z (yaw = PI), player strikes from (0, 0) (directly in front)
  const lightHit = resolveStrikeDamage({
    baseDamage: 30,
    damageMult: 1.0,
    isBerserk: false,
    breaksGuard: false,
    targetShielded: true,
    targetFacingAngle: Math.PI,
    strikeFromX: 0,
    strikeFromZ: 0,
    targetX: 0,
    targetZ: 5,
  });
  assert.equal(lightHit.blocked, true);
  assert.equal(lightHit.guardBroken, false);
  assert.ok(lightHit.damage < 10);

  const cannonOrSlam = resolveStrikeDamage({
    baseDamage: 50,
    damageMult: 1.5,
    isBerserk: false,
    breaksGuard: true,
    targetShielded: true,
    targetFacingAngle: Math.PI,
    strikeFromX: 0,
    strikeFromZ: 0,
    targetX: 0,
    targetZ: 5,
  });
  assert.equal(cannonOrSlam.blocked, false);
  assert.equal(cannonOrSlam.guardBroken, true);
  assert.equal(cannonOrSlam.heavyDismember, true);
});

test('every 3rd wave spawns the Towering Apostle Boss and every 2nd wave offers upgrades', () => {
  assert.equal(buildWavePlan(1).isBossWave, false);
  assert.equal(buildWavePlan(2).isBossWave, false);
  const w3 = buildWavePlan(3);
  assert.equal(w3.isBossWave, true);
  assert.equal(w3.spawns[0].type, 'apostle');

  assert.equal(shouldOfferUpgradeAfterWave(1), false);
  assert.equal(shouldOfferUpgradeAfterWave(2), true);
  assert.equal(shouldOfferUpgradeAfterWave(3), false);
  assert.equal(shouldOfferUpgradeAfterWave(4), true);

  const choices = pickUpgradeChoices(() => 0.1);
  assert.equal(choices.length, 3);
  const ids = new Set(choices.map((c) => c.id));
  assert.equal(ids.size, 3);
});

test('responsive camera adapts across Desktop Landscape, Mobile Landscape, and Mobile Portrait', () => {
  const desk = getResponsiveCameraProfile(1440, 900);
  const mobLand = getResponsiveCameraProfile(844, 390);
  const mobPort = getResponsiveCameraProfile(390, 844);

  assert.equal(desk.mode, 'desktop-landscape');
  assert.equal(mobLand.mode, 'mobile-landscape');
  assert.equal(mobPort.mode, 'mobile-portrait');
  assert.ok(mobPort.fov > desk.fov);
  assert.ok(mobPort.distance > desk.distance);
});

test('arena and pillar collision resolver keeps actors inside courtyard and outside pillars', () => {
  const pillars = [{ x: 5, z: 0, radius: 1.25 }];
  const pushedPillar = resolveArenaCollisions(5.1, 0, 0.65, pillars);
  const distFromPillar = Math.hypot(pushedPillar.x - 5, pushedPillar.z);
  assert.ok(distFromPillar >= 1.89);

  const clampedOuter = resolveArenaCollisions(40, 0, 0.65, pillars);
  assert.ok(Math.hypot(clampedOuter.x, clampedOuter.z) <= ARENA_RADIUS - 0.64);
});
