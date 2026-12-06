/**
 * Bilingual localization engine (EN / RU) with reactive DOM updates.
 */

export const DICTIONARY = {
  en: {
    gameTitle: 'ECLIPSE OF IRON',
    gameSubtitle: 'Millennium Cathedral Siege',
    startGame: 'Enter the Abyss',
    resumeGame: 'Resume Battle',
    restartGame: 'Fight Again',
    returnTitle: 'Title Screen',
    pauseTitle: 'PAUSED',
    gameOverTitle: 'CLAIMED BY THE ECLIPSE',
    upgradeTitle: 'BLOOD OFFERING',
    upgradeSubtitle: 'Choose a blessing before the next wave descends',
    controlsHint:
      'WASD Move · Mouse Orbit · LMB Combo · RMB Parry · Space Dash · 1/2/3 Weapons · R Berserk · V Execute · P Pause',
    controlsHintMobile:
      'Left Stick Move · Drag Upper Screen Camera · Right Buttons Attack / Parry / Dash / Weapons',
    hpLabel: 'VITALITY',
    rageLabel: 'BERSERK RAGE',
    rageReady: 'READY [R]',
    rageActive: 'BERSERKER ARMOR',
    waveLabel: 'WAVE',
    scoreLabel: 'SOULS',
    comboHits: 'HITS',
    killsLabel: 'SLAIN',
    maxComboLabel: 'MAX COMBO',
    waveReachedLabel: 'WAVE REACHED',
    bestScoreLabel: 'BEST SOULS',
    weaponCannon: 'Hand Cannon',
    weaponCannonRole: 'Guard Break · Blast',
    weaponCrossbow: 'Crossbow',
    weaponCrossbowRole: '5-Bolt Stagger',
    weaponKnives: 'Knives',
    weaponKnivesRole: 'Homing · Combo',
    bossTitle: 'APOSTLE OF THE ASHEN SPIRE',
    bossStunned: 'STAGGERED — STRIKE NOW',
    finisherPrompt: 'PRESS [V] — EXECUTE FINISHER',
    finisherPromptMobile: 'TAP EXECUTE — FINISHER',
    parryCallout: 'PERFECT PARRY!',
    guardBreakCallout: 'GUARD BROKEN!',
    berserkCallout: 'BERSERKER ARMOR UNLEASHED!',
    executionCallout: 'APOSTLE EXECUTED!',
    waveAnnounce: 'WAVE {n}',
    bossWaveAnnounce: 'WAVE {n} — APOSTLE DESCENDS',
    enemySwordsman: 'Possessed Swordsman',
    enemyKnight: 'Armored Knight',
    enemyGhoul: 'Demonic Ghoul',
    btnAttack: 'ATK',
    btnDash: 'DASH',
    btnParry: 'PARRY',
    btnCannon: 'CANNON',
    btnCrossbow: 'BOW',
    btnKnives: 'KNIFE',
    btnBerserk: 'BERSERK',
    btnExecute: 'EXECUTE',
    ariaPause: 'Pause game',
    ariaMute: 'Toggle sound',
    ariaLang: 'Switch language',
    langToggleLabel: 'RU',
    upgSwordName: 'Honed Dragonslayer',
    upgSwordDesc: '+25% Greatsword cleave damage and wider impact force.',
    upgCannonName: 'Alchemical Powder',
    upgCannonDesc: '-28% Hand Cannon & sub-weapon cooldown, +20% blast radius.',
    upgBerserkName: 'Beast of Darkness',
    upgBerserkDesc: '+3.5s Berserker Armor duration and +25% faster rage gain.',
    upgVitalityName: 'Iron Resolve',
    upgVitalityDesc: '+35 Max Vitality and immediately restores 55 Vitality.',
  },
  ru: {
    gameTitle: 'ЗАТМЕНИЕ ЖЕЛЕЗА',
    gameSubtitle: 'Осада Собора Тысячелетия',
    startGame: 'Войти в Бездну',
    resumeGame: 'Продолжить бой',
    restartGame: 'Сразиться вновь',
    returnTitle: 'Главный экран',
    pauseTitle: 'ПАУЗА',
    gameOverTitle: 'ПОГЛОЩЁН ЗАТМЕНИЕМ',
    upgradeTitle: 'КРОВАВЫЙ ДАР',
    upgradeSubtitle: 'Выберите усиление перед следующей волной',
    controlsHint:
      'WASD Движение · Мышь Камера · ЛКМ Комбо · ПКМ Парирование · Пробел Рывок · 1/2/3 Оружие · R Берсерк · V Казнь · P Пауза',
    controlsHintMobile:
      'Стик слева Движение · Свайп сверху Камера · Кнопки справа Атака / Парирование / Рывок / Оружие',
    hpLabel: 'ЖИВУЧЕСТЬ',
    rageLabel: 'ЯРОСТЬ БЕРСЕРКА',
    rageReady: 'ГОТОВО [R]',
    rageActive: 'ДОСПЕХ БЕРСЕРКА',
    waveLabel: 'ВОЛНА',
    scoreLabel: 'ДУШИ',
    comboHits: 'УДАРОВ',
    killsLabel: 'ПОВЕРЖЕНО',
    maxComboLabel: 'МАКС. КОМБО',
    waveReachedLabel: 'ВОЛНА',
    bestScoreLabel: 'РЕКОРД ДУШ',
    weaponCannon: 'Ручная пушка',
    weaponCannonRole: 'Пробой щита · Взрыв',
    weaponCrossbow: 'Арбалет',
    weaponCrossbowRole: 'Залп из 5 болтов',
    weaponKnives: 'Ножи',
    weaponKnivesRole: 'Наведение · Комбо',
    bossTitle: 'АПОСТОЛ ПЕПЕЛЬНОГО ШПИЛЯ',
    bossStunned: 'ОГЛУШЁН — ДОБЕЙТЕ ЕГО',
    finisherPrompt: 'НАЖМИТЕ [V] — КАЗНИТЬ АПОСТОЛА',
    finisherPromptMobile: 'НАЖМИТЕ КАЗНЬ — ДОБИВАНИЕ',
    parryCallout: 'ИДЕАЛЬНОЕ ПАРИРОВАНИЕ!',
    guardBreakCallout: 'ЩИТ ПРОБИТ!',
    berserkCallout: 'ДОСПЕХ БЕРСЕРКА ПРОБУЖДЁН!',
    executionCallout: 'АПОСТОЛ КАЗНЁН!',
    waveAnnounce: 'ВОЛНА {n}',
    bossWaveAnnounce: 'ВОЛНА {n} — ЯВЛЕНИЕ АПОСТОЛА',
    enemySwordsman: 'Одержимый мечник',
    enemyKnight: 'Латный рыцарь',
    enemyGhoul: 'Демонический упырь',
    btnAttack: 'УДАР',
    btnDash: 'РЫВОК',
    btnParry: 'ПАРИР.',
    btnCannon: 'ПУШКА',
    btnCrossbow: 'АРБАЛ.',
    btnKnives: 'НОЖИ',
    btnBerserk: 'БЕРСЕРК',
    btnExecute: 'КАЗНЬ',
    ariaPause: 'Пауза',
    ariaMute: 'Включить или выключить звук',
    ariaLang: 'Переключить язык',
    langToggleLabel: 'EN',
    upgSwordName: 'Заточка Убийцы Драконов',
    upgSwordDesc: '+25% к урону двуручного меча и силе отбрасывания.',
    upgCannonName: 'Алхимический порох',
    upgCannonDesc: '-28% перезарядки пушки и арбалета, +20% радиуса взрыва.',
    upgBerserkName: 'Зверь Тьмы',
    upgBerserkDesc: '+3.5с к длительности Доспеха Берсерка и +25% к набору ярости.',
    upgVitalityName: 'Железная воля',
    upgVitalityDesc: '+35 к макс. живучести и мгновенно восполняет 55 здоровья.',
  },
};

