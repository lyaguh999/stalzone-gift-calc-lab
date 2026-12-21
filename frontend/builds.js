(() => {
  'use strict';

  const DB_BASE = 'https://lunar-zone.ru/database/STALCRAFT/ru';
  const CATALOG_URL = 'data/builds-catalog.json';
  const ARTIFACT_STATS_URL = 'data/artifacts-stats.json';

  const RANK_LABELS = {
    DEFAULT: 'Без ранга',
    RANK_NEWBIE: 'Новичок',
    RANK_STALKER: 'Сталкер',
    RANK_VETERAN: 'Ветеран',
    RANK_MASTER: 'Мастер',
    RANK_LEGEND: 'Легенда',
  };

  const RANK_COLORS = {
    DEFAULT: '#9CA3AF',
    RANK_NEWBIE: '#009966',
    RANK_STALKER: '#0357b7',
    RANK_VETERAN: '#9933cc',
    RANK_MASTER: '#993333',
    RANK_LEGEND: '#cc9933',
  };

  const ART_CATEGORY_LABELS = {
    electrophysical: 'Электро',
    thermal: 'Термо',
    gravity: 'Грави',
    biochemical: 'Био',
    other_arts: 'Прочие',
  };

  const ART_RARITIES = [
    { key: 'common',      label: 'Обычный',       quality: 100, color: '#c1c1c1' },
    { key: 'uncommon',    label: 'Необычный',     quality: 115, color: '#44c143' },
    { key: 'special',     label: 'Особый',        quality: 130, color: '#4a90e2' },
    { key: 'rare',        label: 'Редкий',        quality: 145, color: '#aa00aa' },
    { key: 'exceptional', label: 'Исключительный', quality: 160, color: '#ff5555' },
    { key: 'legendary',   label: 'Легендарный',   quality: 175, color: '#c5a114' },
    { key: 'unique',      label: 'Уникальный',    quality: 190, color: '#ff77ff' },
  ];

  function parseQualityInput(raw) {
    if (raw === null || raw === undefined) return NaN;
    const s = String(raw).trim().replace(',', '.');
    if (!/^\d*(?:\.\d{0,2})?$/.test(s) || s === '' || s === '.') return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }
  function normalizeQuality(value, fallback) {
    const n = typeof value === 'string' ? parseQualityInput(value) : Number(value);
    if (!Number.isFinite(n)) return fallback === undefined ? 100 : fallback;
    return Math.round(Math.max(0, Math.min(190, n)) * 100) / 100;
  }
  // Same boundaries as stalzone.wiki getArtefactRarity().
  function artifactRarityKeyByQuality(q) {
    const v = Number(q);
    if (!Number.isFinite(v) || v <= 100) return 'common';
    if (v <= 115) return 'uncommon';
    if (v <= 130) return 'special';
    if (v <= 145) return 'rare';
    if (v <= 160) return 'exceptional';
    if (v <= 175) return 'legendary';
    if (v <= 190) return 'unique';
    return 'common';
  }
  function rarityByQuality(q) {
    return rarityByKey(artifactRarityKeyByQuality(q));
  }
  function rarityByKey(key) {
    return ART_RARITIES.find(r => r.key === key) || ART_RARITIES[0];
  }
  function formatQualityValue(q) {
    return String(normalizeQuality(q, 100));
  }

  const BOOST_PURPOSE_SLOTS = [
    { key: 'long_time_medicine', icon: 'biceps', label: 'Усиление' },
    { key: 'short_time_medicine', icon: 'biceps-time', label: 'Кратковременное усиление' },
    { key: 'healing', icon: 'heal', label: 'Лечение' },
    { key: 'mobility', icon: 'sprint', label: 'Подвижность' },
    { key: 'protection', icon: 'shield', label: 'Защита' },
    { key: 'temperature_protection', icon: 'shield-temperature', label: 'Защита от температуры' },
    { key: 'rad_protection', icon: 'shield-radiation', label: 'Защита от радиации' },
    { key: 'psi_protection', icon: 'shield-psy', label: 'Защита от пси-излучения' },
    { key: 'psi', icon: 'remove-psy', label: 'Вывод пси-излучения' },
    { key: 'accumulation', icon: 'remove-bio', label: 'Вывод' },
  ];
  const BOOST_PURPOSE_LABELS = {};
  BOOST_PURPOSE_SLOTS.forEach((s) => { BOOST_PURPOSE_LABELS[s.key] = s.label; });
  const BOOST_CATEGORY_LABELS = { food: 'Еда', drink: 'Напиток', medicine: 'Медицина' };
  const BOOST_FAVORITES_KEY = 'stalzone_buff_favorites_v1';
  const BOOST_PRESETS_KEY = 'stalzone_boost_presets_v1';

  const state = {
    catalog: { containers: [], armor: [], artifacts: [], boosts: [] },
    artifactStats: {},    // compact stat ranges keyed by artifact id (exbo_id)
    container: null,      // { item, detail }
    armor: null,          // { item, detail, level }
    artifacts: [],        // [{ item, detail, level, quality }]
    boosts: [],           // boost catalog items [{ id, name, icon, category, purposeKey, stats, ... }]
    boostsEnabled: true,
    buffFavorites: new Set(),
    boostPresets: [],
    picker: { kind: null, slotIndex: null, filter: 'all', selectedId: null, boostStat: '', boostPurpose: '', artifactPos: [], artifactNeg: [], openStatMenu: null },
    openExtras: {},
    _ready: false,
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    containerName: $('container-name'),
    containerIconWrap: $('container-icon-wrap'),
    containerRank: $('container-rank'),
    containerCapacity: $('container-capacity'),
    containerStats: $('container-stats'),
    containerSlotsBadge: $('container-slots-badge'),
    containerPickBtn: $('container-pick-btn'),
    containerClearBtn: $('container-clear-btn'),
    containerVisual: $('container-visual'),
    artifactSlots: $('artifact-slots'),
    artifactsCountBadge: $('artifacts-count-badge'),
    armorName: $('armor-name'),
    armorIconWrap: $('armor-icon-wrap'),
    armorRank: $('armor-rank'),
    armorClass: $('armor-class'),
    armorStats: $('armor-stats'),
    armorPickBtn: $('armor-pick-btn'),
    armorClearBtn: $('armor-clear-btn'),
    armorVisual: $('armor-visual'),
    armorLevelMinus: $('armor-level-minus'),
    armorLevelPlus: $('armor-level-plus'),
    armorLevelInput: $('armor-level-input'),
    armorLevelBadge: $('armor-level-badge'),
    armorQuickLevels: $('armor-quick-levels'),
    totalsArmor: $('totals-armor'),
    totalsContainer: $('totals-container'),
    totalsWarnings: $('totals-warnings'),
    totalsSummary: $('totals-summary'),
    totalsArtifacts: $('totals-artifacts'),
    summaryContainer: $('summary-container'),
    summaryArmor: $('summary-armor'),
    summaryArtifacts: $('summary-artifacts'),
    buildClearBtn: $('build-clear-btn'),
    boostsCountBadge: $('boosts-count-badge'),
    boostBlock: $('boost-block'),
    boostSlots: $('boost-slots'),
    boostHint: $('boost-hint'),
    boostAddBtn: $('boost-add-btn'),
    boostToggleBtn: $('boost-toggle-btn'),
    boostPresetsBtn: $('boost-presets-btn'),
    boostClearBtn: $('boost-clear-btn'),
    buffTip: $('buff-tip'),
    confirmModal: $('confirm-modal'),
    confirmTitle: $('confirm-title'),
    confirmBody: $('confirm-body'),
    confirmOk: $('confirm-ok'),
    confirmCancel: $('confirm-cancel'),
    confirmClose: $('confirm-close'),
    presetsModal: $('boost-presets-modal'),
    presetsClose: $('boost-presets-close'),
    presetsList: $('boost-presets-list'),
    presetsName: $('boost-preset-name'),
    presetsSave: $('boost-preset-save'),
    pickerModal: $('picker-modal'),
    pickerTitle: $('picker-title'),
    pickerEyebrow: $('picker-eyebrow'),
    pickerSearch: $('picker-search'),
    pickerBoostFilters: $('picker-boost-filters'),
    pickerBoostStat: $('picker-boost-stat'),
    pickerBoostPurpose: $('picker-boost-purpose'),
    pickerArtifactFilters: $('picker-artifact-filters'),
    pickerFilters: $('picker-filters'),
    pickerList: $('picker-list'),
    pickerClose: $('picker-close'),
    pickerSplit: $('picker-split'),
    pickerDetail: $('picker-detail'),
    pickerFooter: $('picker-footer'),
    pickerSelectBtn: $('picker-select-btn'),
  };

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function iconUrl(iconPath) {
    if (!iconPath) return '';
    if (/^https?:\/\//i.test(iconPath)) return iconPath;
    return DB_BASE + iconPath;
  }

  function dataUrl(dataPath) {
    if (!dataPath) return '';
    if (/^https?:\/\//i.test(dataPath)) return dataPath;
    return DB_BASE + dataPath;
  }

  function variantDataUrl(dataPath, level) {
    if (!dataPath || !level) return dataUrl(dataPath);
    // /items/armor/combat/xeon.json -> /items/armor/combat/_variants/xeon/15.json
    return dataUrl(dataPath).replace(/\/([^/]+)\.json$/, '/_variants/$1/' + level + '.json');
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
    return res.json();
  }

  function getRuName(itemOrDetail) {
    if (!itemOrDetail) return '';
    if (typeof itemOrDetail.name === 'string') return itemOrDetail.name;
    const lines = itemOrDetail.name && itemOrDetail.name.lines;
    return (lines && (lines.ru || lines.en)) || itemOrDetail.id || '';
  }

  function rankLabel(color) {
    return RANK_LABELS[color] || 'Без ранга';
  }

  function rankColor(color) {
    return RANK_COLORS[color] || RANK_COLORS.DEFAULT;
  }

  function formatNum(value, maxFrac) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
    const n = Number(value);
    const abs = Math.abs(n);
    const frac = typeof maxFrac === 'number' ? maxFrac : (abs >= 100 ? 1 : (abs >= 10 ? 2 : 2));
    return n.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: frac });
  }

  function formatSigned(value, isPercent) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
    const n = Number(value);
    const sign = n > 0 ? '+' : '';
    return sign + formatNum(n, Math.abs(n) < 10 ? 2 : 2) + (isPercent ? '%' : '');
  }

  function extractNumericStats(detail) {
    const out = [];
    const seen = new Set();
    const blocks = Array.isArray(detail && detail.infoBlocks) ? detail.infoBlocks : [];
    for (const block of blocks) {
      const title = block && block.title;
      const titleRu = (title && title.lines && title.lines.ru) || (title && title.text) || '';
      // Skip durability block noise? keep but it's fine
      const elements = Array.isArray(block && block.elements) ? block.elements : [];
      for (const el of elements) {
        if (!el || el.type !== 'numeric') continue;
        const name = (el.name && el.name.lines && el.name.lines.ru) || '';
        if (!name) continue;
        // avoid duplicates (armor variant has same name in base and "Характеристики модификации")
        const isMod = /модификац/i.test(titleRu);
        const key = name + '|' + (isMod ? 'mod' : 'base');
        if (seen.has(key)) continue;
        seen.add(key);
        const formatted = (el.formatted && el.formatted.value && (el.formatted.value.ru || el.formatted.value.en)) || null;
        out.push({
          name,
          value: typeof el.value === 'number' ? el.value : null,
          formatted,
          color: (el.formatted && el.formatted.valueColor) || null,
          isMod,
          title: titleRu,
        });
      }
    }
    return out;
  }

  function extractArmorDisplayStats(detail) {
    const stats = extractNumericStats(detail);
    // prefer non-mod duplicates: keep base; but if both exist keep both? for "Пулестойкость" variant shows base total in block 4 and mod delta in block 5.
    // For display we want the final/base-total numbers (block 4), not the "Характеристики модификации" delta.
    const filtered = stats.filter((s) => !s.isMod);
    // remove weight/durability from main stat list? keep weight, hide durability clutter
    const hide = new Set(['Прочность', 'Макс. прочность']);
    return filtered.filter((s) => !hide.has(s.name));
  }

  function extractContainerStats(detail) {
    const stats = extractNumericStats(detail);
    const map = {};
    for (const s of stats) map[s.name] = s;
    return {
      weight: map['Вес'] || null,
      protection: map['Внутренняя защита'] || null,
      efficiency: map['Эффективность'] || null,
      capacity: map['Вместимость'] || null,
      all: stats,
    };
  }

  function getContainerCapacity(detail) {
    const s = extractContainerStats(detail);
    if (s.capacity && typeof s.capacity.value === 'number') return Math.max(0, Math.round(s.capacity.value));
    return 0;
  }

  function extractArtifactPrimary(detail) {
    // range elements in infoBlocks (main properties)
    const out = [];
    const blocks = Array.isArray(detail && detail.infoBlocks) ? detail.infoBlocks : [];
    for (const block of blocks) {
      const elements = Array.isArray(block && block.elements) ? block.elements : [];
      for (const el of elements) {
        if (!el || el.type !== 'range') continue;
        const name = (el.name && el.name.lines && el.name.lines.ru) || '';
        if (!name) continue;
        const formatted = (el.formatted && el.formatted.value && (el.formatted.value.ru || el.formatted.value.en)) || null;
        const color = (el.formatted && el.formatted.valueColor) || null;
        const rawColor = String(color || '').toUpperCase().replace('#', '');
        const isPositive = rawColor ? rawColor !== 'C15252' : (Number(el.min) >= 0 && Number(el.max) >= 0);
        out.push({ name, min: el.min, max: el.max, formatted, color, isPositive, kind: 'range' });
      }
    }
    return out;
  }

  function extractArtifactSecondary(detail) {
    // additionalStats
    const out = [];
    const add = Array.isArray(detail && detail.additionalStats) ? detail.additionalStats : [];
    for (const s of add) {
      const name = (s.name && s.name.lines && (s.name.lines.ru || s.name.lines.en)) || '';
      if (!name) continue;
      out.push({
        name,
        min: s.value && typeof s.value.min === 'number' ? s.value.min : null,
        max: s.value && typeof s.value.max === 'number' ? s.value.max : null,
        isPercent: !!s.is_percentage,
        isPositive: !!s.is_positive,
        kind: 'secondary',
      });
    }
    return out;
  }

  // ---------- Calculation engine (stalzone.wiki / STALCRAFT rules) ----------
  const ART_STAT_PREFIX = 'stalker.artefact_properties.factor.';
  const ART_STAT_INFO = {
    health_bonus: { label: 'Живучесть', pct: true },
    speed_modifier: { label: 'Скорость передвижения', pct: true },
    sprint_speed_modifier: { label: 'Скорость бега', pct: true },
    thermal_accumulation: { label: 'Температура', pct: false },
    frost_accumulation: { label: 'Холод', pct: false },
    combustion_accumulation: { label: 'Горение', pct: false },
    explosion_dmg_factor: { label: 'Защита от взрыва', pct: false },
    stamina_bonus: { label: 'Выносливость', pct: true },
    max_weight_bonus: { label: 'Переносимый вес', pct: false },
    biological_accumulation: { label: 'Биологическое заражение', pct: false },
    psycho_accumulation: { label: 'Пси-излучение', pct: false },
    reaction_to_electroshock: { label: 'Реакция на электричество', pct: true },
    bullet_dmg_factor: { label: 'Пулестойкость', pct: false },
    tear_dmg_factor: { label: 'Защита от разрыва', pct: false },
    artefakt_heal: { label: 'Периодическое лечение', pct: true },
    radiation_accumulation: { label: 'Радиация', pct: false },
    recoil_bonus: { label: 'Отдача', pct: true },
    stamina_regeneration_bonus: { label: 'Восстановление выносливости', pct: true },
    burn_dmg_factor: { label: 'Защита от огня', pct: false },
    bleeding_protection: { label: 'Защита от кровотечения', pct: true },
    reaction_to_tear: { label: 'Реакция на разрыв', pct: true },
    regeneration_bonus: { label: 'Регенерация здоровья', pct: true },
    bleeding_accumulation: { label: 'Кровотечение', pct: false },
    electra_dmg_factor: { label: 'Электрозащита', pct: true },
    heal_efficiency: { label: 'Эффективность лечения', pct: true },
    biological_protection: { label: 'Защита от биозаражения', pct: false },
    reaction_to_chemical_burn: { label: 'Реакция на хим. ожог', pct: true },
    chemical_burn_dmg_factor: { label: 'Химзащита', pct: false },
    reaction_to_burn: { label: 'Реакция на ожог', pct: true },
    stopping_protection: { label: 'Стойкость', pct: true },
    frost_protection: { label: 'Защита от холода', pct: false },
    radiation_dmg_factor: { label: 'Сопротивление радиации', pct: true },
    thermal_dmg_factor: { label: 'Сопротивление температуре', pct: true },
    biological_dmg_factor: { label: 'Сопротивление биозаражению', pct: true },
    bleeding_dmg_factor: { label: 'Сопротивление кровотечению', pct: true },
    psycho_dmg_factor: { label: 'Сопротивление пси-излучению', pct: true },
    frost_dmg_factor: { label: 'Сопротивление холоду', pct: true },
    toxic_accumulation: { label: 'Отравление', pct: false },
    filler_modifier: { label: 'Заработок с событий', pct: true },
    radiation_protection: { label: 'Защита от радиации', pct: false },
    thermal_protection: { label: 'Защита от температуры', pct: false },
    psycho_protection: { label: 'Защита от пси-излучения', pct: false },
    wiggle_bonus: { label: 'Покачивание', pct: true },
    fall_protection: { label: 'Снижение урона от падения', pct: true },
    'stalker.tooltip.item.lifesaver_sniper.info.trigger_damage': { label: 'Срабатывает при', pct: false },
    'stalker.tooltip.item.lifesaver_sniper.info.blocking_damage': { label: 'Снижает урон на', pct: false },
    'stalker.tooltip.item.lifesaver.info.recharge': { label: 'Перезарядка', pct: false },
    'stalker.tooltip.item.lifesaver.info.cost': { label: 'Заряда за активацию', pct: true },
  };
  const ACCUMULATION_STAT_KEYS = new Set([
    'radiation_accumulation', 'biological_accumulation', 'psycho_accumulation',
    'thermal_accumulation', 'frost_accumulation',
  ]);
  const PROTECTED_BY_CONTAINER_STAT_KEYS = new Set([
    'radiation_accumulation', 'biological_accumulation', 'psycho_accumulation', 'thermal_accumulation',
  ]);
  const CAN_BE_POSITIVE_AND_NEGATIVE_STAT_KEYS = new Set([
    'radiation_accumulation', 'biological_accumulation', 'psycho_accumulation', 'bleeding_accumulation',
    'thermal_accumulation', 'frost_accumulation', 'combustion_accumulation', 'recoil_bonus', 'wiggle_bonus',
  ]);
  const ARTIFACT_TOTAL_ORDER = [
    'health_bonus', 'heal_efficiency', 'regeneration_bonus', 'artefakt_heal', 'bleeding_accumulation',
    'speed_modifier', 'sprint_speed_modifier', 'stamina_bonus', 'stamina_regeneration_bonus', 'max_weight_bonus',
    'bullet_dmg_factor', 'tear_dmg_factor', 'stopping_protection', 'explosion_dmg_factor', 'burn_dmg_factor', 'chemical_burn_dmg_factor',
    'electra_dmg_factor', 'radiation_protection_short', 'radiation_protection',
    'thermal_protection', 'biological_protection', 'psycho_protection', 'frost_protection', 'bleeding_protection',
    'radiation_dmg_factor', 'thermal_dmg_factor', 'biological_dmg_factor', 'bleeding_dmg_factor', 'psycho_dmg_factor', 'frost_dmg_factor',
    'reaction_to_burn', 'reaction_to_electroshock', 'reaction_to_chemical_burn', 'reaction_to_tear',
    'recoil_bonus', 'wiggle_bonus', 'filler_modifier',
    'psycho_accumulation', 'thermal_accumulation', 'radiation_accumulation', 'frost_accumulation',
    'biological_accumulation', 'combustion_accumulation', 'toxic_accumulation',
  ];

  function calcClamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function toFullStatKey(k) {
    if (!k) return k;
    return String(k).indexOf('.') >= 0 ? String(k) : ART_STAT_PREFIX + String(k);
  }
  function toShortStatKey(k) {
    const key = toFullStatKey(k);
    return key && key.indexOf(ART_STAT_PREFIX) === 0 ? key.slice(ART_STAT_PREFIX.length) : key;
  }
  const ARTIFACT_RARITY_INDEX = {
    uncommon: 0, special: 1, rare: 2, exceptional: 3, legendary: 4, unique: 5,
  };
  const POLYHEDRON_STAT_KEYS = new Set([
    'stalker.tooltip.item.lifesaver.info.cost',
    'stalker.tooltip.item.lifesaver.info.recharge',
    'stalker.tooltip.item.lifesaver_sniper.info.blocking_damage',
    'stalker.tooltip.item.lifesaver_sniper.info.trigger_damage',
  ]);
  const NEGATIVE_QUALITY_BOUNDARIES = [115, 130, 145, 160, 175, 190];
  // y(e, t) from the game/wiki engine: scale the range by a factor, with
  // negative ranges keeping the larger magnitude bound in `max`.
  function statRangeBounds(stat, factor) {
    const rawMax = parseFloat(stat.max);
    const rawMin = parseFloat(stat.min);
    let hi = Math.max(rawMax, rawMin);
    let lo = Math.min(rawMax, rawMin);
    if (rawMax <= 0 && rawMin <= 0) {
      hi = Math.min(rawMax, rawMin);
      lo = Math.max(rawMax, rawMin);
    }
    return { max: hi * factor, min: lo * factor };
  }
  function calculateArtifactStat(stat, art, effectiveness) {
    const fullKey = toFullStatKey(stat.key);
    const shortKey = toShortStatKey(fullKey);
    const max = parseFloat(stat.max);
    const min = parseFloat(stat.min);
    if (!Number.isFinite(max) || !Number.isFinite(min)) return 0;
    if (fullKey === 'stalker.tooltip.item.lifesaver_sniper.info.trigger_damage') return max;
    if (fullKey === 'stalker.tooltip.item.lifesaver.info.recharge'
      || fullKey === 'stalker.tooltip.item.lifesaver_sniper.info.blocking_damage'
      || fullKey === 'stalker.tooltip.item.lifesaver.info.cost') {
      let value = max < min
        ? min - (min - max) * (art.quality / 100) * 0.8689
        : max * (art.quality / 100);
      const bonus = art.level > 0 ? 2 * art.level : 0;
      if (bonus > 0) {
        if (max > min) value *= 1 + bonus / 100;
        else value /= (1 + bonus / 100) * 1.1;
      }
      return value;
    }
    const factor = (ACCUMULATION_STAT_KEYS.has(shortKey) ? 100 : effectiveness) / 100;
    const range = statRangeBounds(stat, factor);
    if (stat.isPositive === true || stat.isPositive === 1) {
      return range.max * (art.quality / 100) * (1 + 2 * art.level / 100);
    }
    if (stat.isPositive === false || stat.isPositive === 0) {
      const q = art.quality;
      if (q <= 100) {
        if (q === 100 && art.rarityKey === 'uncommon') {
          const f = 0;
          const a = 0.9 * range.max;
          return a + (range.max - a) / 100 * ((q - (100 + 10 * f)) * 10);
        }
        return range.min + (range.max - range.min) / 100 * q;
      }
      const rarityIndex = ARTIFACT_RARITY_INDEX[art.rarityKey];
      let idx = rarityIndex !== undefined ? rarityIndex : Math.floor((q - 100) / 15);
      idx = calcClamp(idx, 0, 5);
      if (NEGATIVE_QUALITY_BOUNDARIES.indexOf(q) !== -1 && rarityIndex !== undefined) {
        idx = rarityIndex;
      }
      const k = Math.max(0, Math.min(q - (100 + 15 * idx), 15)) / 15;
      const c = 0.85 * range.max;
      return c + (range.max - c) * k;
    }
    return 0;
  }
  function normalizeSnapshotStat(packed) {
    const rawKey = Array.isArray(packed) ? packed[0] : packed.key;
    const key = toFullStatKey(rawKey);
    const shortKey = toShortStatKey(key);
    const info = ART_STAT_INFO[shortKey];
    if (Array.isArray(packed)) {
      return {
        key,
        name: (info && info.label) || shortKey,
        min: Number(packed[1]),
        max: Number(packed[2]),
        isPositive: !!packed[3],
        isPercent: !!packed[4],
      };
    }
    return {
      key,
      name: (info && info.label) || packed.name || shortKey,
      min: Number(packed.min),
      max: Number(packed.max),
      isPositive: packed.isPositive,
      isPercent: packed.isPercent !== undefined ? !!packed.isPercent : !!(info && info.pct),
    };
  }
  function extractBaseStatsFromDetail(detail) {
    const primary = [];
    const blocks = Array.isArray(detail && detail.infoBlocks) ? detail.infoBlocks : [];
    for (const block of blocks) {
      const elements = Array.isArray(block && block.elements) ? block.elements : [];
      for (const el of elements) {
        if (!el || el.type !== 'range') continue;
        const name = (el.name && el.name.lines && el.name.lines.ru) || '';
        let key = (el.name && el.name.key) || el.key || null;
        if (!key) {
          key = Object.keys(ART_STAT_INFO).find((k) => ART_STAT_INFO[k].label === name) || name;
        }
        key = toFullStatKey(key);
        const shortKey = toShortStatKey(key);
        const info = ART_STAT_INFO[shortKey];
        const formatted = (el.formatted && el.formatted.value && (el.formatted.value.ru || el.formatted.value.en)) || '';
        const color = ((el.formatted && el.formatted.valueColor) || '').toUpperCase().replace('#', '');
        const isPercent = /%/.test(formatted) || (info ? info.pct : false);
        const isPositive = color === '53C353' ? true : (color === 'C15252' ? false : (Number(el.min) >= 0 && Number(el.max) >= 0));
        primary.push({
          key,
          name: (info && info.label) || name || shortKey,
          min: Number(el.min),
          max: Number(el.max),
          isPositive,
          isPercent,
        });
      }
    }
    const additional = [];
    const add = Array.isArray(detail && detail.additionalStats) ? detail.additionalStats : [];
    for (const s of add) {
      const name = (s.name && s.name.lines && (s.name.lines.ru || s.name.lines.en)) || '';
      let key = (s.name && s.name.key) || s.key || null;
      if (!key) {
        key = Object.keys(ART_STAT_INFO).find((k) => ART_STAT_INFO[k].label === name) || name;
      }
      key = toFullStatKey(key);
      const shortKey = toShortStatKey(key);
      const info = ART_STAT_INFO[shortKey];
      additional.push({
        key,
        name: (info && info.label) || name || shortKey,
        min: Number(s.value && s.value.min),
        max: Number(s.value && s.value.max),
        isPositive: s.is_positive !== undefined ? !!s.is_positive : true,
        isPercent: s.is_percentage !== undefined ? !!s.is_percentage : !!(info && info.pct),
      });
    }
    return { primary, additional };
  }
  function getArtifactBaseStats(item, detail, statsLibrary) {
    const packed = item && statsLibrary ? statsLibrary[item.id] : null;
    if (packed) {
      return {
        primary: (packed.s || []).map(normalizeSnapshotStat),
        additional: (packed.a || []).map(normalizeSnapshotStat),
      };
    }
    return extractBaseStatsFromDetail(detail);
  }
  // Additional properties unlock at +5 / +10 / +15. Rubik (9n7z) gets its
  // first extra at +1 and has 24 possible extras to choose from.
  function activeAdditionalStatsCount(level, item) {
    const lvl = calcClamp(Number(level) || 0, 0, 15);
    let count = 0;
    if (item && item.id === '9n7z' && lvl >= 1) count++;
    if (lvl >= 5) count++;
    if (lvl >= 10) count++;
    if (lvl >= 15) count++;
    return count;
  }
  function getArtifactAdditionalStats(slot, statsLibrary) {
    if (!slot || !slot.item) return [];
    return getArtifactBaseStats(slot.item, slot.detail, statsLibrary).additional;
  }
  function getSelectedAdditionalStats(slot, extras, slotCount) {
    if (!slotCount || !extras.length) return [];
    if (Array.isArray(slot.extraKeys)) {
      const chosen = [];
      for (const key of slot.extraKeys) {
        const st = extras.find((x) => x.key === key);
        if (st && chosen.indexOf(st) === -1) chosen.push(st);
        if (chosen.length >= slotCount) break;
      }
      return chosen;
    }
    return extras.slice(0, slotCount);
  }
  function collectArtifactSlotStats(slot, statsLibrary, effectiveness) {
    if (!slot || !slot.item) return [];
    const level = calcClamp(Number(slot.level) || 0, 0, 15);
    const quality = normalizeQuality(slot.quality, 100);
    const art = { level, quality, rarityKey: artifactRarityKeyByQuality(quality) };
    const base = getArtifactBaseStats(slot.item, slot.detail, statsLibrary);
    const extraCount = activeAdditionalStatsCount(level, slot.item);
    const activeAdditional = getSelectedAdditionalStats(slot, base.additional, extraCount);
    const stats = [...base.primary, ...activeAdditional]
      .filter((st) => !POLYHEDRON_STAT_KEYS.has(toFullStatKey(st.key)));
    return stats.map((st) => ({
      key: st.key,
      shortKey: toShortStatKey(st.key),
      name: st.name,
      isPercent: !!st.isPercent,
      calculated: calculateArtifactStat(st, art, effectiveness),
    }));
  }
  // Same thresholds and warning texts as stalzone.wiki checkDamageAlerts().
  const DAMAGE_ALERT_DEFS = [
    { shortKey: 'biological_accumulation', limit: 10, text: 'вы получаете урон от биологического заражения' },
    { shortKey: 'psycho_accumulation', limit: 10, text: 'вы получаете урон от пси-излучения' },
    { shortKey: 'thermal_accumulation', limit: 10, text: 'вы получаете урон от терм. заражения' },
    { shortKey: 'radiation_accumulation', limit: 10, text: 'вы получаете урон от радиации' },
    { shortKey: 'frost_accumulation', limit: 20, text: 'вы получаете урон от холода' },
  ];
  function computeArtifactTotals(slots, containerParams, statsLibrary, buffs) {
    const protection = calcClamp(Number(containerParams && containerParams.protection) || 0, 0, 100);
    const effRaw = containerParams ? Number(containerParams.effectiveness) : 100;
    const effectiveness = Number.isFinite(effRaw) ? effRaw : 100;
    const totals = new Map();
    for (const slot of Array.isArray(slots) ? slots : []) {
      if (!slot || !slot.item) continue;
      for (const st of collectArtifactSlotStats(slot, statsLibrary, effectiveness)) {
        let entry = totals.get(st.key);
        if (!entry) {
          entry = {
            key: st.key,
            shortKey: st.shortKey,
            name: st.name,
            isPercent: st.isPercent,
            calculated: 0,
          };
          totals.set(st.key, entry);
        }
        entry.calculated += st.calculated;
        if (st.isPercent) entry.isPercent = true;
      }
    }
    // Recompute sign on the summed artifact value (anomaly accumulation keys are "good" when <= 0).
    // Container protection reduces negative artifact accumulation stats BEFORE buffs are added
    // (buffs/grenades are never scaled by container protection — same as stalzone.wiki).
    for (const st of totals.values()) {
      if (st.shortKey === 'speed_modifier') st.isPositive = st.calculated >= 0;
      else if (CAN_BE_POSITIVE_AND_NEGATIVE_STAT_KEYS.has(st.shortKey)) st.isPositive = st.calculated <= 0;
      else st.isPositive = st.calculated > 0;
      if (!st.isPositive && PROTECTED_BY_CONTAINER_STAT_KEYS.has(st.shortKey)) {
        st.calculated *= 1 - protection / 100;
      }
    }
    // Merge selected boosts: flat additive stats, no quality/level/effectiveness scaling.
    for (const buff of Array.isArray(buffs) ? buffs : []) {
      if (!buff || !Array.isArray(buff.stats)) continue;
      for (const bs of buff.stats) {
        const bsKey = toFullStatKey(bs.fullKey || bs.key);
        const shortKey = toShortStatKey(bsKey);
        const value = Number(bs.value);
        if (!bsKey || !Number.isFinite(value) || Math.abs(value) < 1e-12) continue;
        const info = ART_STAT_INFO[shortKey];
        let entry = totals.get(bsKey);
        if (!entry) {
          entry = {
            key: bsKey,
            shortKey,
            name: (info && info.label) || bs.label || shortKey,
            isPercent: bs.isPercent !== undefined ? !!bs.isPercent : !!(info && info.pct),
            calculated: 0,
          };
          totals.set(bsKey, entry);
        } else if (bs.isPercent) {
          entry.isPercent = true;
        }
        entry.calculated += value;
      }
    }
    // Recompute signs on the combined sum.
    for (const st of totals.values()) {
      if (st.shortKey === 'speed_modifier') st.isPositive = st.calculated >= 0;
      else if (CAN_BE_POSITIVE_AND_NEGATIVE_STAT_KEYS.has(st.shortKey)) st.isPositive = st.calculated <= 0;
      else st.isPositive = st.calculated > 0;
    }
    const results = Array.from(totals.values());
    const byKey = new Map(results.map((r) => [r.shortKey, r.calculated]));
    const get = (k) => (byKey.has(k) ? byKey.get(k) : 0);
    const health = get('health_bonus');
    const bullet = get('bullet_dmg_factor');
    const regen = get('regeneration_bonus');
    const healEff = get('heal_efficiency');
    const arteHeal = get('artefakt_heal');
    const tear = get('tear_dmg_factor');
    const stop = get('stopping_protection');
    const effectiveHealth = (health ? health + 100 : 100) / 100 * (100 + bullet);
    const healingPerSecond = (regen + 2.5) / 5 + arteHeal * (1 + healEff / 100);
    const stopBase = 100 + tear;
    const totalStoppingProtection = stopBase <= 0 ? 0 : (1 - 100 / stopBase * (1 - stop / 100)) * 100;
    const damageAlerts = DAMAGE_ALERT_DEFS
      .filter((a) => byKey.has(a.shortKey) && byKey.get(a.shortKey) > a.limit)
      .map((a) => a.text);
    return { results, effectiveHealth, healingPerSecond, totalStoppingProtection, damageAlerts };
  }
  function formatCalcValue(value, isPercent) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (isPercent ? '%' : '');
  }
  // ---------- End calculation engine ----------

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function statColor(name, value, explicitColor) {
    if (explicitColor) return '#' + explicitColor.replace('#', '');
    // heuristic
    const n = name.toLowerCase();
    const anomaly = ['радиация', 'пси-излуч', 'биологическ', 'температур', 'кровотеч', 'холод'].some((k) => n.includes(k));
    if (anomaly) return value > 0 ? '#e07a7a' : (value < 0 ? '#7fd79a' : '#cfd8e3');
    if (value > 0) return '#7fd79a';
    if (value < 0) return '#e07a7a';
    return '#cfd8e3';
  }

  function isPercentName(name) {
    return /%/.test(name) || /(скорост|вынослив|защит|эффектив|регенерац|устойчив|шанс|крит|отдач|разброс|перезарядк|износ|сопротив)/i.test(name);
  }

  function getContainerCalcParams() {
    if (!state.container || !state.container.detail) return { protection: 0, effectiveness: 100 };
    const stats = extractContainerStats(state.container.detail);
    const protection = stats.protection && typeof stats.protection.value === 'number' ? stats.protection.value : 0;
    const effectiveness = stats.efficiency && typeof stats.efficiency.value === 'number' ? stats.efficiency.value : 100;
    return { protection, effectiveness };
  }

  function artifactTotalRank(shortKey) {
    const idx = ARTIFACT_TOTAL_ORDER.indexOf(shortKey);
    return idx === -1 ? 9999 : idx;
  }

  function armorSilhouetteHtml() {
    return '<svg class="build-empty-silhouette" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path fill="currentColor" d="M19 6h8v2c0 3 2 5 5 5s5-2 5-5V6h8c2 0 3 1 3 3v6l5 3v10l-5 2v23c0 3-2 5-5 5H21c-3 0-5-2-5-5V30l-5-2V18l5-3V9c0-2 1-3 3-3Z"/><path fill="#000" opacity=".28" d="M23 32h18v9H23zm0 13h18v6H23z"/></svg>';
  }

  function containerSilhouetteHtml() {
    return '<svg class="build-empty-silhouette" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M12 12h40l4 8v30c0 2-2 4-4 4H12c-2 0-4-2-4-4V20l4-8Zm2.5 5-2 4h39l-2-4H14.5ZM14 25h10v6H14Zm14 0h8v6h-8Zm12 0h10v6H40ZM14 35h10v6H14Zm14 0h8v6h-8Zm12 0h10v6H40ZM14 45h10v6H14Zm14 0h8v6h-8Zm12 0h10v6H40Z"/></svg>';
  }

  function renderContainer() {
    const c = state.container;
    if (!c) {
      els.containerName.textContent = 'Не выбран';
      els.containerName.style.color = '';
      els.containerPickBtn.textContent = 'Выбрать контейнер';
      els.containerClearBtn.hidden = true;
      els.containerIconWrap.innerHTML = containerSilhouetteHtml();
      els.containerIconWrap.style.borderColor = '';
      els.containerIconWrap.style.boxShadow = '';
      els.containerVisual.style.borderColor = '';
      els.containerRank.textContent = '—';
      els.containerRank.style.setProperty('--rank-color', '#7f93ab');
      els.containerRank.style.borderColor = '';
      els.containerRank.style.color = '';
      els.containerCapacity.textContent = 'Слотов для артефактов: 0';
      els.containerSlotsBadge.textContent = '0 / 0';
      els.containerStats.innerHTML = `
        <div class="build-kv"><span class="build-kv__k">Внутренняя защита</span><span class="build-kv__v">—</span></div>
        <div class="build-kv"><span class="build-kv__k">Эффективность</span><span class="build-kv__v">—</span></div>
        <div class="build-kv"><span class="build-kv__k">Вес</span><span class="build-kv__v">—</span></div>`;
      els.summaryContainer.textContent = 'Не выбран';
      renderArtifactSlots();
      renderTotals();
      return;
    }
    const { item, detail } = c;
    const name = getRuName(detail) || item.name;
    const rColor = rankColor(item.color);
    els.containerName.textContent = name.replace(/^Контейнер\s+/i, '');
    els.containerName.style.color = rColor;
    els.containerPickBtn.textContent = 'Сменить';
    els.containerClearBtn.hidden = false;
    els.containerIconWrap.innerHTML = `<img src="${escapeHtml(iconUrl(item.icon))}" alt="${escapeHtml(name)}" class="build-item-icon" loading="lazy" />`;
    els.containerIconWrap.style.borderColor = rColor;
    els.containerIconWrap.style.boxShadow = `0 0 0 1px ${rColor}, 0 0 14px ${rColor}22`;
    els.containerVisual.style.borderColor = rColor + '55';
    els.containerRank.textContent = rankLabel(item.color);
    els.containerRank.style.setProperty('--rank-color', rColor);
    els.containerRank.style.borderColor = rColor;
    els.containerRank.style.color = rColor;
    const stats = detail ? extractContainerStats(detail) : null;
    const cap = detail ? getContainerCapacity(detail) : 0;
    els.containerCapacity.textContent = 'Слотов для артефактов: ' + cap;
    const filled = state.artifacts.filter(Boolean).length;
    els.containerSlotsBadge.textContent = filled + ' / ' + cap;
    els.summaryContainer.textContent = name;
    const prot = stats && stats.protection ? (stats.protection.formatted || (formatNum(stats.protection.value) + '%')) : '—';
    const eff = stats && stats.efficiency ? (stats.efficiency.formatted || (formatNum(stats.efficiency.value) + '%')) : '—';
    const weight = stats && stats.weight ? (stats.weight.formatted || formatNum(stats.weight.value)) : '—';
    els.containerStats.innerHTML = `
      <div class="build-kv"><span class="build-kv__k">Внутренняя защита</span><span class="build-kv__v">${escapeHtml(prot)}</span></div>
      <div class="build-kv"><span class="build-kv__k">Эффективность</span><span class="build-kv__v">${escapeHtml(eff)}</span></div>
      <div class="build-kv"><span class="build-kv__k">Вес</span><span class="build-kv__v">${escapeHtml(weight)}</span></div>`;
    renderArtifactSlots();
    renderTotals();
  }

  function ensureArtifactSlots() {
    const cap = (state.container && state.container.detail) ? getContainerCapacity(state.container.detail) : 0;
    if (state.artifacts.length > cap) state.artifacts = state.artifacts.slice(0, cap);
    while (state.artifacts.length < cap) state.artifacts.push(null);
    return cap;
  }

  function renderArtifactSlots() {
    const cap = ensureArtifactSlots();
    const filled = state.artifacts.filter(Boolean).length;
    els.artifactsCountBadge.textContent = filled + ' / ' + cap;
    els.summaryArtifacts.textContent = filled + ' / ' + cap;
    if (!state.container) {
      els.artifactSlots.innerHTML = '<div class="build-empty-state">Сначала выберите контейнер.</div>';
      return;
    }
    if (cap === 0) {
      els.artifactSlots.innerHTML = '<div class="build-empty-state">У этого контейнера нет слотов для артефактов.</div>';
      return;
    }
    els.artifactSlots.innerHTML = state.artifacts.map((slot, index) => renderArtifactSlot(slot, index)).join('');
  }

  function renderArtifactSlot(slot, index) {
    if (!slot || !slot.item) {
      return `
        <div class="artifact-row artifact-row--empty" data-drop-slot="${index}">
          <button class="artifact-row__pick" type="button" data-action="pick-artifact" data-index="${index}">
            <span class="artifact-row__plus">+</span>
            <span class="artifact-row__pick-text">Добавить артефакт</span>
          </button>
        </div>`;
    }
    const item = slot.item;
    const name = getRuName(slot.detail) || item.name;
    const icon = iconUrl(item.icon);
    const level = clamp(Number(slot.level) || 0, 0, 15);
    const quality = normalizeQuality(slot.quality, 100);
    const artRarity = rarityByQuality(quality);
    const rColor = artRarity.color;
    const detail = slot.variantDetail || slot.detail;
    const primary = detail ? extractArtifactPrimary(detail) : [];
    const rarityChips = ART_RARITIES.map((r) => { const chipActive = quality === r.quality; return `<button type="button" class="artifact-quality-chip${chipActive ? ' is-active' : ''}" data-action="art-rarity-set" data-index="${index}" data-rarity="${r.key}" style="--chip-color:${escapeHtml(r.color)}; --chip-bg:${escapeHtml(r.color)}66;" title="${escapeHtml(r.label)}" aria-pressed="${chipActive ? 'true' : 'false'}">${r.quality}</button>`; }).join('');
    const extraSlots = activeAdditionalStatsCount(level, item);
    const allExtras = getArtifactAdditionalStats(slot, state.artifactStats || {});
    const selectedExtras = getSelectedAdditionalStats(slot, allExtras, extraSlots);
    const selectedExtraKeys = new Set(selectedExtras.map((s) => s.key));
    const extrasOpen = !!(state.openExtras && state.openExtras[index]);
    const extrasHtml = extraSlots > 0 && allExtras.length ? `
          <details class="artifact-extras" data-index="${index}" ${extrasOpen ? 'open' : ''}>
            <summary class="artifact-extras__summary">Доп. свойства: ${selectedExtras.length}/${extraSlots}${allExtras.length > extraSlots ? ` (доступно ${allExtras.length})` : ''}</summary>
            <div class="artifact-extras__list">
              ${allExtras.map((st) => {
                const on = selectedExtraKeys.has(st.key);
                const disabled = !on && selectedExtras.length >= extraSlots;
                return `<button type="button" class="artifact-extra-chip${on ? ' is-selected' : ''}" data-action="art-extra" data-index="${index}" data-key="${escapeHtml(st.key)}" ${disabled ? 'disabled' : ''} title="${escapeHtml(st.name)}">${escapeHtml(st.name)}</button>`;
              }).join('')}
            </div>
          </details>` : '';
    return `
      <div class="artifact-row artifact-row--filled" style="--art-rarity:${escapeHtml(artRarity.color)};" data-drop-slot="${index}" data-drag-slot="${index}" draggable="true">
        <button class="artifact-row__iconbtn" type="button" data-action="pick-artifact" data-index="${index}" aria-label="Выбрать артефакт" title="Перетащите, чтобы скопировать" style="border-color:${escapeHtml(artRarity.color)}; box-shadow:0 0 0 1px ${escapeHtml(artRarity.color)}55;">
          <img src="${escapeHtml(icon)}" alt="${escapeHtml(name)}" class="artifact-row__icon" loading="lazy" draggable="false" />
        </button>
        <div class="artifact-row__main">
          <div class="artifact-row__title-line">
            <span class="artifact-row__name" title="${escapeHtml(name)}" style="color:${escapeHtml(artRarity.color)}">${escapeHtml(name)}</span>
            <span class="artifact-row__meta">
              <span class="artifact-row__rarity-dot" style="background:${escapeHtml(artRarity.color)}"></span>
              <span class="artifact-row__meta-text">Кач. ${escapeHtml(formatQualityValue(quality))}%</span>
            </span>
          </div>
          ${extrasHtml}
          <div class="artifact-quality-controls">
            <div class="artifact-quality-adjust" title="Качество (0–190)">
              <input class="artifact-quality-input" type="text" inputmode="decimal" autocomplete="off" draggable="false" data-action="art-quality-input" data-index="${index}" value="${escapeHtml(formatQualityValue(quality))}" aria-label="Качество" />
              <span class="artifact-quality-spin">
                <button type="button" class="artifact-quality-spin__btn" data-action="art-quality-step" data-index="${index}" data-delta="1" aria-label="Увеличить качество" title="Увеличить качество"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
                <button type="button" class="artifact-quality-spin__btn" data-action="art-quality-step" data-index="${index}" data-delta="-1" aria-label="Уменьшить качество" title="Уменьшить качество"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
              </span>
            </div>
            <div class="artifact-quality-presets" role="group" aria-label="Быстрый выбор качества">
              ${rarityChips}
            </div>
          </div>
        </div>
        <div class="artifact-row__controls">
          <div class="artifact-level-wrap">
            <div class="sharpen-controls sharpen-controls--compact artifact-stepper">
              <button class="sharpen-btn" type="button" data-action="art-level" data-index="${index}" data-delta="-1" aria-label="Уменьшить заточку">−</button>
              <span class="sharpen-level">+${level}</span>
              <button class="sharpen-btn" type="button" data-action="art-level" data-index="${index}" data-delta="1" aria-label="Увеличить заточку">+</button>
            </div>
            <div class="artifact-quick-levels">
              <button type="button" class="sharpen-quick__btn sharpen-quick__btn--sm ${level===0?'is-active':''}" data-action="art-level-set" data-index="${index}" data-level="0">0</button>
              <button type="button" class="sharpen-quick__btn sharpen-quick__btn--sm ${level===5?'is-active':''}" data-action="art-level-set" data-index="${index}" data-level="5">+5</button>
              <button type="button" class="sharpen-quick__btn sharpen-quick__btn--sm ${level===10?'is-active':''}" data-action="art-level-set" data-index="${index}" data-level="10">+10</button>
              <button type="button" class="sharpen-quick__btn sharpen-quick__btn--sm ${level===15?'is-active':''}" data-action="art-level-set" data-index="${index}" data-level="15">+15</button>
            </div>
          </div>
          <button class="artifact-row__remove" type="button" data-action="remove-artifact" data-index="${index}" aria-label="Убрать артефакт">×</button>
        </div>
      </div>`;
  }

  function renderArmor() {
    const a = state.armor;
    const prevDetailsOpen = !!els.armorStats.querySelector('.armor-stats-details[open]');
    if (!a) {
      els.armorName.textContent = 'Не выбрана';
      els.armorName.style.color = '';
      els.armorIconWrap.innerHTML = armorSilhouetteHtml();
      els.armorPickBtn.textContent = 'Выбрать броню';
      els.armorClearBtn.hidden = true;
      els.armorIconWrap.style.borderColor = '';
      els.armorIconWrap.style.boxShadow = '';
      els.armorVisual.style.borderColor = '';
      els.armorRank.textContent = '—';
      els.armorRank.style.setProperty('--rank-color', '#7f93ab');
      els.armorRank.style.borderColor = '';
      els.armorRank.style.color = '';
      els.armorClass.textContent = 'Класс: —';
      els.armorStats.innerHTML = '<div class="build-empty-note">Выберите броню, чтобы увидеть характеристики.</div>';
      els.armorLevelInput.value = 0;
      els.armorLevelBadge.textContent = '+0';
      syncArmorQuickButtons(0);
      els.summaryArmor.textContent = 'Не выбрана';
      renderTotals();
      return;
    }
    const name = getRuName(a.detail) || a.item.name;
    const aColor = rankColor(a.item.color);
    els.armorName.textContent = name;
    els.armorPickBtn.textContent = 'Сменить';
    els.armorClearBtn.hidden = false;
    els.armorName.style.color = aColor;
    els.armorIconWrap.innerHTML = `<img src="${escapeHtml(iconUrl(a.item.icon))}" alt="${escapeHtml(name)}" class="build-item-icon" loading="lazy" />`;
    els.armorIconWrap.style.borderColor = aColor;
    els.armorIconWrap.style.boxShadow = `0 0 0 1px ${aColor}, 0 0 14px ${aColor}22`;
    els.armorVisual.style.borderColor = aColor + '55';
    els.armorRank.textContent = rankLabel(a.item.color);
    els.armorRank.style.setProperty('--rank-color', aColor);
    els.armorRank.style.borderColor = aColor;
    els.armorRank.style.color = aColor;
    const cat = a.item.category || '';
    const catLabels = { combat: 'Боевые', combined: 'Комбинированные', scientist: 'Научные', clothes: 'Одежда' };
    els.armorClass.textContent = 'Класс: ' + (catLabels[cat] || cat || '—');
    const level = clamp(Number(a.level) || 0, 0, 15);
    els.armorLevelInput.value = level;
    els.armorLevelBadge.textContent = '+' + level;
    syncArmorQuickButtons(level);
    els.summaryArmor.textContent = name + ' (+' + level + ')';

    const detail = a.variantDetail || a.detail;
    const stats = detail ? extractArmorDisplayStats(detail) : [];
    if (!stats.length) {
      els.armorStats.innerHTML = '<div class="build-empty-note">Нет характеристик.</div>';
    } else {
      const rows = stats.map((s) => {
        const v = s.value;
        const num = typeof v === 'number' ? v : null;
        const color = statColor(s.name, num == null ? 0 : num, s.color);
        const display = s.formatted || (num == null ? '—' : formatSigned(num, /%/.test(String(s.formatted || '')) || isPercentLikeArmor(s.name)));
        return `<div class="build-kv"><span class="build-kv__k">${escapeHtml(s.name)}</span><span class="build-kv__v" style="color:${escapeHtml(color)}">${escapeHtml(display)}</span></div>`;
      }).join('');
      els.armorStats.innerHTML = `<details class="armor-stats-details"${prevDetailsOpen ? ' open' : ''}><summary class="armor-stats-details__summary"><span>Характеристики<span class="armor-stats-details__count">${stats.length}</span></span></summary><div class="armor-stats-grid">${rows}</div></details>`;
    }
    renderTotals();
  }

  function isPercentLikeArmor(name) {
    return ['Выносливость','Скорость передвижения','Защита от кровотечения'].includes(name);
  }

  function syncArmorQuickButtons(level) {
    const btns = els.armorQuickLevels ? els.armorQuickLevels.querySelectorAll('[data-level]') : [];
    btns.forEach((btn) => {
      const v = Number(btn.getAttribute('data-level'));
      btn.classList.toggle('is-active', v === Number(level));
    });
  }

  function renderTotals() {
    // Armor totals
    if (!state.armor || !state.armor.detail) {
      els.totalsArmor.innerHTML = '<div class="build-empty-note">Броня не выбрана.</div>';
    } else {
      const detail = state.armor.variantDetail || state.armor.detail;
      const stats = extractArmorDisplayStats(detail);
      els.totalsArmor.innerHTML = stats.length ? stats.map((s) => {
        const num = typeof s.value === 'number' ? s.value : null;
        const color = statColor(s.name, num == null ? 0 : num, s.color);
        const display = s.formatted || (num == null ? '—' : formatSigned(num, isPercentLikeArmor(s.name)));
        return `<div class="build-kv"><span class="build-kv__k">${escapeHtml(s.name)}</span><span class="build-kv__v" style="color:${escapeHtml(color)}">${escapeHtml(display)}</span></div>`;
      }).join('') : '<div class="build-empty-note">Нет характеристик.</div>';
    }

    // Container totals
    if (!state.container || !state.container.detail) {
      els.totalsContainer.innerHTML = '<div class="build-empty-note">Контейнер не выбран.</div>';
    } else {
      const stats = extractNumericStats(state.container.detail).filter(s => !/Прочность|Макс\. прочность/.test(s.name));
      els.totalsContainer.innerHTML = stats.length ? stats.map((s) => {
        const num = typeof s.value === 'number' ? s.value : null;
        const color = statColor(s.name, num == null ? 0 : num, s.color);
        const display = s.formatted || (num == null ? '—' : String(s.value));
        return `<div class="build-kv"><span class="build-kv__k">${escapeHtml(s.name)}</span><span class="build-kv__v" style="color:${escapeHtml(color)}">${escapeHtml(display)}</span></div>`;
      }).join('') : '<div class="build-empty-note">Нет характеристик.</div>';
    }

    // Artifact + buff totals
    const activeBuffs = state.boostsEnabled === false ? [] : (state.boosts || []);
    const calc = computeArtifactTotals(state.artifacts, getContainerCalcParams(), state.artifactStats || {}, activeBuffs);
    const agg = calc.results.filter((s) => Math.abs(s.calculated) > 1e-9);
    const hasArtifacts = (state.artifacts || []).some((s) => s && s.item);
    const hasCalcInput = hasArtifacts || activeBuffs.length > 0;
    if (els.totalsWarnings) {
      const alerts = hasCalcInput ? (calc.damageAlerts || []) : [];
      if (alerts.length) {
        els.totalsWarnings.innerHTML = alerts.map((text) => `<li>${escapeHtml(text)}</li>`).join('');
        els.totalsWarnings.hidden = false;
      } else {
        els.totalsWarnings.innerHTML = '';
        els.totalsWarnings.hidden = true;
      }
    }
    if (!hasCalcInput) {
      if (els.totalsSummary) els.totalsSummary.innerHTML = '<div class="build-empty-note">Артефакты и усиления не выбраны.</div>';
      els.totalsArtifacts.innerHTML = '<div class="build-empty-note">Артефакты и усиления не выбраны.</div>';
    } else {
      if (els.totalsSummary) {
        const summaryRows = [
          { label: 'Приведённое здоровье', value: calc.effectiveHealth, isPct: false },
          { label: 'Лечение в секунду', value: calc.healingPerSecond, isPct: true },
          { label: 'Общая стойкость', value: calc.totalStoppingProtection, isPct: true },
        ];
        els.totalsSummary.innerHTML = summaryRows.map((row) => (
          `<div class="build-kv"><span class="build-kv__k">${escapeHtml(row.label)}</span><span class="build-kv__v">${escapeHtml(formatCalcValue(row.value, row.isPct))}</span></div>`
        )).join('');
      }
      agg.sort((a, b) => {
        const ra = artifactTotalRank(a.shortKey);
        const rb = artifactTotalRank(b.shortKey);
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name, 'ru');
      });
      els.totalsArtifacts.innerHTML = agg.length ? agg.map((s) => {
        const isSpeed = s.shortKey === 'speed_modifier';
        const displayValue = isSpeed ? s.calculated + 100 : s.calculated;
        const isPositive = isSpeed ? displayValue > 0 : s.isPositive;
        const color = isPositive ? '#7fd79a' : '#e07a7a';
        const isPct = !!s.isPercent || isSpeed;
        return `<div class="build-kv"><span class="build-kv__k">${escapeHtml(s.name)}</span><span class="build-kv__v" style="color:${escapeHtml(color)}">${escapeHtml(formatCalcValue(displayValue, isPct))}</span></div>`;
      }).join('') : '<div class="build-empty-note">Нет характеристик.</div>';
    }
    saveState();
  }


  // ---------- Boosts helpers ----------
  function boostIconUrl(buff) {
    if (!buff || !buff.icon) return '';
    return /^https?:\/\//i.test(buff.icon) ? buff.icon : iconUrl(buff.icon);
  }
  function boostCategoryLabel(buff) {
    return BOOST_CATEGORY_LABELS[buff && buff.category] || '';
  }
  function boostPurposeLabel(buff) {
    if (!buff) return '';
    return buff.purposeLabel || BOOST_PURPOSE_LABELS[buff.purposeKey] || buff.purposeKey || '';
  }
  function formatBuffStatValue(stat) {
    if (stat && stat.display) return stat.display;
    const n = Number(stat && stat.value);
    if (!Number.isFinite(n)) return '—';
    const sign = n > 0 ? '+' : '';
    return sign + formatNum(n, 2) + (stat.isPercent ? '%' : '');
  }
  function buffStatLabel(stat) {
    const key = stat && stat.key;
    return (ART_STAT_INFO[key] && ART_STAT_INFO[key].label) || (stat && stat.label) || key || '';
  }
  function populateBoostPickerFilters(presetPurpose) {
    const boosts = state.catalog.boosts || [];
    const statsMap = new Map();
    const purposeMap = new Map();
    for (const b of boosts) {
      for (const st of (b.stats || [])) {
        if (!st.isPositive || !st.key || statsMap.has(st.key)) continue;
        statsMap.set(st.key, buffStatLabel(st));
      }
      if (b.purposeKey && !purposeMap.has(b.purposeKey)) {
        purposeMap.set(b.purposeKey, b.purposeLabel || BOOST_PURPOSE_LABELS[b.purposeKey] || b.purposeKey);
      }
    }
    if (presetPurpose && !purposeMap.has(presetPurpose)) {
      purposeMap.set(presetPurpose, BOOST_PURPOSE_LABELS[presetPurpose] || presetPurpose);
    }
    const statOpts = Array.from(statsMap.entries()).sort((a, b) => a[1].localeCompare(b[1], 'ru'));
    els.pickerBoostStat.innerHTML = '<option value="">Все характеристики</option>' +
      statOpts.map(([k, label]) => `<option value="${escapeHtml(k)}">${escapeHtml(label)}</option>`).join('');
    const slotIdx = (key) => {
      const i = BOOST_PURPOSE_SLOTS.findIndex((s) => s.key === key);
      return i === -1 ? 999 : i;
    };
    const purposeOpts = Array.from(purposeMap.entries()).sort((a, b) => slotIdx(a[0]) - slotIdx(b[0]));
    els.pickerBoostPurpose.innerHTML = '<option value="">Все назначения</option>' +
      purposeOpts.map(([k, label]) => `<option value="${escapeHtml(k)}">${escapeHtml(label)}</option>`).join('');
    els.pickerBoostStat.value = '';
    els.pickerBoostPurpose.value = presetPurpose && purposeMap.has(presetPurpose) ? presetPurpose : '';
  }

  // ---------- Picker ----------
  const ART_PROP_FILTER_META = {
    pos: { selectedKey: 'artifactPos', placeholder: 'Выберите положительное свойство' },
    neg: { selectedKey: 'artifactNeg', placeholder: 'Выберите отрицательное свойство' },
  };
  const RU_COLLATOR = new Intl.Collator('ru');

  // Mirrors stalzone.wiki: options are unique stat keys from base + additional
  // stats of all artifacts, split by is_positive.
  function getArtifactStatFilterOptions() {
    const map = new Map();
    for (const it of state.catalog.artifacts || []) {
      const packed = state.artifactStats ? state.artifactStats[it.id] : null;
      if (!packed) continue;
      for (const raw of [...(packed.s || []), ...(packed.a || [])]) {
        const stat = normalizeSnapshotStat(raw);
        const shortKey = toShortStatKey(stat.key);
        const k = `${shortKey}_${stat.isPositive ? 'pos' : 'neg'}`;
        if (!map.has(k)) {
          map.set(k, { value: shortKey, label: stat.name || shortKey, isPositive: !!stat.isPositive });
        }
      }
    }
    const all = Array.from(map.values());
    const byLabel = (a, b) => RU_COLLATOR.compare(a.label, b.label) || RU_COLLATOR.compare(a.value, b.value);
    return {
      pos: all.filter((o) => o.isPositive).sort(byLabel),
      neg: all.filter((o) => !o.isPositive).sort(byLabel),
    };
  }

  function getArtifactStatSets(item) {
    const packed = item && state.artifactStats ? state.artifactStats[item.id] : null;
    const pos = new Set();
    const neg = new Set();
    if (!packed) return { pos, neg };
    for (const raw of [...(packed.s || []), ...(packed.a || [])]) {
      const stat = normalizeSnapshotStat(raw);
      const shortKey = toShortStatKey(stat.key);
      if (stat.isPositive) pos.add(shortKey);
      else neg.add(shortKey);
    }
    return { pos, neg };
  }

  // Значение для сортировки: максимальное значение первого выбранного
  // положительного свойства (учитываются только базовые статы).
  function getArtifactStatSortValue(item, shortKey) {
    const packed = item && state.artifactStats ? state.artifactStats[item.id] : null;
    if (!packed) return null;
    for (const raw of packed.s || []) {
      const stat = normalizeSnapshotStat(raw);
      if (toShortStatKey(stat.key) === shortKey && stat.isPositive) {
        return Number.isFinite(stat.max) ? stat.max : null;
      }
    }
    return null;
  }

  function getArtifactPropSelected(prop) {
    const meta = ART_PROP_FILTER_META[prop];
    return meta ? (state.picker[meta.selectedKey] || []) : [];
  }
  function setArtifactPropSelected(prop, values) {
    const meta = ART_PROP_FILTER_META[prop];
    if (meta) state.picker[meta.selectedKey] = values;
  }

  function renderArtifactPropertyFilters() {
    const wrap = els.pickerArtifactFilters;
    if (!wrap) return;
    const options = getArtifactStatFilterOptions();
    for (const prop of ['pos', 'neg']) {
      const meta = ART_PROP_FILTER_META[prop];
      const ms = wrap.querySelector(`.picker-multiselect[data-prop="${prop}"]`);
      const trigger = wrap.querySelector(`[data-prop-trigger="${prop}"]`);
      const labelEl = wrap.querySelector(`[data-prop-label="${prop}"]`);
      const menu = wrap.querySelector(`[data-prop-menu="${prop}"]`);
      const searchEl = wrap.querySelector(`[data-prop-search="${prop}"]`);
      const optionsEl = wrap.querySelector(`[data-prop-options="${prop}"]`);
      if (!ms || !trigger || !labelEl || !menu || !optionsEl) continue;
      const list = options[prop] || [];
      const selected = getArtifactPropSelected(prop);
      const selectedSet = new Set(selected);
      const labels = list.filter((o) => selectedSet.has(o.value)).map((o) => o.label);
      const text = labels.length ? labels.join(', ') : meta.placeholder;
      labelEl.textContent = text;
      trigger.title = text;
      trigger.classList.toggle('has-value', labels.length > 0);
      const isOpen = state.picker.kind === 'artifact' && state.picker.openStatMenu === prop;
      trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      ms.classList.toggle('is-open', isOpen);
      menu.hidden = !isOpen;
      if (!isOpen) {
        optionsEl.innerHTML = '';
        if (searchEl && searchEl.value) searchEl.value = '';
        continue;
      }
      const query = String(searchEl ? searchEl.value : '').trim().toLowerCase();
      const filtered = query ? list.filter((o) => o.label.toLowerCase().includes(query)) : list;
      optionsEl.innerHTML = filtered.length
        ? filtered.map((o) => {
          const active = selectedSet.has(o.value);
          return `<button type="button" class="picker-option${active ? ' is-selected' : ''}" role="option" aria-selected="${active ? 'true' : 'false'}" data-prop-option="${prop}" data-prop-value="${escapeHtml(o.value)}"><span class="picker-option__check" aria-hidden="true">${active ? '✓' : ''}</span><span class="picker-option__label">${escapeHtml(o.label)}</span></button>`;
        }).join('')
        : '<div class="picker-multiselect__empty">Ничего не найдено</div>';
    }
  }

  function openPicker(kind, slotIndex, presetFilter) {
    const isBoost = kind === 'boost';
    state.picker.kind = kind;
    state.picker.slotIndex = typeof slotIndex === 'number' ? slotIndex : null;
    state.picker.filter = isBoost ? 'all' : (presetFilter || 'all');
    state.picker.selectedId = null;
    state.picker.boostStat = '';
    state.picker.boostPurpose = isBoost && typeof slotIndex === 'string' ? slotIndex : '';
    state.picker.artifactPos = [];
    state.picker.artifactNeg = [];
    state.picker.openStatMenu = null;
    els.pickerSearch.value = '';
    if (isBoost) populateBoostPickerFilters(state.picker.boostPurpose);
    const titles = {
      container: ['Контейнер', 'Выберите контейнер'],
      armor: ['Броня', 'Выберите броню'],
      artifact: ['Артефакт', 'Выберите артефакт'],
      boost: ['Усиления', 'Выбор усилителя'],
    };
    const t = titles[kind] || ['Выбор', 'Выберите предмет'];
    els.pickerEyebrow.textContent = t[0];
    els.pickerTitle.textContent = t[1];
    const isArtifact = kind === 'artifact';
    const detailMode = isArtifact || isBoost;
    els.pickerSplit.classList.toggle('is-detail-mode', detailMode);
    els.pickerFooter.style.display = detailMode ? '' : 'none';
    els.pickerSelectBtn.disabled = true;
    els.pickerSelectBtn.textContent = isBoost ? 'Выбрать усилитель' : 'Выбрать артефакт';
    if (els.pickerBoostFilters) els.pickerBoostFilters.hidden = !isBoost;
    if (els.pickerArtifactFilters) {
      els.pickerArtifactFilters.hidden = !isArtifact;
      if (isArtifact) {
        els.pickerArtifactFilters.querySelectorAll('[data-prop-search]').forEach((inp) => { inp.value = ''; });
        renderArtifactPropertyFilters();
      }
    }
    renderPickerDetail(null);
    renderPickerFilters();
    renderPickerList();
    els.pickerModal.classList.add('is-open');
    els.pickerModal.setAttribute('aria-hidden', 'false');
    syncModalBodyClass();
    setTimeout(() => els.pickerSearch.focus(), 30);
  }

  function closePicker() {
    els.pickerModal.classList.remove('is-open');
    els.pickerModal.setAttribute('aria-hidden', 'true');
    syncModalBodyClass();
    if (els.pickerBoostFilters) els.pickerBoostFilters.hidden = true;
    if (els.pickerArtifactFilters) els.pickerArtifactFilters.hidden = true;
    state.picker.kind = null;
    state.picker.slotIndex = null;
    state.picker.selectedId = null;
    state.picker.boostStat = '';
    state.picker.boostPurpose = '';
    state.picker.artifactPos = [];
    state.picker.artifactNeg = [];
    state.picker.openStatMenu = null;
  }

  function getPickerItems() {
    const kind = state.picker.kind;
    if (kind === 'container') return state.catalog.containers;
    if (kind === 'armor') return state.catalog.armor;
    if (kind === 'artifact') return (state.catalog.artifacts || []).filter((it) => !!it.category);
    if (kind === 'boost') return state.catalog.boosts || [];
    return [];
  }

  function renderPickerFilters() {
    const kind = state.picker.kind;
    const mk = (value, label) => `<button type="button" class="picker-filter ${state.picker.filter === value ? 'is-active' : ''}" data-filter="${escapeHtml(value)}">${escapeHtml(label)}</button>`;
    if (kind === 'boost') {
      const favCount = state.buffFavorites ? state.buffFavorites.size : 0;
      let html = mk('all', 'Все усиления') + mk('favorites', favCount ? `Избранные (${favCount})` : 'Избранные');
      if (state.picker.boostStat || state.picker.boostPurpose) {
        html += '<button type="button" class="picker-filter picker-filter--reset" data-boost-reset="1">Сбросить фильтры</button>';
      }
      els.pickerFilters.innerHTML = html;
      return;
    }
    let html = mk('all', 'Все');
    if (kind === 'container') {
      html += mk('containers', 'Контейнеры');
      html += mk('backpacks', 'Рюкзаки');
    } else if (kind === 'armor') {
      html += mk('clothes', 'Одежда');
      html += mk('combat', 'Боевые');
      html += mk('combined', 'Комбинированные');
      html += mk('scientist', 'Научные');
    } else if (kind === 'artifact') {
      html += mk('biochemical', 'Био');
      html += mk('electrophysical', 'Электро');
      html += mk('gravity', 'Грави');
      html += mk('thermal', 'Термо');
      html += mk('other_arts', 'Прочие');
      if ((state.picker.artifactPos && state.picker.artifactPos.length) || (state.picker.artifactNeg && state.picker.artifactNeg.length)) {
        html += '<button type="button" class="picker-filter picker-filter--reset" data-artifact-reset="1">Сбросить свойства</button>';
      }
    }
    els.pickerFilters.innerHTML = html;
  }

  function renderPickerList() {
    const kind = state.picker.kind;
    const q = (els.pickerSearch.value || '').trim().toLowerCase();
    const filter = state.picker.filter;
    let items = getPickerItems();
    if (kind === 'boost') {
      if (filter === 'favorites') items = items.filter((it) => state.buffFavorites.has(it.id));
      if (state.picker.boostStat) items = items.filter((it) => (it.stats || []).some((st) => st.key === state.picker.boostStat && st.isPositive));
      if (state.picker.boostPurpose) items = items.filter((it) => it.purposeKey === state.picker.boostPurpose);
    } else if (filter && filter !== 'all') {
      items = items.filter((it) => it.category === filter);
    }
    if (kind === 'artifact') {
      const posSel = state.picker.artifactPos || [];
      const negSel = state.picker.artifactNeg || [];
      if (posSel.length || negSel.length) {
        items = items.filter((it) => {
          const sets = getArtifactStatSets(it);
          return posSel.every((k) => sets.pos.has(k)) && negSel.every((k) => sets.neg.has(k));
        });
      }
      const byName = (a, b) => RU_COLLATOR.compare(a.name || '', b.name || '') || String(a.id || '').localeCompare(String(b.id || ''));
      const firstPos = posSel[0];
      // Лучшие сверху: сортируем по убыванию максимального значения
      // первого выбранного положительного свойства.
      // Артефакты без этого свойства остаются в конце списка.
      items = items.slice().sort((a, b) => {
        if (firstPos) {
          const va = getArtifactStatSortValue(a, firstPos);
          const vb = getArtifactStatSortValue(b, firstPos);
          if (va !== null && vb !== null && va !== vb) return vb - va;
          if (va !== null && vb === null) return -1;
          if (va === null && vb !== null) return 1;
        }
        return byName(a, b);
      });
    }
    if (q) {
      items = items.filter((it) => (it.name || '').toLowerCase().includes(q) || (it.id || '').toLowerCase().includes(q));
    }
    if (!items.length) {
      els.pickerList.innerHTML = '<div class="picker-empty">Ничего не найдено.</div>';
      if (kind === 'artifact' || kind === 'boost') renderPickerDetail(null);
      return;
    }
    const limited = items.slice(0, 300);
    els.pickerList.innerHTML = limited.map((it) => {
      const name = it.name || it.id;
      const selected = (kind === 'artifact' || kind === 'boost') && state.picker.selectedId === it.id;
      if (kind === 'boost') {
        const icon = boostIconUrl(it);
        const rColor = rankColor(it.color);
        const subParts = [boostCategoryLabel(it), boostPurposeLabel(it)].filter(Boolean);
        const fav = state.buffFavorites.has(it.id);
        return `
          <button type="button" class="picker-item ${selected ? 'is-selected' : ''}" data-pick-id="${escapeHtml(it.id)}" data-pick-kind="boost">
            <span class="picker-item__icon" style="--rank-color:${escapeHtml(rColor)}; border-color:${escapeHtml(rColor)}88; box-shadow:0 0 0 1px ${escapeHtml(rColor)}55;">
              ${icon ? `<img src="${escapeHtml(icon)}" alt="" loading="lazy" />` : '<span class="build-empty-icon">?</span>'}
            </span>
            <span class="picker-item__body">
              <span class="picker-item__name" style="color:${escapeHtml(rColor)}">${escapeHtml(name)}${fav ? ' <span class="picker-item__fav" title="В избранном">★</span>' : ''}</span>
              <span class="picker-item__sub">${escapeHtml(subParts.join(' · '))}</span>
            </span>
            <span class="picker-item__rank" style="color:${escapeHtml(rColor)}">${escapeHtml(shortRank(it.color))}</span>
          </button>`;
      }
      const icon = iconUrl(it.icon);
      const rColor = rankColor(it.color);
      const sub = kind === 'artifact' ? (ART_CATEGORY_LABELS[it.category] || it.category || '')
        : (kind === 'container' ? (it.category === 'backpacks' ? 'Рюкзак' : 'Контейнер') : ({ combat: 'Боевой', combined: 'Комбинированный', scientist: 'Научный', clothes: 'Одежда' }[it.category] || ''));
      return `
        <button type="button" class="picker-item ${selected ? 'is-selected' : ''}" data-pick-id="${escapeHtml(it.id)}" data-pick-kind="${escapeHtml(kind)}">
          <span class="picker-item__icon" style="--rank-color:${escapeHtml(rColor)}; border-color:${escapeHtml(rColor)}88; box-shadow:0 0 0 1px ${escapeHtml(rColor)}55;">
            ${icon ? `<img src="${escapeHtml(icon)}" alt="" loading="lazy" />` : '<span class="build-empty-icon">?</span>'}
          </span>
          <span class="picker-item__body">
            <span class="picker-item__name" style="color:${escapeHtml(rColor)}">${escapeHtml(name)}</span>
            <span class="picker-item__sub">${escapeHtml(sub)}</span>
          </span>
          <span class="picker-item__rank" style="color:${escapeHtml(rColor)}">${escapeHtml(shortRank(it.color))}</span>
        </button>`;
    }).join('') + (items.length > limited.length ? `<div class="picker-empty">Показаны первые ${limited.length} из ${items.length}. Уточните поиск.</div>` : '');
  }

  function formatPrimaryStat(stat) {
    if (stat.formatted) return stat.formatted;
    const min = Number(stat.min);
    const max = Number(stat.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return '—';
    const fmt = (v) => {
      const a = Math.abs(v);
      const s = (a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(1) : a.toFixed(2)).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
      return (v < 0 ? '-' : '') + s;
    };
    if (Math.abs(min - max) < 0.0001) return fmt(max);
    return fmt(min) + ' … ' + fmt(max);
  }

  function formatSecondaryStat(stat) {
    const min = Number(stat.min);
    const max = Number(stat.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return '—';
    const unit = stat.isPercent ? '%' : '';
    const fmt = (v) => {
      const a = Math.abs(v);
      const s = (a >= 100 ? a.toFixed(0) : a >= 10 ? (Number.isInteger(a) ? String(a) : a.toFixed(1)) : a.toFixed(2)).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
      const sign = v > 0 ? '+' : (v < 0 ? '-' : '');
      return sign + s + unit;
    };
    if (Math.abs(min - max) < 0.0001) return fmt(max);
    // show as range
    const fmtNoSign = (v) => {
      const a = Math.abs(v);
      const s = (a >= 100 ? a.toFixed(0) : a >= 10 ? (Number.isInteger(a) ? String(a) : a.toFixed(1)) : a.toFixed(2)).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
      return (v < 0 ? '-' : '') + s;
    };
    const sign = (min > 0 || max > 0) ? '+' : '';
    return sign + fmtNoSign(min) + ' … ' + fmtNoSign(max) + unit;
  }

  function renderBoostPickerDetail(item) {
    if (!item) {
      els.pickerDetail.innerHTML = '<div class="picker-detail-empty">Выберите усилитель слева</div>';
      els.pickerSelectBtn.disabled = true;
      return;
    }
    const rColor = rankColor(item.color);
    const icon = boostIconUrl(item);
    const cat = boostCategoryLabel(item);
    const rank = item.color && item.color !== 'DEFAULT' ? rankLabel(item.color) : '';
    const purpose = boostPurposeLabel(item);
    const fav = state.buffFavorites.has(item.id);
    const already = (state.boosts || []).some((b) => b.id === item.id);
    const conflict = item.purposeKey
      ? (state.boosts || []).find((b) => b.purposeKey === item.purposeKey && b.id !== item.id)
      : null;
    const metaRows = [];
    if (item.durationText) {
      metaRows.push(`<div class="buff-detail__meta-row"><span>Время действия</span><span>${escapeHtml(item.durationText)}</span></div>`);
    }
    if (purpose) {
      metaRows.push(`<div class="buff-detail__meta-row"><span>Назначение</span><span>${escapeHtml(purpose)}</span></div>`);
    }
    const statRows = (item.stats || []).map((st) => {
      const cls = st.isPositive ? 'is-pos' : 'is-neg';
      return `<div class="picker-detail-stat"><span class="picker-detail-stat__label">${escapeHtml(buffStatLabel(st))}</span><span class="picker-detail-stat__value ${cls}">${escapeHtml(formatBuffStatValue(st))}</span></div>`;
    });
    const statsHtml = statRows.length
      ? `<div class="picker-detail-stats">${statRows.join('')}</div>`
      : '<div class="picker-detail-empty">Нет характеристик</div>';
    els.pickerDetail.innerHTML = `
      <div class="picker-detail buff-detail">
        <div class="picker-detail__top">
          <div class="picker-detail__icon" style="--rank-color:${escapeHtml(rColor)}; border-color:${escapeHtml(rColor)}99; background:${escapeHtml(rColor)}14;">
            ${icon ? `<img src="${escapeHtml(icon)}" alt="" />` : '<span class="build-empty-icon">?</span>'}
          </div>
          <div class="picker-detail__meta">
            <div class="picker-detail__name" style="color:${escapeHtml(rColor)}">${escapeHtml(item.name || item.id)}</div>
            <div class="picker-detail__sub">${escapeHtml([cat, rank].filter(Boolean).join(' · ') || 'Без ранга')}</div>
          </div>
        </div>
        ${metaRows.length ? `<div class="buff-detail__meta">${metaRows.join('')}</div>` : ''}
        ${conflict ? `<div class="buff-conflict">Заменяет выбранное усиление: <strong>${escapeHtml(conflict.name)}</strong></div>` : ''}
        ${already && !conflict ? '<div class="buff-conflict buff-conflict--info">Уже добавлено в сборку.</div>' : ''}
        <div class="buff-detail__actions">
          <button type="button" class="buff-fav-btn ${fav ? 'is-active' : ''}" data-boost-fav="${escapeHtml(item.id)}">${fav ? '★ В избранном' : '☆ В избранное'}</button>
          ${already ? `<button type="button" class="buff-remove-btn" data-boost-unselect="${escapeHtml(item.id)}">Убрать из сборки</button>` : ''}
        </div>
        <div class="picker-detail__section-title">Характеристики</div>
        ${statsHtml}
      </div>`;
    els.pickerSelectBtn.disabled = false;
  }

  function renderPickerDetail(item) {
    if (!els.pickerDetail) return;
    if (state.picker.kind === 'boost') {
      renderBoostPickerDetail(item);
      return;
    }
    if (state.picker.kind !== 'artifact') {
      els.pickerDetail.innerHTML = '<div class="picker-detail-empty">Выберите предмет слева</div>';
      return;
    }
    if (!item) {
      els.pickerDetail.innerHTML = '<div class="picker-detail-empty">Выберите артефакт слева</div>';
      els.pickerSelectBtn.disabled = true;
      return;
    }
    const rColor = rankColor(item.color);
    const icon = iconUrl(item.icon);
    const cat = ART_CATEGORY_LABELS[item.category] || item.category || '';
    let statsHtml = '';
    if (item._detail) {
      const detail = item._detail;
      const primary = extractArtifactPrimary(detail);
      const secondary = extractArtifactSecondary(detail);
      const rows = [];
      for (const st of primary) {
        const val = formatPrimaryStat(st);
        const cls = st.isPositive === false ? 'is-neg' : 'is-pos';
        rows.push(`<div class="picker-detail-stat"><span class="picker-detail-stat__label">${escapeHtml(st.name)}</span><span class="picker-detail-stat__value ${cls}">${escapeHtml(val)}</span></div>`);
      }
      for (const st of secondary) {
        const val = formatSecondaryStat(st);
        const cls = st.isPositive ? 'is-pos' : 'is-neg';
        rows.push(`<div class="picker-detail-stat"><span class="picker-detail-stat__label">${escapeHtml(st.name)}</span><span class="picker-detail-stat__value ${cls}">${escapeHtml(val)}</span></div>`);
      }
      statsHtml = rows.length ? `<div class="picker-detail-stats">${rows.join('')}</div>` : '<div class="picker-detail-empty">Нет данных по характеристикам</div>';
    } else {
      statsHtml = '<div class="picker-detail-empty">Загрузка характеристик...</div>';
    }
    els.pickerDetail.innerHTML = `
      <div class="picker-detail">
        <div class="picker-detail__top">
          <div class="picker-detail__icon" style="--rank-color:${escapeHtml(rColor)}; border-color:${escapeHtml(rColor)}88;">
            ${icon ? `<img src="${escapeHtml(icon)}" alt="" />` : '<span class="build-empty-icon">?</span>'}
          </div>
          <div class="picker-detail__meta">
            <div class="picker-detail__name" style="color:${escapeHtml(rColor)}">${escapeHtml(item.name || item.id)}</div>
            <div class="picker-detail__sub">${escapeHtml(cat)}${cat && rankLabel(item.color) ? ' · ' : ''}${escapeHtml(rankLabel(item.color))}</div>
          </div>
        </div>
        <div class="picker-detail__section-title">Характеристики</div>
        ${statsHtml}
      </div>`;
    els.pickerSelectBtn.disabled = false;
  }

  async function selectPickerItem(id) {
    const kind = state.picker.kind;
    const item = getPickerItems().find((x) => x.id === id);
    if (!item) return;
    state.picker.selectedId = id;
    renderPickerList();
    if (kind === 'boost') {
      renderPickerDetail(item);
    } else if (kind === 'artifact') {
      // show loading detail then fetch
      renderPickerDetail(item);
      try {
        if (!item._detail) {
          const detail = await fetchJson(dataUrl(item.data));
          item._detail = detail;
        }
        // only render if still selected
        if (state.picker.selectedId === id) renderPickerDetail(item);
      } catch (e) {
        if (state.picker.selectedId === id) {
          els.pickerDetail.innerHTML = '<div class="picker-detail-empty">Не удалось загрузить характеристики</div>';
          els.pickerSelectBtn.disabled = false;
        }
      }
    }
  }

  function shortRank(color) {
    const m = { DEFAULT:'—', RANK_NEWBIE:'I', RANK_STALKER:'II', RANK_VETERAN:'III', RANK_MASTER:'IV', RANK_LEGEND:'V' };
    return m[color] || '';
  }

  async function pickItem(id) {
    const kind = state.picker.kind;
    const slotIndex = state.picker.slotIndex;
    const item = getPickerItems().find((x) => x.id === id);
    if (!item) return;
    closePicker();
    try {
      if (kind === 'container') {
        const detail = await fetchJson(dataUrl(item.data));
        const cap = getContainerCapacity(detail);
        const old = state.artifacts.slice();
        state.container = { item, detail };
        state.artifacts = Array.from({ length: cap }, (_, i) => old[i] || null);
        renderContainer();
      } else if (kind === 'armor') {
        const detail = await fetchJson(dataUrl(item.data));
        const prevLevel = state.armor ? state.armor.level : 0;
        state.armor = { item, detail, variantDetail: null, level: clamp(prevLevel, 0, 15) };
        if (state.armor.level > 0) {
          await applyArmorLevel(state.armor.level);
        } else {
          renderArmor();
        }
      } else if (kind === 'artifact') {
        if (slotIndex == null) return;
        const detail = await fetchJson(dataUrl(item.data));
        const slot = { item, detail, variantDetail: null, level: 0, quality: 100 };
        state.artifacts[slotIndex] = slot;
        renderArtifactSlots();
        renderContainer(); // update count
        renderTotals();
      } else if (kind === 'boost') {
        if (item.purposeKey) {
          state.boosts = (state.boosts || []).filter((b) => b.purposeKey !== item.purposeKey);
        }
        if (!state.boosts.some((b) => b.id === item.id)) state.boosts.push(item);
        renderBoosts();
        renderTotals();
      }
      saveState();
    } catch (err) {
      console.error('pickItem error', err);
      alert('Не удалось загрузить данные предмета. Проверьте подключение к интернету.');
    }
  }

  async function applyArmorLevel(level) {
    if (!state.armor) return;
    const lvl = clamp(Number(level) || 0, 0, 15);
    state.armor.level = lvl;
    try {
      if (lvl > 0) {
        state.armor.variantDetail = await fetchJson(variantDataUrl(state.armor.item.data, lvl));
      } else {
        state.armor.variantDetail = null;
      }
    } catch (err) {
      console.warn('armor variant load failed', err);
      state.armor.variantDetail = null; // fallback to base
    }
    renderArmor();
    saveState();
  }

  function updateArtifactQualityVisual(index, quality) {
    const row = els.artifactSlots.querySelector(`.artifact-row[data-drop-slot="${index}"]`);
    if (!row) return;
    const artRarity = rarityByQuality(quality);
    const color = artRarity.color;
    row.style.setProperty('--art-rarity', color);
    const nameEl = row.querySelector('.artifact-row__name');
    if (nameEl) nameEl.style.color = color;
    const iconBtn = row.querySelector('.artifact-row__iconbtn');
    if (iconBtn) {
      iconBtn.style.borderColor = color;
      iconBtn.style.boxShadow = `0 0 0 1px ${color}55`;
    }
    const dot = row.querySelector('.artifact-row__rarity-dot');
    if (dot) dot.style.background = color;
    const metaText = row.querySelector('.artifact-row__meta-text');
    if (metaText) metaText.textContent = `Кач. ${formatQualityValue(quality)}%`;
    row.querySelectorAll('.artifact-quality-chip').forEach((chip) => {
      const active = Number(chip.textContent.trim()) === quality;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const input = row.querySelector('.artifact-quality-input');
    if (input && document.activeElement !== input) input.value = formatQualityValue(quality);
  }

  function applyArtifactQuality(index, quality, opts) {
    const slot = state.artifacts[index];
    if (!slot) return;
    const current = normalizeQuality(slot.quality, 100);
    const next = normalizeQuality(quality, current);
    slot.quality = next;
    if (opts && opts.rerender === false) {
      updateArtifactQualityVisual(index, next);
      renderTotals();
    } else {
      renderArtifactSlots();
      renderTotals();
    }
  }

  async function applyArtifactLevel(index, level) {
    const slot = state.artifacts[index];
    if (!slot) return;
    const lvl = clamp(Number(level) || 0, 0, 15);
    slot.level = lvl;
    try {
      if (lvl > 0) {
        slot.variantDetail = await fetchJson(variantDataUrl(slot.item.data, lvl));
      } else {
        slot.variantDetail = null;
      }
    } catch (err) {
      console.warn('artifact variant load failed', err);
      slot.variantDetail = null;
    }
    renderArtifactSlots();
    renderTotals();
    saveState();
  }


  function renderBuffSlot(purposeKey, placeholderIcon, label, buff, isExtra) {
    if (buff) {
      const color = rankColor(buff.color);
      const icon = boostIconUrl(buff);
      const inner = icon
        ? `<img src="${escapeHtml(icon)}" alt="" loading="lazy" draggable="false" />`
        : `<svg class="buff-slot__icon" viewBox="0 0 36 36" aria-hidden="true"><use href="#${escapeHtml(placeholderIcon)}"></use></svg>`;
      return `<div class="buff-slot-wrap" data-buff-wrap="${escapeHtml(buff.id)}">
        <button type="button" class="buff-slot buff-slot--filled${isExtra ? ' buff-slot--extra' : ''}" data-boost-slot="${escapeHtml(purposeKey || '')}" data-buff-id="${escapeHtml(buff.id)}" style="--buff-color:${escapeHtml(color)}; background:${escapeHtml(color)}0d; border-color:${escapeHtml(color)}99;" aria-label="${escapeHtml(buff.name)} — ${escapeHtml(label)}">${inner}</button>
      </div>`;
    }
    return `<div class="buff-slot-wrap">
      <button type="button" class="buff-slot buff-slot--empty" data-boost-slot="${escapeHtml(purposeKey)}" data-boost-empty="1" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">
        <svg class="buff-slot__icon" viewBox="0 0 36 36" aria-hidden="true"><use href="#${escapeHtml(placeholderIcon)}"></use></svg>
      </button>
    </div>`;
  }

  function renderBoosts() {
    const list = state.boosts || [];
    const enabled = state.boostsEnabled !== false;
    els.boostsCountBadge.textContent = String(list.length);
    if (els.boostBlock) els.boostBlock.classList.toggle('is-disabled', !enabled && list.length > 0);
    if (els.boostToggleBtn) {
      els.boostToggleBtn.classList.toggle('is-off', !enabled);
      els.boostToggleBtn.title = enabled ? 'Отключить учёт усилений' : 'Включить учёт усилений';
      els.boostToggleBtn.setAttribute('aria-label', els.boostToggleBtn.title);
      els.boostToggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    }
    if (els.boostClearBtn) els.boostClearBtn.disabled = list.length === 0;
    const slotHtml = BOOST_PURPOSE_SLOTS.map((slot) => {
      const buff = list.find((b) => b.purposeKey === slot.key) || null;
      return renderBuffSlot(slot.key, slot.icon, slot.label, buff, false);
    }).join('');
    const extras = list.filter((b) => !BOOST_PURPOSE_SLOTS.some((s) => s.key === b.purposeKey));
    const extrasHtml = extras.map((b) => renderBuffSlot(b.purposeKey || '', 'plus-fill', boostPurposeLabel(b) || b.name, b, true)).join('');
    els.boostSlots.innerHTML = slotHtml + extrasHtml;
    if (els.boostHint) {
      els.boostHint.textContent = enabled
        ? 'Нажмите на слот, чтобы выбрать или заменить усилитель. Характеристики усилителей прибавляются к итогам без учёта качества и заточки.'
        : 'Учёт усилений отключён — выбранные усилители не влияют на итоги. Нажмите на значок глаза, чтобы включить их снова.';
    }
  }

  function renderBuffTipContent(buff) {
    const color = rankColor(buff.color);
    const meta = [];
    if (buff.durationText) meta.push(`<li><span>Время действия</span><span>${escapeHtml(buff.durationText)}</span></li>`);
    const pl = boostPurposeLabel(buff);
    if (pl) meta.push(`<li><span>Назначение</span><span>${escapeHtml(pl)}</span></li>`);
    const stats = (buff.stats || []).map((st) => {
      const c = st.isPositive ? '#53C353' : '#C15252';
      return `<li class="buff-tip__stat" style="color:${c}"><span class="buff-tip__k">${escapeHtml(buffStatLabel(st))}</span><span class="buff-tip__v">${escapeHtml(formatBuffStatValue(st))}</span></li>`;
    }).join('');
    return `
      <div class="buff-tip__head">
        <span class="buff-tip__name" style="color:${escapeHtml(color)}">${escapeHtml(buff.name)}</span>
        <span class="buff-tip__actions">
          <button type="button" class="buff-tip__act" data-boost-replace="${escapeHtml(buff.purposeKey || '')}" data-buff-id="${escapeHtml(buff.id)}" title="Заменить" aria-label="Заменить усилитель">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/></svg>
          </button>
          <button type="button" class="buff-tip__act buff-tip__act--danger" data-boost-remove="${escapeHtml(buff.id)}" title="Убрать" aria-label="Убрать усилитель">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>
          </button>
        </span>
      </div>
      ${meta.length ? `<ul class="buff-tip__meta">${meta.join('')}</ul>` : ''}
      ${stats ? `<ul class="buff-tip__stats">${stats}</ul>` : '<div class="buff-tip__nostats">Нет характеристик</div>'}`;
  }

  let buffTipHideTimer = null;
  function positionBuffTip(wrap) {
    const tip = els.buffTip;
    if (!tip || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    tip.style.visibility = 'hidden';
    tip.style.display = 'block';
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let left = rect.left;
    if (left + tw > window.innerWidth - 8) left = window.innerWidth - 8 - tw;
    if (left < 8) left = 8;
    let top = rect.bottom + 8;
    if (top + th > window.innerHeight - 8) top = Math.max(8, rect.top - th - 8);
    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
    tip.style.visibility = 'visible';
  }
  function showBuffTip(wrap) {
    if (!wrap || !els.buffTip) return;
    const id = wrap.getAttribute('data-buff-wrap');
    const buff = (state.boosts || []).find((b) => b.id === id);
    if (!buff) return;
    if (buffTipHideTimer) { clearTimeout(buffTipHideTimer); buffTipHideTimer = null; }
    els.buffTip.innerHTML = renderBuffTipContent(buff);
    els.buffTip.classList.add('is-open');
    els.buffTip.setAttribute('aria-hidden', 'false');
    positionBuffTip(wrap);
  }
  function hideBuffTip(immediate) {
    const tip = els.buffTip;
    if (!tip) return;
    const doHide = () => {
      tip.classList.remove('is-open');
      tip.style.display = 'none';
      tip.setAttribute('aria-hidden', 'true');
    };
    if (buffTipHideTimer) { clearTimeout(buffTipHideTimer); buffTipHideTimer = null; }
    if (immediate) doHide();
    else buffTipHideTimer = setTimeout(doHide, 160);
  }
  function removeBoostById(id) {
    const before = (state.boosts || []).length;
    state.boosts = (state.boosts || []).filter((b) => b.id !== id);
    if (state.boosts.length === before) return false;
    renderBoosts();
    renderTotals();
    return true;
  }

  function syncModalBodyClass() {
    const anyOpen = !!document.querySelector('.picker-modal.is-open');
    document.body.classList.toggle('modal-open', anyOpen);
  }

  let confirmAction = null;
  function openConfirm(opts) {
    if (!els.confirmModal) return;
    els.confirmTitle.textContent = opts.title || 'Подтверждение';
    els.confirmBody.textContent = opts.body || '';
    els.confirmOk.textContent = opts.confirmText || 'Подтвердить';
    confirmAction = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
    els.confirmModal.classList.add('is-open');
    els.confirmModal.setAttribute('aria-hidden', 'false');
    syncModalBodyClass();
  }
  function closeConfirm() {
    if (!els.confirmModal) return;
    els.confirmModal.classList.remove('is-open');
    els.confirmModal.setAttribute('aria-hidden', 'true');
    confirmAction = null;
    syncModalBodyClass();
  }

  function loadBuffFavorites() {
    try {
      const raw = localStorage.getItem(BOOST_FAVORITES_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      state.buffFavorites = new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (_) {
      state.buffFavorites = new Set();
    }
  }
  function saveBuffFavorites() {
    try {
      localStorage.setItem(BOOST_FAVORITES_KEY, JSON.stringify(Array.from(state.buffFavorites)));
    } catch (_) {}
  }
  function toggleBuffFavorite(id) {
    if (state.buffFavorites.has(id)) state.buffFavorites.delete(id);
    else state.buffFavorites.add(id);
    saveBuffFavorites();
    if (state.picker.kind === 'boost') {
      const selected = getPickerItems().find((x) => x.id === state.picker.selectedId);
      renderPickerFilters();
      renderPickerList();
      if (selected) renderBoostPickerDetail(selected);
    }
  }

  function loadBoostPresets() {
    try {
      const raw = localStorage.getItem(BOOST_PRESETS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      state.boostPresets = Array.isArray(arr)
        ? arr.filter((p) => p && Array.isArray(p.ids)).map((p) => ({ id: String(p.id || Date.now() + Math.random()), name: String(p.name || 'Пресет'), ids: p.ids.map(String) }))
        : [];
    } catch (_) {
      state.boostPresets = [];
    }
  }
  function saveBoostPresets() {
    try { localStorage.setItem(BOOST_PRESETS_KEY, JSON.stringify(state.boostPresets)); } catch (_) {}
  }
  function resolvePresetItems(preset) {
    const byId = new Map((state.catalog.boosts || []).map((b) => [b.id, b]));
    const seen = new Set();
    const out = [];
    for (const id of (preset && preset.ids) || []) {
      const b = byId.get(id);
      if (b && !seen.has(b.id)) { seen.add(b.id); out.push(b); }
    }
    return out;
  }
  function renderPresetsList() {
    if (!els.presetsList) return;
    if (els.presetsSave) els.presetsSave.disabled = !(state.boosts && state.boosts.length);
    const presets = state.boostPresets || [];
    if (!presets.length) {
      els.presetsList.innerHTML = '<div class="build-empty-note">Пресетов пока нет. Выберите усилители в сборке и сохраните набор.</div>';
      return;
    }
    els.presetsList.innerHTML = presets.map((preset) => {
      const items = resolvePresetItems(preset);
      const agg = new Map();
      for (const b of items) {
        for (const st of (b.stats || [])) {
          const prev = agg.get(st.key) || { key: st.key, label: buffStatLabel(st), isPercent: !!st.isPercent, value: 0 };
          prev.value += Number(st.value) || 0;
          prev.isPercent = prev.isPercent || !!st.isPercent;
          agg.set(st.key, { ...prev });
        }
      }
      const statRows = Array.from(agg.values()).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
      const statsHtml = statRows.length
        ? statRows.slice(0, 6).map((st) => {
          const pos = CAN_BE_POSITIVE_AND_NEGATIVE_STAT_KEYS.has(st.key) ? st.value <= 0 : st.value >= 0;
          const sign = st.value > 0 ? '+' : '';
          return `<span class="boost-preset__stat" style="color:${pos ? '#7fd79a' : '#ff8f8f'}">${escapeHtml(st.label)} ${escapeHtml(sign + formatNum(st.value, 2) + (st.isPercent ? '%' : ''))}</span>`;
        }).join('') + (statRows.length > 6 ? `<span class="boost-preset__more">+ ещё ${statRows.length - 6}</span>` : '')
        : '<span class="boost-preset__more">Без характеристик</span>';
      const icons = items.map((b) => {
        const c = rankColor(b.color);
        const icon = boostIconUrl(b);
        return `<span class="boost-preset__icon" style="border-color:${escapeHtml(c)}99; background:${escapeHtml(c)}14;">${icon ? `<img src="${escapeHtml(icon)}" alt="" loading="lazy" />` : ''}</span>`;
      }).join('');
      return `<div class="boost-preset" data-preset-id="${escapeHtml(preset.id)}">
        <div class="boost-preset__head">
          <span class="boost-preset__name">${escapeHtml(preset.name)}</span>
          <span class="boost-preset__actions">
            <button type="button" class="btn btn-secondary btn-sm" data-preset-apply="${escapeHtml(preset.id)}" ${items.length ? '' : 'disabled'}>Применить</button>
            <button type="button" class="btn btn-ghost btn-sm" data-preset-delete="${escapeHtml(preset.id)}">Удалить</button>
          </span>
        </div>
        <div class="boost-preset__icons">${icons || '<span class="boost-preset__more">Пустой набор</span>'}</div>
        <div class="boost-preset__stats">${statsHtml}</div>
      </div>`;
    }).join('');
  }
  function openPresetsModal() {
    if (!els.presetsModal) return;
    if (els.presetsName) els.presetsName.value = '';
    renderPresetsList();
    els.presetsModal.classList.add('is-open');
    els.presetsModal.setAttribute('aria-hidden', 'false');
    syncModalBodyClass();
  }
  function closePresetsModal() {
    if (!els.presetsModal) return;
    els.presetsModal.classList.remove('is-open');
    els.presetsModal.setAttribute('aria-hidden', 'true');
    syncModalBodyClass();
  }

  // ---------- Events ----------
  function bindEvents() {
    els.containerPickBtn.addEventListener('click', () => openPicker('container'));
    els.containerVisual.addEventListener('click', () => openPicker('container'));
    els.containerClearBtn.addEventListener('click', () => {
      state.container = null;
      state.artifacts = [];
      renderContainer();
    });

    els.armorPickBtn.addEventListener('click', () => openPicker('armor'));
    els.armorVisual.addEventListener('click', () => openPicker('armor'));
    els.armorClearBtn.addEventListener('click', () => { state.armor = null; renderArmor(); });

    els.armorLevelMinus.addEventListener('click', () => { if (state.armor) applyArmorLevel((state.armor.level || 0) - 1); });
    els.armorLevelPlus.addEventListener('click', () => { if (state.armor) applyArmorLevel((state.armor.level || 0) + 1); });
    els.armorLevelInput.addEventListener('change', () => { if (state.armor) applyArmorLevel(els.armorLevelInput.value); });
    els.armorQuickLevels.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-level]');
      if (!btn || !state.armor) return;
      applyArmorLevel(Number(btn.getAttribute('data-level')));
    });

    els.buildClearBtn.addEventListener('click', () => {
      state.container = null;
      state.armor = null;
      state.artifacts = [];
      state.boosts = [];
      renderContainer();
      renderArmor();
      renderBoosts();
    });

    if (els.boostAddBtn) els.boostAddBtn.addEventListener('click', () => openPicker('boost', ''));
    if (els.boostToggleBtn) els.boostToggleBtn.addEventListener('click', () => {
      state.boostsEnabled = state.boostsEnabled === false;
      renderBoosts();
      renderTotals();
    });
    if (els.boostPresetsBtn) els.boostPresetsBtn.addEventListener('click', openPresetsModal);
    if (els.boostClearBtn) els.boostClearBtn.addEventListener('click', () => {
      if (!state.boosts || !state.boosts.length) return;
      openConfirm({
        title: 'Очистить усиления?',
        body: 'Все выбранные усилители будут убраны из сборки. Это действие нельзя отменить.',
        confirmText: 'Очистить',
        onConfirm: () => { state.boosts = []; renderBoosts(); renderTotals(); },
      });
    });
    if (els.boostSlots) {
      els.boostSlots.addEventListener('click', (e) => {
        const slot = e.target.closest('.buff-slot');
        if (!slot) return;
        hideBuffTip(true);
        if (slot.classList.contains('buff-slot--filled')) {
          const buff = (state.boosts || []).find((b) => b.id === slot.getAttribute('data-buff-id'));
          openPicker('boost', buff && buff.purposeKey ? buff.purposeKey : '');
        } else {
          openPicker('boost', slot.getAttribute('data-boost-slot') || '');
        }
      });
      els.boostSlots.addEventListener('mouseover', (e) => {
        const wrap = e.target.closest('.buff-slot-wrap[data-buff-wrap]');
        if (wrap) showBuffTip(wrap);
      });
      els.boostSlots.addEventListener('mouseout', (e) => {
        const wrap = e.target.closest('.buff-slot-wrap[data-buff-wrap]');
        if (!wrap) return;
        const to = e.relatedTarget;
        if (to && (wrap.contains(to) || (els.buffTip && els.buffTip.contains(to)))) return;
        hideBuffTip(false);
      });
      els.boostSlots.addEventListener('focusin', (e) => {
        const wrap = e.target.closest('.buff-slot-wrap[data-buff-wrap]');
        if (wrap) showBuffTip(wrap);
      });
      els.boostSlots.addEventListener('focusout', (e) => {
        const wrap = e.target.closest('.buff-slot-wrap[data-buff-wrap]');
        if (wrap) hideBuffTip(false);
      });
    }
    if (els.buffTip) {
      els.buffTip.addEventListener('mouseenter', () => {
        if (buffTipHideTimer) { clearTimeout(buffTipHideTimer); buffTipHideTimer = null; }
      });
      els.buffTip.addEventListener('mouseleave', () => hideBuffTip(false));
      els.buffTip.addEventListener('click', (e) => {
        const rm = e.target.closest('[data-boost-remove]');
        if (rm) {
          removeBoostById(rm.getAttribute('data-boost-remove'));
          hideBuffTip(true);
          return;
        }
        const rep = e.target.closest('[data-boost-replace]');
        if (rep) {
          const bid = rep.getAttribute('data-buff-id');
          const buff = (state.boosts || []).find((b) => b.id === bid);
          hideBuffTip(true);
          openPicker('boost', buff && buff.purposeKey ? buff.purposeKey : '');
        }
      });
    }
    window.addEventListener('resize', () => hideBuffTip(true));
    window.addEventListener('scroll', () => hideBuffTip(true), true);

    if (els.confirmModal) {
      els.confirmModal.addEventListener('click', (e) => {
        if (e.target.closest('[data-confirm-cancel]')) closeConfirm();
      });
      if (els.confirmCancel) els.confirmCancel.addEventListener('click', closeConfirm);
      if (els.confirmClose) els.confirmClose.addEventListener('click', closeConfirm);
      if (els.confirmOk) els.confirmOk.addEventListener('click', () => {
        const action = confirmAction;
        closeConfirm();
        if (action) action();
      });
    }

    if (els.presetsModal) {
      els.presetsModal.addEventListener('click', (e) => {
        if (e.target.closest('[data-presets-close]')) closePresetsModal();
      });
      if (els.presetsClose) els.presetsClose.addEventListener('click', closePresetsModal);
      if (els.presetsSave) els.presetsSave.addEventListener('click', () => {
        const ids = (state.boosts || []).map((b) => b.id);
        if (!ids.length) return;
        const name = ((els.presetsName && els.presetsName.value) || '').trim() || ('Пресет ' + (state.boostPresets.length + 1));
        state.boostPresets.unshift({
          id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name: name.slice(0, 60),
          ids,
        });
        saveBoostPresets();
        if (els.presetsName) els.presetsName.value = '';
        renderPresetsList();
      });
      if (els.presetsName) els.presetsName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && els.presetsSave) els.presetsSave.click();
      });
      if (els.presetsList) els.presetsList.addEventListener('click', (e) => {
        const applyBtn = e.target.closest('[data-preset-apply]');
        if (applyBtn) {
          const preset = state.boostPresets.find((p) => p.id === applyBtn.getAttribute('data-preset-apply'));
          if (preset) {
            state.boosts = resolvePresetItems(preset);
            renderBoosts();
            renderTotals();
            closePresetsModal();
          }
          return;
        }
        const delBtn = e.target.closest('[data-preset-delete]');
        if (delBtn) {
          const id = delBtn.getAttribute('data-preset-delete');
          state.boostPresets = state.boostPresets.filter((p) => p.id !== id);
          saveBoostPresets();
          renderPresetsList();
        }
      });
    }

    els.pickerClose.addEventListener('click', closePicker);
    els.pickerModal.addEventListener('click', (e) => {
      if (e.target && e.target.closest('[data-picker-close]')) { closePicker(); return; }
      const clickPath = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const insideStatFilter = clickPath.includes(els.pickerArtifactFilters) || (e.target && e.target.closest && e.target.closest('.picker-multiselect'));
      if (state.picker.openStatMenu && !insideStatFilter) {
        state.picker.openStatMenu = null;
        renderArtifactPropertyFilters();
      }
      const favBtn = e.target.closest('[data-boost-fav]');
      if (favBtn) {
        toggleBuffFavorite(favBtn.getAttribute('data-boost-fav'));
        return;
      }
      const unselectBtn = e.target.closest('[data-boost-unselect]');
      if (unselectBtn) {
        removeBoostById(unselectBtn.getAttribute('data-boost-unselect'));
        const selected = getPickerItems().find((x) => x.id === state.picker.selectedId);
        renderPickerFilters();
        renderPickerList();
        if (selected) renderBoostPickerDetail(selected);
        return;
      }
      const resetBtn = e.target.closest('[data-boost-reset]');
      if (resetBtn) {
        state.picker.boostStat = '';
        state.picker.boostPurpose = '';
        state.picker.filter = 'all';
        if (els.pickerSearch) els.pickerSearch.value = '';
        if (els.pickerBoostStat) els.pickerBoostStat.value = '';
        if (els.pickerBoostPurpose) els.pickerBoostPurpose.value = '';
        renderPickerFilters();
        renderPickerList();
        return;
      }
      const artResetBtn = e.target.closest('[data-artifact-reset]');
      if (artResetBtn) {
        state.picker.artifactPos = [];
        state.picker.artifactNeg = [];
        state.picker.openStatMenu = null;
        if (els.pickerArtifactFilters) {
          els.pickerArtifactFilters.querySelectorAll('[data-prop-search]').forEach((inp) => { inp.value = ''; });
        }
        renderArtifactPropertyFilters();
        renderPickerFilters();
        renderPickerList();
        return;
      }
      const filterBtn = e.target.closest('[data-filter]');
      if (filterBtn) {
        state.picker.filter = filterBtn.getAttribute('data-filter') || 'all';
        renderPickerFilters();
        renderPickerList();
        return;
      }
      const pickBtn = e.target.closest('[data-pick-id]');
      if (pickBtn) {
        const id = pickBtn.getAttribute('data-pick-id');
        if (state.picker.kind === 'artifact' || state.picker.kind === 'boost') {
          selectPickerItem(id);
        } else {
          pickItem(id);
        }
      }
    });
    if (els.pickerBoostStat) els.pickerBoostStat.addEventListener('change', () => {
      state.picker.boostStat = els.pickerBoostStat.value || '';
      renderPickerFilters();
      renderPickerList();
    });
    if (els.pickerBoostPurpose) els.pickerBoostPurpose.addEventListener('change', () => {
      state.picker.boostPurpose = els.pickerBoostPurpose.value || '';
      renderPickerFilters();
      renderPickerList();
    });
    if (els.pickerArtifactFilters) {
      els.pickerArtifactFilters.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-prop-trigger]');
        if (trigger) {
          const prop = trigger.getAttribute('data-prop-trigger');
          state.picker.openStatMenu = state.picker.openStatMenu === prop ? null : prop;
          renderArtifactPropertyFilters();
          if (state.picker.openStatMenu === prop) {
            const searchEl = els.pickerArtifactFilters.querySelector(`[data-prop-search="${prop}"]`);
            if (searchEl) setTimeout(() => searchEl.focus(), 0);
          }
          return;
        }
        const option = e.target.closest('[data-prop-option]');
        if (option) {
          const prop = option.getAttribute('data-prop-option');
          const value = option.getAttribute('data-prop-value');
          const selected = getArtifactPropSelected(prop).slice();
          const idx = selected.indexOf(value);
          if (idx >= 0) selected.splice(idx, 1); else selected.push(value);
          setArtifactPropSelected(prop, selected);
          renderArtifactPropertyFilters();
          renderPickerFilters();
          renderPickerList();
          const searchEl = els.pickerArtifactFilters.querySelector(`[data-prop-search="${prop}"]`);
          if (searchEl) searchEl.focus();
        }
      });
      els.pickerArtifactFilters.addEventListener('input', (e) => {
        if (e.target && e.target.matches('[data-prop-search]')) renderArtifactPropertyFilters();
      });
    }
    els.pickerSearch.addEventListener('input', renderPickerList);
    els.pickerSelectBtn.addEventListener('click', () => {
      if ((state.picker.kind === 'artifact' || state.picker.kind === 'boost') && state.picker.selectedId) {
        pickItem(state.picker.selectedId);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (els.confirmModal && els.confirmModal.classList.contains('is-open')) { closeConfirm(); return; }
      if (els.presetsModal && els.presetsModal.classList.contains('is-open')) { closePresetsModal(); return; }
      if (els.pickerModal.classList.contains('is-open')) {
        if (state.picker.openStatMenu) {
          state.picker.openStatMenu = null;
          renderArtifactPropertyFilters();
          return;
        }
        closePicker();
      }
    });

    els.artifactSlots.addEventListener('click', (e) => {
      const pick = e.target.closest('[data-action="pick-artifact"]');
      if (pick) {
        openPicker('artifact', Number(pick.getAttribute('data-index')));
        return;
      }
      const remove = e.target.closest('[data-action="remove-artifact"]');
      if (remove) {
        const idx = Number(remove.getAttribute('data-index'));
        if (state.artifacts[idx]) {
          state.artifacts[idx] = null;
          renderArtifactSlots();
          renderContainer();
          renderTotals();
        }
        return;
      }
      const rarityBtn = e.target.closest('[data-action="art-rarity-set"]');
      if (rarityBtn) {
        const idx = Number(rarityBtn.getAttribute('data-index'));
        const slot = state.artifacts[idx];
        if (slot) {
          const rar = rarityByKey(rarityBtn.getAttribute('data-rarity'));
          slot.quality = rar.quality;
          renderArtifactSlots();
          renderTotals();
        }
        return;
      }
      const qualityStepBtn = e.target.closest('[data-action="art-quality-step"]');
      if (qualityStepBtn) {
        const idx = Number(qualityStepBtn.getAttribute('data-index'));
        const delta = Number(qualityStepBtn.getAttribute('data-delta')) || 0;
        const slot = state.artifacts[idx];
        if (slot) {
          const current = normalizeQuality(slot.quality, 100);
          applyArtifactQuality(idx, Math.round((current + delta) * 100) / 100);
        }
        return;
      }
      const extraBtn = e.target.closest('[data-action="art-extra"]');
      if (extraBtn) {
        e.preventDefault();
        const idx = Number(extraBtn.getAttribute('data-index'));
        const key = extraBtn.getAttribute('data-key');
        const slot = state.artifacts[idx];
        if (slot) {
          const allExtras = getArtifactAdditionalStats(slot, state.artifactStats || {});
          const slots = activeAdditionalStatsCount(slot.level, slot.item);
          const currentKeys = getSelectedAdditionalStats(slot, allExtras, slots).map((s) => s.key);
          let nextKeys;
          if (currentKeys.indexOf(key) !== -1) nextKeys = currentKeys.filter((k) => k !== key);
          else if (currentKeys.length < slots) nextKeys = [...currentKeys, key];
          else nextKeys = currentKeys;
          slot.extraKeys = allExtras.filter((s) => nextKeys.indexOf(s.key) !== -1).map((s) => s.key);
          renderArtifactSlots();
          renderTotals();
          saveState();
        }
        return;
      }
      const levelBtn = e.target.closest('[data-action="art-level"]');
      if (levelBtn) {
        const idx = Number(levelBtn.getAttribute('data-index'));
        const delta = Number(levelBtn.getAttribute('data-delta'));
        const slot = state.artifacts[idx];
        if (slot) applyArtifactLevel(idx, (Number(slot.level) || 0) + delta);
        return;
      }
      const levelSetBtn = e.target.closest('[data-action="art-level-set"]');
      if (levelSetBtn) {
        const idx = Number(levelSetBtn.getAttribute('data-index'));
        const lvl = Number(levelSetBtn.getAttribute('data-level'));
        const slot = state.artifacts[idx];
        if (slot) applyArtifactLevel(idx, lvl);
        return;
      }
    });

    els.artifactSlots.addEventListener('toggle', (e) => {
      const det = e.target && e.target.closest ? e.target.closest('details.artifact-extras') : null;
      if (!det) return;
      const idx = Number(det.getAttribute('data-index'));
      state.openExtras = state.openExtras || {};
      state.openExtras[idx] = det.open;
    }, true);

    els.artifactSlots.addEventListener('change', (e) => {
      const qInput = e.target.closest('[data-action="art-quality-input"]');
      if (qInput) {
        const idx = Number(qInput.getAttribute('data-index'));
        const slot = state.artifacts[idx];
        if (slot) {
          const current = normalizeQuality(slot.quality, 100);
          const parsed = parseQualityInput(qInput.value);
          applyArtifactQuality(idx, Number.isFinite(parsed) ? parsed : current);
        }
        return;
      }
      const input = e.target.closest('[data-action="art-level-input"]');
      if (input) {
        const idx = Number(input.getAttribute('data-index'));
        if (state.artifacts[idx]) applyArtifactLevel(idx, input.value);
        return;
      }
    });

    els.artifactSlots.addEventListener('input', (e) => {
      const qInput = e.target.closest('[data-action="art-quality-input"]');
      if (!qInput) return;
      const idx = Number(qInput.getAttribute('data-index'));
      const slot = state.artifacts[idx];
      if (!slot) return;
      const raw = String(qInput.value || '').trim().replace(',', '.');
      if (!/^\d+(?:\.\d{0,2})?$/.test(raw)) return;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed > 190) return;
      applyArtifactQuality(idx, parsed, { rerender: false });
    });

    els.artifactSlots.addEventListener('keydown', (e) => {
      const qInput = e.target.closest('[data-action="art-quality-input"]');
      if (!qInput) return;
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'Enter') return;
      const idx = Number(qInput.getAttribute('data-index'));
      const slot = state.artifacts[idx];
      if (!slot) return;
      const current = normalizeQuality(slot.quality, 100);
      if (e.key === 'Enter') {
        e.preventDefault();
        const parsed = parseQualityInput(qInput.value);
        applyArtifactQuality(idx, Number.isFinite(parsed) ? parsed : current);
      } else {
        e.preventDefault();
        const delta = e.key === 'ArrowUp' ? 1 : -1;
        applyArtifactQuality(idx, Math.round((current + delta) * 100) / 100);
      }
    });

    // Drag-copy artifact to another slot
    let dragArtIndex = null;
    els.artifactSlots.addEventListener('dragstart', (e) => {
      if (e.target.closest('input, .artifact-quality-controls')) {
        e.preventDefault();
        return;
      }
      const card = e.target.closest('[data-drag-slot]');
      if (!card) return;
      dragArtIndex = Number(card.getAttribute('data-drag-slot'));
      e.dataTransfer.effectAllowed = 'copy';
      try { e.dataTransfer.setData('text/plain', String(dragArtIndex)); } catch (_) {}
      card.classList.add('is-dragging');
    });
    els.artifactSlots.addEventListener('dragend', (e) => {
      dragArtIndex = null;
      els.artifactSlots.querySelectorAll('.is-dragging,.is-drop-target').forEach(el => el.classList.remove('is-dragging','is-drop-target'));
    });
    els.artifactSlots.addEventListener('dragover', (e) => {
      const target = e.target.closest('[data-drop-slot]');
      if (!target || dragArtIndex == null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      els.artifactSlots.querySelectorAll('.is-drop-target').forEach(el => el.classList.remove('is-drop-target'));
      target.classList.add('is-drop-target');
    });
    els.artifactSlots.addEventListener('dragleave', (e) => {
      const target = e.target.closest('[data-drop-slot]');
      if (target) target.classList.remove('is-drop-target');
    });
    els.artifactSlots.addEventListener('drop', async (e) => {
      const target = e.target.closest('[data-drop-slot]');
      if (!target) return;
      e.preventDefault();
      const to = Number(target.getAttribute('data-drop-slot'));
      let from = dragArtIndex;
      if (from == null) {
        try { from = Number(e.dataTransfer.getData('text/plain')); } catch (_) {}
      }
      els.artifactSlots.querySelectorAll('.is-dragging,.is-drop-target').forEach(el => el.classList.remove('is-dragging','is-drop-target'));
      if (from == null || Number.isNaN(from) || from === to) return;
      const src = state.artifacts[from];
      if (!src || !src.item) return;
      // copy (including level/quality/loaded details)
      state.artifacts[to] = {
        item: src.item,
        detail: src.detail,
        variantDetail: src.variantDetail,
        level: src.level,
        quality: src.quality,
        extraKeys: Array.isArray(src.extraKeys) ? src.extraKeys.slice() : undefined,
      };
      renderArtifactSlots();
      renderTotals();
      renderContainer();
    });
  }

  async function loadCatalog() {
    try {
      const [catRes, boostRes, statsRes] = await Promise.all([
        fetch(CATALOG_URL, { cache: 'no-store' }),
        fetch('data/boosts.json', { cache: 'no-store' }).catch(() => null),
        fetch(ARTIFACT_STATS_URL, { cache: 'no-store' }).catch(() => null)
      ]);
      if (!catRes.ok) throw new Error('HTTP ' + catRes.status);
      const data = await catRes.json();
      state.catalog.containers = Array.isArray(data.containers) ? data.containers : [];
      state.catalog.armor = Array.isArray(data.armor) ? data.armor : [];
      state.catalog.artifacts = Array.isArray(data.artifacts) ? data.artifacts : [];
      if (boostRes && boostRes.ok) {
        const b = await boostRes.json();
        state.catalog.boosts = Array.isArray(b) ? b : [];
      }
      if (statsRes && statsRes.ok) {
        const statsLib = await statsRes.json();
        state.artifactStats = statsLib && typeof statsLib === 'object' ? statsLib : {};
      }
    } catch (err) {
      console.error('catalog load failed', err);
      els.artifactSlots.innerHTML = '<div class="build-empty-state">Не удалось загрузить каталог предметов.</div>';
    }
  }

  const STORAGE_KEY = 'stalzone_build_v1';

  function saveState() {
    if (!state._ready) return;
    try {
      const payload = {
        v: 1,
        container: state.container ? { item: state.container.item, detail: state.container.detail } : null,
        armor: state.armor ? { item: state.armor.item, detail: state.armor.detail, variantDetail: state.armor.variantDetail, level: state.armor.level } : null,
        artifacts: (state.artifacts || []).map((s) => s ? ({
          item: s.item, detail: s.detail, variantDetail: s.variantDetail, level: s.level, quality: s.quality,
          extraKeys: Array.isArray(s.extraKeys) ? s.extraKeys : null,
        }) : null),
        boosts: (state.boosts || []).map((b) => b.id),
        boostsEnabled: state.boostsEnabled !== false,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      console.warn('saveState failed', e);
    }
  }

  async function restoreState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || data.v !== 1) return false;

      if (data.container && data.container.item && data.container.detail) {
        state.container = { item: data.container.item, detail: data.container.detail };
      } else {
        state.container = null;
      }

      if (data.armor && data.armor.item && data.armor.detail) {
        const level = clamp(Number(data.armor.level) || 0, 0, 15);
        state.armor = { item: data.armor.item, detail: data.armor.detail, variantDetail: data.armor.variantDetail || null, level };
        if (level > 0 && !state.armor.variantDetail) {
          try { state.armor.variantDetail = await fetchJson(variantDataUrl(state.armor.item.data, level)); } catch (_) { state.armor.variantDetail = null; }
        }
      } else {
        state.armor = null;
      }

      const cap = state.container ? getContainerCapacity(state.container.detail) : 0;
      const src = Array.isArray(data.artifacts) ? data.artifacts : [];
      state.artifacts = Array.from({ length: cap }, (_, i) => {
        const s = src[i];
        if (!s || !s.item || !s.detail) return null;
        return {
          item: s.item,
          detail: s.detail,
          variantDetail: s.variantDetail || null,
          level: clamp(Number(s.level) || 0, 0, 15),
          quality: normalizeQuality(s.quality, 100),
          extraKeys: Array.isArray(s.extraKeys) ? s.extraKeys : undefined,
        };
      });
      // refetch missing variant details for artifacts
      await Promise.all(state.artifacts.map(async (s, idx) => {
        if (!s) return;
        if (s.level > 0 && !s.variantDetail) {
          try { s.variantDetail = await fetchJson(variantDataUrl(s.item.data, s.level)); } catch (_) { s.variantDetail = null; }
        }
      }));

      const boostCatalog = state.catalog.boosts || [];
      const boostById = new Map(boostCatalog.map((b) => [b.id, b]));
      const boostByName = new Map(boostCatalog.map((b) => [b.name, b]));
      const rawBoosts = Array.isArray(data.boosts) ? data.boosts : [];
      const restoredBoosts = [];
      const seenBoostIds = new Set();
      for (const entry of rawBoosts) {
        if (entry == null) continue;
        const entryId = typeof entry === 'string' ? entry : (entry.id || '');
        let found = entryId ? boostById.get(String(entryId)) : null;
        if (!found && typeof entry === 'object' && entry.name) {
          found = boostByName.get(entry.name) || {
            id: String(entry.id || entry.name),
            name: entry.name,
            icon: entry.icon || '',
            category: entry.category || '',
            color: entry.color || 'DEFAULT',
            purposeKey: '',
            purposeLabel: '',
            durationText: '',
            stats: Array.isArray(entry.stats) ? entry.stats : [],
          };
        }
        if (found && !seenBoostIds.has(found.id)) {
          seenBoostIds.add(found.id);
          restoredBoosts.push(found);
        }
      }
      const seenPurposes = new Set();
      state.boosts = restoredBoosts.filter((b) => {
        if (!b.purposeKey) return true;
        if (seenPurposes.has(b.purposeKey)) return false;
        seenPurposes.add(b.purposeKey);
        return true;
      });
      state.boostsEnabled = data.boostsEnabled !== false;

      return true;
    } catch (e) {
      console.warn('restoreState failed', e);
      return false;
    }
  }

  async function init() {
    loadBuffFavorites();
    loadBoostPresets();
    bindEvents();
    renderContainer();
    renderArmor();
    renderBoosts();
    await loadCatalog();

    const restored = await restoreState();
    if (!restored) {
      // sensible default: pick a 6-slot container if present
      const defaultContainer = state.catalog.containers.find((c) => c.id === 'g35n') || state.catalog.containers.find((c) => c.name.includes('Берлога-6') && c.category === 'containers');
      if (defaultContainer) {
        try {
          const detail = await fetchJson(dataUrl(defaultContainer.data));
          state.container = { item: defaultContainer, detail };
          const cap = getContainerCapacity(detail);
          state.artifacts = Array.from({ length: cap }, () => null);
        } catch (_) {
          // ignore
        }
      }
    }

    renderContainer();
    renderArmor();
    renderBoosts();
    state._ready = true;
    saveState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
