/**
 * ECLIPSE OF IRON — Core Game Loop, 45ms Hit-Stop Freeze-Frame Manager,
 * Sector/Arc Melee & Projectile Collision Resolution, State Machine, and HUD Controller.
 */

import { i18n } from './i18n.js';
import { AudioEngine } from './audio.js';
import { GameScene } from './scene.js';
import { Player } from './player.js';
import { WeaponSystem } from './weapons.js';
import { EnemyDirector } from './enemies.js';
import { InputManager } from './controls.js';
import {
  isTargetInSwordArc,
  pickUpgradeChoices,
  shouldOfferUpgradeAfterWave,
} from './combatRules.js';

const BEST_SCORE_KEY = 'eclipse_of_iron_best_souls_v1';

class BerserkGame {
  constructor() {
    this.mountEl = document.getElementById('canvas-mount');
    this.audio = new AudioEngine();
    this.gameScene = new GameScene(this.mountEl);
    this.player = new Player(this.gameScene, this.audio);
    this.weapons = new WeaponSystem(this.gameScene, this.audio);
    this.enemies = new EnemyDirector(this.gameScene, this.audio);

    this.state = 'title'; // title | playing | upgrade | paused | gameover
    this.score = 0;
    this.bestScore = this._loadBestScore();
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboDecayTimer = 0;
    this.wave = 1;
    this.waveClearDelay = 0;
    this.waitingForNextWave = false;

    // 45ms Hit-Stop freeze-frame timer (camera shake & visual flashes continue in real dt)
    this.hitStopTimer = 0;
    this.hitFlashTimer = 0;
    this.parryFlashTimer = 0;
    this.bannerTimer = 0;
    this.defeatDelayTimer = 0;

    // Trailing delayed ghost bars
    this.hpGhostRatio = 1;
    this.bossGhostRatio = 1;
    this.hudAccumulator = 0;
    this.activeUpgradeChoices = [];

    this.isMobileViewport = false;
    this.frameId = 0;
    this.lastTimestamp = performance.now();
    this.elapsed = 0;

    this._cacheDOM();

    this.input = new InputManager(this.gameScene.renderer.domElement, {
      onCameraDelta: (dx, dy) => this.gameScene.rotateCamera(dx, dy),
      onPauseToggle: () => this._handlePauseKey(),
      onMuteToggle: () => this._toggleMute(),
      onUnlockAudio: () => this.audio.unlock(),
    });

    this._bindUIEvents();
    this._handleResize();
    window.addEventListener('resize', () => this._handleResize());

    // Initial i18n render
    i18n.setLanguage('en');

    // Expose deterministic test/inspection hook without cluttering visible UI
    window.__ECLIPSE_GAME__ = this;

    // Support ?autostart=1 for fast verification & direct play
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startNewRun();
    } else {
      this._setState('title');
    }