class I18nManager {
  constructor() {
    this.lang = 'en';
    this.listeners = new Set();
  }

  setLanguage(lang) {
    if (lang !== 'en' && lang !== 'ru') return;
    this.lang = lang;
    document.documentElement.lang = lang;
    this.applyToDOM();
    for (const cb of this.listeners) cb(lang);
  }

  toggleLanguage() {
    this.setLanguage(this.lang === 'en' ? 'ru' : 'en');
    return this.lang;
  }

  t(key, vars = null) {
    const table = DICTIONARY[this.lang] || DICTIONARY.en;
    let str = table[key] ?? DICTIONARY.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replace(`{${k}}`, String(v));
      }
    }
    return str;
  }

  onChange(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  applyToDOM() {
    const elements = document.querySelectorAll('[data-i18n]');
    for (const el of elements) {
      const key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = this.t(key);
      }
    }
    const ariaEls = document.querySelectorAll('[data-i18n-aria]');
    for (const el of ariaEls) {
      const key = el.getAttribute('data-i18n-aria');
      if (key) {
        el.setAttribute('aria-label', this.t(key));
      }
    }
    const toggleButtons = document.querySelectorAll('[data-lang-toggle]');
    for (const btn of toggleButtons) {
      btn.setAttribute('aria-pressed', this.lang === 'ru' ? 'true' : 'false');
    }
  }
}

export const i18n = new I18nManager();