    // Render Frame 0 immediately so the first paint always shows the live 3D cathedral courtyard
    this._tick(performance.now());
  }

  _cacheDOM() {
    this.dom = {
      overlayTitle: document.getElementById('overlay-title'),
      overlayPause: document.getElementById('overlay-pause'),
      overlayUpgrade: document.getElementById('overlay-upgrade'),
      overlayGameOver: document.getElementById('overlay-gameover'),
      upgradeChoices: document.getElementById('upgrade-choices'),
      hpFill: document.getElementById('hp-fill'),
      hpGhost: document.getElementById('hp-ghost'),
      hpValue: document.getElementById('hp-value'),
      rageBar: document.getElementById('rage-bar'),
      rageFill: document.getElementById('rage-fill'),
      rageStatus: document.getElementById('rage-status'),
      waveValue: document.getElementById('wave-value'),
      scoreValue: document.getElementById('score-value'),
      comboPanel: document.getElementById('combo-panel'),
      comboCount: document.getElementById('combo-count'),
      bossHud: document.getElementById('boss-hud'),
      bossHpFill: document.getElementById('boss-hp-fill'),
      bossHpGhost: document.getElementById('boss-hp-ghost'),
      bossStunLabel: document.getElementById('boss-stun-label'),
      finisherPrompt: document.getElementById('finisher-prompt'),
      finisherPromptText: document.getElementById('finisher-prompt-text'),
      bannerToast: document.getElementById('banner-toast'),
      hitFlash: document.getElementById('hit-flash'),
      parryFlash: document.getElementById('parry-flash'),
      iconSoundOn: document.getElementById('icon-sound-on'),
      iconSoundOff: document.getElementById('icon-sound-off'),
      titleControlsHint: document.getElementById('title-controls-hint'),
      cdCannon: document.getElementById('cd-cannon'),
      cdCannonTxt: document.getElementById('cd-cannon-txt'),
      slotCannon: document.getElementById('slot-cannon'),
      cdCrossbow: document.getElementById('cd-crossbow'),
      cdCrossbowTxt: document.getElementById('cd-crossbow-txt'),
      slotCrossbow: document.getElementById('slot-crossbow'),
      cdKnives: document.getElementById('cd-knives'),
      cdKnivesTxt: document.getElementById('cd-knives-txt'),
      slotKnives: document.getElementById('slot-knives'),
      btnTouchBerserk: document.getElementById('btn-touch-berserk'),
      btnTouchExecute: document.getElementById('btn-touch-execute'),
      statWave: document.getElementById('stat-wave'),
      statKills: document.getElementById('stat-kills'),
      statCombo: document.getElementById('stat-combo'),
      statScore: document.getElementById('stat-score'),
      statBest: document.getElementById('stat-best'),
    };
  }

  _bindUIEvents() {
    const startBtn = document.getElementById('btn-start');
    startBtn?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.audio.unlock();
      this.startNewRun();
    });

    // Enter / Space on title starts game immediately
    window.addEventListener('keydown', (e) => {
      if (this.state === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        this.audio.unlock();
        this.startNewRun();
      }
    });

    // Bilingual RU | EN toggles
    document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        i18n.toggleLanguage();
        this._refreshDynamicTexts();
      });
    });

    // Utility Mute & Pause buttons
    document.getElementById('btn-hud-mute')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.audio.unlock();
      this._toggleMute();
    });

    document.getElementById('btn-hud-pause')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      if (this.state === 'playing') this._setState('paused');
      else if (this.state === 'paused') this._setState('playing');
    });

    // Pause modal actions
    document.getElementById('btn-resume')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this._setState('playing');
    });
    document.getElementById('btn-pause-restart')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.startNewRun();
    });
    document.getElementById('btn-pause-title')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this._returnToTitle();
    });

    // Game Over modal actions
    document.getElementById('btn-retry')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.startNewRun();
    });
    document.getElementById('btn-gameover-title')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this._returnToTitle();
    });

    // Desktop clickable weapon rack buttons
    this.dom.slotCannon?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      if (this.state === 'playing') this.weapons.fireCannon(this.player, this.enemies.enemies);
    });
    this.dom.slotCrossbow?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      if (this.state === 'playing') this.weapons.fireCrossbow(this.player, this.enemies.enemies);
    });
    this.dom.slotKnives?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      if (this.state === 'playing') this.weapons.fireKnives(this.player, this.enemies.enemies);
    });
  }

  _loadBestScore() {
    try {
      return Number(localStorage.getItem(BEST_SCORE_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  }

  _saveBestScore(val) {
    this.bestScore = Math.max(this.bestScore, val);
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
    } catch {
      // Ignore private browsing storage error
    }
  }

  _handleResize() {
    const profile = this.gameScene.resize();
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.isMobileViewport = profile.mode !== 'desktop-landscape' || (isTouch && window.innerWidth <= 1024);
    document.body.classList.toggle('mobile-mode', this.isMobileViewport);
    this._refreshDynamicTexts();
    this.gameScene.updateCamera(
      0.016,
      this.player.getPosition(),
      this.state === 'title' ? 'title' : 'playing',
      this.player.isBerserk
    );
    this.gameScene.render();
  }

  _refreshDynamicTexts() {
    if (this.dom.titleControlsHint) {
      this.dom.titleControlsHint.textContent = i18n.t(
        this.isMobileViewport ? 'controlsHintMobile' : 'controlsHint'
      );
    }
    if (this.dom.finisherPromptText) {
      this.dom.finisherPromptText.textContent = i18n.t(
        this.isMobileViewport ? 'finisherPromptMobile' : 'finisherPrompt'
      );
    }
    if (this.state === 'upgrade' && this.activeUpgradeChoices.length > 0) {
      this._renderUpgradeModal();
    }
  }

  _toggleMute() {
    const muted = this.audio.toggleMute();
    this.dom.iconSoundOn?.classList.toggle('hidden', muted);
    this.dom.iconSoundOff?.classList.toggle('hidden', !muted);
  }

  _handlePauseKey() {
    if (this.state === 'playing') {
      this._setState('paused');
      return true;
    }
    if (this.state === 'paused') {
      this._setState('playing');
      return true;
    }
    return false;
  }

  _setState(nextState) {
    this.state = nextState;
    document.body.dataset.state = nextState;

    this.dom.overlayTitle?.classList.toggle('hidden', nextState !== 'title');
    this.dom.overlayPause?.classList.toggle('hidden', nextState !== 'paused');
    this.dom.overlayUpgrade?.classList.toggle('hidden', nextState !== 'upgrade');
    this.dom.overlayGameOver?.classList.toggle('hidden', nextState !== 'gameover');

    const playing = nextState === 'playing';
    this.input.setGameplayEnabled(playing);
    this.audio.setPaused(!playing);

    if (playing) {
      document.activeElement?.blur?.();
    }
  }

  _returnToTitle() {
    this.enemies.reset();
    this.weapons.reset();
    this.player.reset();
    document.body.classList.remove('berserk-active');
    this._setState('title');
  }

  startNewRun() {
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboDecayTimer = 0;
    this.wave = 1;
    this.waitingForNextWave = false;
    this.waveClearDelay = 0;
    this.hitStopTimer = 0;
    this.defeatDelayTimer = 0;
    this.hpGhostRatio = 1;
    this.bossGhostRatio = 1;

    this.player.reset();
    this.weapons.reset();
    this.enemies.reset();
    this.gameScene.cameraYaw = 0;
    this.gameScene.cameraPitch = 0.34;
    document.body.classList.remove('berserk-active');

    this._setState('playing');
    this._beginWave(1);
    this._syncHUD(true);
  }

  _beginWave(waveNum) {
    this.wave = waveNum;
    const plan = this.enemies.startWave(waveNum);
    this.bossGhostRatio = 1;
    this._showBanner(
      i18n.t(plan.isBossWave ? 'bossWaveAnnounce' : 'waveAnnounce', { n: waveNum }),
      plan.isBossWave ? 2.8 : 2.0
    );
  }

  _showBanner(text, duration = 1.6) {
    if (!this.dom.bannerToast) return;
    this.dom.bannerToast.textContent = text;
    this.dom.bannerToast.classList.remove('hidden');
    this.bannerTimer = duration;
  }

  _openUpgradeModal() {
    this.activeUpgradeChoices = pickUpgradeChoices();
    this._renderUpgradeModal();
    this._setState('upgrade');
  }

  _renderUpgradeModal() {
    const container = this.dom.upgradeChoices;
    if (!container) return;
    container.innerHTML = '';

    for (const card of this.activeUpgradeChoices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-choice-btn';
      btn.innerHTML = `
        <span class="upgrade-stat-kicker">${card.statBadge}</span>
        <span class="upgrade-name">${i18n.t(card.nameKey)}</span>
        <span class="upgrade-desc">${i18n.t(card.descKey)}</span>
      `;
      btn.addEventListener('click', () => {
        card.apply(this.player.stats);
        if (this.player.stats.healAmount) {
          this.player.heal(this.player.stats.healAmount);
          this.player.stats.healAmount = 0;
        }
        this.audio.playPickup(false);
        this._setState('playing');
        this._beginWave(this.wave + 1);
      });
      container.appendChild(btn);
    }
  }

  _triggerGameOver() {
    this._saveBestScore(this.score);
    if (this.dom.statWave) this.dom.statWave.textContent = String(this.wave);
    if (this.dom.statKills) this.dom.statKills.textContent = String(this.kills);
    if (this.dom.statCombo) this.dom.statCombo.textContent = String(this.maxCombo);
    if (this.dom.statScore) this.dom.statScore.textContent = String(Math.round(this.score));
    if (this.dom.statBest) this.dom.statBest.textContent = String(Math.round(this.bestScore));
    document.body.classList.remove('berserk-active');
    this._setState('gameover');
  }

  _registerComboHit(amount = 1) {
    this.combo += amount;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboDecayTimer = 3.8;
  }

  _handleEnemyHit(enemy, hitOpts) {
    const res = this.enemies.applyDamage(enemy, hitOpts);
    if (!res) return;

    this._registerComboHit(1);
    this.player.addRage(res.blocked ? 3 : hitOpts.isBerserk ? 0 : 7.5);
    this.audio.playClangHit(!!hitOpts.breaksGuard || !!hitOpts.isBerserk, res.blocked);

    if (res.guardBroken) {
      this._showBanner(i18n.t('guardBreakCallout'), 1.1);
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.055);
    } else if (!res.blocked) {
      // 45ms tactile Hit-Stop on weighty Dragonslayer & Cannon impacts!
      this.hitStopTimer = Math.max(this.hitStopTimer, hitOpts.hitstop || 0.045);
    }

    const pPos = this.player.getPosition();
    const dx = enemy.x - pPos.x;
    const dz = enemy.z - pPos.z;
    this.gameScene.addTrauma(hitOpts.breaksGuard || res.killed ? 0.42 : 0.22, dx, 0.35, dz);

    if (res.killed) {
      this.kills++;
      const comboBonus = Math.round(res.scoreValue * (1 + Math.min(2.0, this.combo * 0.05)));
      this.score += comboBonus;
      this.player.addRage(11);
    }
  }

  _tick(now) {
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    // Clamped dt so tab switches never tunnel actors
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    // Screen-space flash & banner timers tick in real dt
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      if (this.hitFlashTimer <= 0) this.dom.hitFlash?.classList.remove('active');
    }
    if (this.parryFlashTimer > 0) {
      this.parryFlashTimer = Math.max(0, this.parryFlashTimer - dt);
      if (this.parryFlashTimer <= 0) this.dom.parryFlash?.classList.remove('active');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.dom.bannerToast?.classList.add('hidden');
    }

    if (this.state === 'title') {
      this.player.update(dt, null, this.gameScene.cameraYaw, this.gameScene.pillars, null, true);
      this.gameScene.updateAtmosphere(dt, this.elapsed, false);
      this.gameScene.updateCamera(dt, this.player.getPosition(), 'title', false);
    } else if (this.state === 'playing') {
      // Hit-Stop freeze-frame: simulation freezes for 45ms while camera shake & atmosphere stay alive
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
        this.gameScene.updateCamera(dt, this.player.getPosition(), 'playing', this.player.isBerserk);
      } else {
        this._stepSimulation(dt);
      }
      this.gameScene.updateAtmosphere(dt, this.elapsed, this.player.isBerserk);
      this.gameScene.updateCamera(dt, this.player.getPosition(), 'playing', this.player.isBerserk);
      this._syncHUD(false, dt);
    } else {
      // Paused / Upgrade / GameOver keep atmosphere subtly rendered without advancing combat
      this.gameScene.updateCamera(dt, this.player.getPosition(), 'playing', this.player.isBerserk);
    }

    this.gameScene.render();
    this._scheduleNextFrame();
  }

  _stepSimulation(dt) {
    const input = this.input.poll();
    const pPos = this.player.getPosition();

    // Handle defeat beat before showing Game Over screen
    if (this.player.state === 'dead') {
      this.player.update(dt, input, this.gameScene.cameraYaw, this.gameScene.pillars, null, false);
      this.defeatDelayTimer += dt;
      if (this.defeatDelayTimer >= 0.65) {
        this._triggerGameOver();
      }
      return;
    }

    // Combo decay timer
    if (this.combo > 0) {
      this.comboDecayTimer -= dt;
      if (this.comboDecayTimer <= 0) this.combo = 0;
    }

    // Activate Berserker Armor Mode (R)
    if (input.berserkPressed && this.player.tryActivateBerserk()) {
      this._showBanner(i18n.t('berserkCallout'), 1.8);
    }

    // Contextual Boss Finisher Execution (V)
    const stunnedBoss = this.enemies.getStunnedBossInRange(pPos.x, pPos.z, 6.2);
    if (input.executePressed && stunnedBoss) {
      this.player.triggerExecutionPose(stunnedBoss.x, stunnedBoss.z);
      const execRes = this.enemies.executeBoss(stunnedBoss);
      if (execRes) {
        this.kills++;
        this.score += execRes.scoreValue;
        this._registerComboHit(5);
        this.hitStopTimer = 0.085;
        this._showBanner(i18n.t('executionCallout'), 2.2);
      }
    }

    // Prosthetic Sub-Weapons (1/E Cannon, 2/Q Crossbow, 3/F Knives)
    if (input.cannonPressed) {
      this.weapons.fireCannon(this.player, this.enemies.enemies);
    }
    if (input.crossbowPressed) {
      this.weapons.fireCrossbow(this.player, this.enemies.enemies);
    }
    if (input.knivesPressed) {
      this.weapons.fireKnives(this.player, this.enemies.enemies);
    }

    // Update Hero & get active Greatsword swing arc hitbox
    const nearest = this.enemies.getNearestEnemyPos(pPos.x, pPos.z);
    const activeStrike = this.player.update(
      dt,
      input,
      this.gameScene.cameraYaw,
      this.gameScene.pillars,
      nearest,
      false
    );

    document.body.classList.toggle('berserk-active', this.player.isBerserk);

    // Sector / Arc Sword Collision Checks
    if (activeStrike) {
      for (const e of this.enemies.enemies) {
        if (!e.alive || activeStrike.hitTargets.has(e.id)) continue;
        const hit = isTargetInSwordArc(
          activeStrike.originX,
          activeStrike.originZ,
          activeStrike.facingYaw,
          e.x,
          e.z,
          e.radius,
          activeStrike.range,
          activeStrike.arcRad
        );
        if (hit) {
          activeStrike.hitTargets.add(e.id);
          this._handleEnemyHit(e, {
            damage: activeStrike.baseDamage * activeStrike.damageMult,
            knockback: activeStrike.knockback,
            breaksGuard: activeStrike.breaksGuard,
            isBerserk: activeStrike.isBerserk,
            hitstop: activeStrike.hitstop,
            fromX: activeStrike.originX,
            fromZ: activeStrike.originZ,
            source: 'sword',
          });
        }
      }
    }

    // Update Sub-Weapon Projectiles
    this.weapons.update(dt, this.enemies.enemies, (enemy, projHit) => {
      this._handleEnemyHit(enemy, {
        ...projHit,
        isBerserk: this.player.isBerserk,
        hitstop: projHit.source === 'cannon' ? 0.055 : 0.02,
      });
    });

    // Update Enemies, Boss AI, Debris, and Drops
    this.enemies.update(
      dt,
      this.player,
      this.gameScene.pillars,
      (rawDmg, attackerX, attackerZ, attacker) => {
        const res = this.player.receiveAttack(rawDmg, attackerX, attackerZ);
        if (res.outcome === 'parried') {
          this.parryFlashTimer = 0.22;
          this.dom.parryFlash?.classList.add('active');
          this.hitStopTimer = 0.06;
          this._showBanner(i18n.t('parryCallout'), 1.2);
          if (attacker && attacker.alive && attacker.type !== 'apostle') {
            attacker.aiState = 'stagger';
            attacker.aiTimer = 0.85;
          }
        } else if (res.outcome === 'hit') {
          this.hitFlashTimer = 0.18;
          this.dom.hitFlash?.classList.add('active');
          this.combo = 0;
        }
      },
      (dropKind) => {
        if (dropKind === 'soul') {
          this.player.heal(18);
          this.audio.playPickup(false);
        } else {
          this.player.addRage(20);
          this.audio.playPickup(true);
        }
      }
    );

    // Check Wave Completion & Roguelite Upgrade Choice every 2 waves
    if (this.enemies.isWaveCleared()) {
      if (!this.waitingForNextWave) {
        this.waitingForNextWave = true;
        this.waveClearDelay = 1.45;
      } else {
        this.waveClearDelay -= dt;
        if (this.waveClearDelay <= 0) {
          this.waitingForNextWave = false;
          if (shouldOfferUpgradeAfterWave(this.wave)) {
            this._openUpgradeModal();
          } else {
            this._beginWave(this.wave + 1);
          }
        }
      }
    }
  }

  _syncHUD(force = false, dt = 0.016) {
    this.hudAccumulator += dt;
    if (!force && this.hudAccumulator < 0.04) return;
    this.hudAccumulator = 0;

    // Vitality bar + delayed trailing ghost bar
    const hpRatio = Math.max(0, Math.min(1, this.player.hp / Math.max(1, this.player.stats.maxHp)));
    this.hpGhostRatio += (hpRatio - this.hpGhostRatio) * Math.min(1, dt * 6);
    if (this.hpGhostRatio < hpRatio) this.hpGhostRatio = hpRatio;

    if (this.dom.hpFill) this.dom.hpFill.style.transform = `scaleX(${hpRatio.toFixed(4)})`;
    if (this.dom.hpGhost) this.dom.hpGhost.style.transform = `scaleX(${this.hpGhostRatio.toFixed(4)})`;
    if (this.dom.hpValue) {
      this.dom.hpValue.textContent = `${Math.round(this.player.hp)} / ${Math.round(this.player.stats.maxHp)}`;
    }

    // Segmented Crimson Berserk Rage gauge
    const rageRatio = Math.max(0, Math.min(1, this.player.rage / this.player.maxRage));
    const rageReady = !this.player.isBerserk && this.player.rage >= this.player.maxRage;
    if (this.dom.rageFill) this.dom.rageFill.style.transform = `scaleX(${rageRatio.toFixed(4)})`;
    this.dom.rageBar?.classList.toggle('ready', rageReady || this.player.isBerserk);
    this.dom.btnTouchBerserk?.classList.toggle('ready', rageReady || this.player.isBerserk);

    if (this.dom.rageStatus) {
      if (this.player.isBerserk) {
        this.dom.rageStatus.textContent = i18n.t('rageActive');
      } else if (rageReady) {
        this.dom.rageStatus.textContent = i18n.t('rageReady');
      } else {
        this.dom.rageStatus.textContent = `${Math.round(rageRatio * 100)}%`;
      }
    }

    // Wave & Souls
    if (this.dom.waveValue) this.dom.waveValue.textContent = String(this.wave);
    if (this.dom.scoreValue) this.dom.scoreValue.textContent = String(Math.round(this.score));

    // Combo Counter
    if (this.combo >= 2) {
      this.dom.comboPanel?.classList.remove('hidden');
      if (this.dom.comboCount) this.dom.comboCount.textContent = String(this.combo);
    } else {
      this.dom.comboPanel?.classList.add('hidden');
    }

    // Boss HP Bar & Contextual Finisher Prompt
    const boss = this.enemies.getActiveBoss();
    if (boss) {
      this.dom.bossHud?.classList.remove('hidden');
      const bRatio = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
      this.bossGhostRatio += (bRatio - this.bossGhostRatio) * Math.min(1, dt * 5);
      if (this.bossGhostRatio < bRatio) this.bossGhostRatio = bRatio;
      if (this.dom.bossHpFill) this.dom.bossHpFill.style.transform = `scaleX(${bRatio.toFixed(4)})`;
      if (this.dom.bossHpGhost) this.dom.bossHpGhost.style.transform = `scaleX(${this.bossGhostRatio.toFixed(4)})`;
      this.dom.bossStunLabel?.classList.toggle('hidden', !boss.stunned);
    } else {
      this.dom.bossHud?.classList.add('hidden');
    }

    const pPos = this.player.getPosition();
    const canExecute = !!this.enemies.getStunnedBossInRange(pPos.x, pPos.z, 6.2);
    this.dom.finisherPrompt?.classList.toggle('hidden', !canExecute);
    this.dom.btnTouchExecute?.classList.toggle('hidden', !canExecute);

    // Sub-Weapon Cooldown Overlays
    const cds = this.weapons.getCooldownInfo(this.player.stats.cooldownMult);
    this._updateCooldownSlot(this.dom.slotCannon, this.dom.cdCannon, this.dom.cdCannonTxt, cds.cannon);
    this._updateCooldownSlot(this.dom.slotCrossbow, this.dom.cdCrossbow, this.dom.cdCrossbowTxt, cds.crossbow);
    this._updateCooldownSlot(this.dom.slotKnives, this.dom.cdKnives, this.dom.cdKnivesTxt, cds.knives);
  }

  _updateCooldownSlot(slotEl, veilEl, textEl, info) {
    const ratio = info.max > 0 ? Math.max(0, Math.min(1, info.remaining / info.max)) : 0;
    const active = info.remaining > 0.05;
    slotEl?.classList.toggle('on-cd', active);
    if (veilEl) veilEl.style.transform = `scaleY(${ratio.toFixed(3)})`;
    if (textEl) textEl.textContent = active ? info.remaining.toFixed(1) : '';
  }

  _scheduleNextFrame() {
    if (this.gameScene.isSoftwareGl) {
      this.gameScene.afterDraw(() => this._tick(performance.now()));
    } else {
      this.frameId = requestAnimationFrame((t) => this._tick(t));
    }
  }
}

// Boot immediately when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new BerserkGame());
} else {
  new BerserkGame();
}
