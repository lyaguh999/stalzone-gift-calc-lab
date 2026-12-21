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
    { key: 'common',      label: 'Обычный',      min: 85,  max: 100, quality: 100, color: '#9a9a9a' },
    { key: 'uncommon',    label: 'Необычный',    min: 100, max: 115, quality: 115, color: '#4a9a5a' },
    { key: 'special',     label: 'Особый',       min: 115, max: 130, quality: 130, color: '#3f8fd6' },
    { key: 'rare',        label: 'Редкий',       min: 130, max: 145, quality: 145, color: '#9a5ad0' },
    { key: 'exceptional', label: 'Исключительный',min: 145, max: 160, quality: 160, color: '#d07a2a' },
    { key: 'legendary',   label: 'Легендарный',  min: 160, max: 175, quality: 175, color: '#d4b03a' },
    { key: 'unique',      label: 'Уникальный',   min: 175, max: 190, quality: 190, color: '#d45a5a' },
  ];

  function rarityByQuality(q) {
    const v = Number(q) || 100;
    return ART_RARITIES.find(r => v <= r.max) || ART_RARITIES[ART_RARITIES.length - 1];
  }
  function rarityByKey(key) {
    return ART_RARITIES.find(r => r.key === key) || ART_RARITIES[0];
  }
  function formatQualityValue(q) {
    const v = Math.round((Number(q) || 100) * 100) / 100;
    return String(v);
  }

  const state = {
    catalog: { containers: [], armor: [], artifacts: [], boosts: [] },
    artifactStats: {},    // compact stat ranges keyed by artifact id (exbo_id)
    container: null,      // { item, detail }
    armor: null,          // { item, detail, level }
    artifacts: [],        // [{ item, detail, level, quality }]
    boosts: [],           // [{ id, name, icon, category }]
    picker: { kind: null, slotIndex: null, filter: 'all', selectedId: null },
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
    totalsSummary: $('totals-summary'),
    totalsArtifacts: $('totals-artifacts'),
    summaryContainer: $('summary-container'),
    summaryArmor: $('summary-armor'),
    summaryArtifacts: $('summary-artifacts'),
    buildClearBtn: $('build-clear-btn'),
    boostsList: $('boosts-list'),
    boostsCountBadge: $('boosts-count-badge'),
    boostClearBtn: $('boost-clear-btn'),
    boostCats: $('boost-cats'),
    pickerModal: $('picker-modal'),
    pickerTitle: $('picker-title'),
    pickerEyebrow: $('picker-eyebrow'),
    pickerSearch: $('picker-search'),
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
        out.push({ name, min: el.min, max: el.max, formatted, color, kind: 'range' });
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
    'bullet_dmg_factor', 'tear_dmg_factor', 'stopping_protection', 'explosion_dmg_factor', 'burn_dmg_factor',
    'chemical_burn_dmg_factor', 'electra_dmg_factor', 'radiation_protection_short', 'radiation_protection',
    'thermal_protection', 'biological_protection', 'psycho_protection', 'frost_protection', 'bleeding_protection',
    'reaction_to_burn', 'reaction_to_electroshock', 'reaction_to_chemical_burn', 'reaction_to_tear',
    'recoil_bonus', 'wiggle_bonus',
    'psycho_accumulation', 'thermal_accumulation', 'radiation_accumulation', 'frost_accumulation',
    'biological_accumulation', 'combustion_accumulation',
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
  function artifactRarityKeyByQuality(q) {
    const v = Number(q) || 100;
    if (v > 100 && v <= 115) return 'uncommon';
    if (v > 115 && v <= 130) return 'special';
    if (v > 130 && v <= 145) return 'rare';
    if (v > 145 && v <= 160) return 'exceptional';
    if (v > 160 && v <= 175) return 'legendary';
    if (v > 175 && v <= 190) return 'unique';
    return 'common';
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
    const quality = calcClamp(Number(slot.quality) || 100, 1, 200);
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
  function computeArtifactTotals(slots, containerParams, statsLibrary) {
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
    // Recompute sign on the summed value (anomaly accumulation keys are "good" when <= 0).
    for (const st of totals.values()) {
      if (st.shortKey === 'speed_modifier') st.isPositive = st.calculated >= 0;
      else if (CAN_BE_POSITIVE_AND_NEGATIVE_STAT_KEYS.has(st.shortKey)) st.isPositive = st.calculated <= 0;
      else st.isPositive = st.calculated > 0;
      if (!st.isPositive && PROTECTED_BY_CONTAINER_STAT_KEYS.has(st.shortKey)) {
        st.calculated *= 1 - protection / 100;
      }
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
    return { results, effectiveHealth, healingPerSecond, totalStoppingProtection };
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

  function renderContainer() {
    const c = state.container;
    if (!c) {
      els.containerName.textContent = 'Не выбран';
      els.containerName.style.color = '';
      els.containerIconWrap.innerHTML = '<span class="build-empty-icon">?</span>';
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
    els.containerName.textContent = name;
    els.containerName.style.color = rColor;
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
    const quality = clamp(Number(slot.quality) || 100, 1, 200);
    const artRarity = rarityByQuality(quality);
    const rColor = rankColor(item.color);
    const detail = slot.variantDetail || slot.detail;
    const primary = detail ? extractArtifactPrimary(detail) : [];
    const rarityOptions = ART_RARITIES.map((r) => `<option value="${r.key}" ${r.key === artRarity.key ? 'selected' : ''}>${escapeHtml(r.label)}</option>`).join('');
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
      <div class="artifact-row artifact-row--filled" style="--art-rarity:${escapeHtml(rColor)}; border-color:${escapeHtml(rColor)}55;" data-drop-slot="${index}" data-drag-slot="${index}" draggable="true">
        <button class="artifact-row__iconbtn" type="button" data-action="pick-artifact" data-index="${index}" aria-label="Выбрать артефакт" title="Перетащите, чтобы скопировать" style="border-color:${escapeHtml(rColor)}; box-shadow:0 0 0 1px ${escapeHtml(rColor)}55;">
          <img src="${escapeHtml(icon)}" alt="${escapeHtml(name)}" class="artifact-row__icon" loading="lazy" draggable="false" />
        </button>
        <div class="artifact-row__main">
          <div class="artifact-row__name" title="${escapeHtml(name)}" style="color:${escapeHtml(rColor)}">${escapeHtml(name)}</div>
          <div class="artifact-row__meta">
            <span class="artifact-row__rarity-dot" style="background:${escapeHtml(artRarity.color)}"></span>
            <span class="artifact-row__meta-text" style="color:${escapeHtml(artRarity.color)}">${escapeHtml(artRarity.label)}</span>
            <span class="artifact-row__meta-sep">·</span>
            <span class="artifact-row__meta-text">Ур. +${level}</span>
            <span class="artifact-row__meta-sep">·</span>
            <span class="artifact-row__meta-text">Кач. ${escapeHtml(formatQualityValue(quality))}%</span>
          </div>
        </div>
        <div class="artifact-row__controls">
          <select class="artifact-rarity-select artifact-rarity-select--row" data-action="art-rarity" data-index="${index}" style="border-color:${escapeHtml(artRarity.color)}88; color:${escapeHtml(artRarity.color)}" aria-label="Редкость" title="Выбор редкости ставит максимальное качество этого тира">
            ${rarityOptions}
          </select>
          <label class="artifact-quality-field" title="Качество артефакта (1–200%). Редкость определяется качеством.">
            <span class="artifact-quality-field__label">Кач.</span>
            <input class="artifact-quality-input" type="number" data-action="art-quality" data-index="${index}" min="1" max="200" step="0.01" value="${escapeHtml(formatQualityValue(quality))}" aria-label="Качество артефакта" />
            <span class="artifact-quality-field__suffix">%</span>
          </label>
          <div class="artifact-level-wrap">
            <div class="sharpen-controls sharpen-controls--compact">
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
        ${extrasHtml}
      </div>`;
  }

  function renderArmor() {
    const a = state.armor;
    if (!a) {
      els.armorName.textContent = 'Не выбрана';
      els.armorName.style.color = '';
      els.armorIconWrap.innerHTML = '<span class="build-empty-icon">+</span>';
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
      els.armorStats.innerHTML = stats.map((s) => {
        const v = s.value;
        const num = typeof v === 'number' ? v : null;
        const color = statColor(s.name, num == null ? 0 : num, s.color);
        const display = s.formatted || (num == null ? '—' : formatSigned(num, /%/.test(String(s.formatted || '')) || isPercentLikeArmor(s.name)));
        return `<div class="build-kv"><span class="build-kv__k">${escapeHtml(s.name)}</span><span class="build-kv__v" style="color:${escapeHtml(color)}">${escapeHtml(display)}</span></div>`;
      }).join('');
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

    // Artifact totals
    const calc = computeArtifactTotals(state.artifacts, getContainerCalcParams(), state.artifactStats || {});
    const agg = calc.results.filter((s) => Math.abs(s.calculated) > 1e-9);
    if (!agg.length) {
      if (els.totalsSummary) els.totalsSummary.innerHTML = '<div class="build-empty-note">Артефакты не выбраны.</div>';
      els.totalsArtifacts.innerHTML = '<div class="build-empty-note">Артефакты не выбраны.</div>';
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
      els.totalsArtifacts.innerHTML = agg.map((s) => {
        const isSpeed = s.shortKey === 'speed_modifier';
        const displayValue = isSpeed ? s.calculated + 100 : s.calculated;
        const isPositive = isSpeed ? displayValue > 0 : s.isPositive;
        const color = isPositive ? '#7fd79a' : '#e07a7a';
        const isPct = !!s.isPercent || isSpeed;
        return `<div class="build-kv"><span class="build-kv__k">${escapeHtml(s.name)}</span><span class="build-kv__v" style="color:${escapeHtml(color)}">${escapeHtml(formatCalcValue(displayValue, isPct))}</span></div>`;
      }).join('');
    }
    saveState();
  }


  // ---------- Picker ----------
  function openPicker(kind, slotIndex, presetFilter) {
    state.picker.kind = kind;
    state.picker.slotIndex = typeof slotIndex === 'number' ? slotIndex : null;
    state.picker.filter = presetFilter || 'all';
    state.picker.selectedId = null;
    els.pickerSearch.value = '';
    const titles = {
      container: ['Контейнер', 'Выберите контейнер'],
      armor: ['Броня', 'Выберите броню'],
      artifact: ['Артефакт', 'Выберите артефакт'],
      boost: ['Буст', 'Выберите усиление / расходник'],
    };
    const t = titles[kind] || ['Выбор', 'Выберите предмет'];
    els.pickerEyebrow.textContent = t[0];
    els.pickerTitle.textContent = t[1];
    const isArtifact = kind === 'artifact';
    els.pickerSplit.classList.toggle('is-detail-mode', isArtifact);
    els.pickerFooter.style.display = isArtifact ? '' : 'none';
    els.pickerSelectBtn.disabled = true;
    els.pickerSelectBtn.textContent = 'Выбрать артефакт';
    renderPickerDetail(null);
    renderPickerFilters();
    renderPickerList();
    els.pickerModal.classList.add('is-open');
    els.pickerModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    setTimeout(() => els.pickerSearch.focus(), 30);
  }

  function closePicker() {
    els.pickerModal.classList.remove('is-open');
    els.pickerModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    state.picker.kind = null;
    state.picker.slotIndex = null;
    state.picker.selectedId = null;
  }

  function getPickerItems() {
    const kind = state.picker.kind;
    if (kind === 'container') return state.catalog.containers;
    if (kind === 'armor') return state.catalog.armor;
    if (kind === 'artifact') return (state.catalog.artifacts || []).filter((it) => !!it.category);
    if (kind === 'boost') return state.catalog.boosts;
    return [];
  }

  function renderPickerFilters() {
    const kind = state.picker.kind;
    let html = '';
    const mk = (value, label) => `<button type="button" class="picker-filter ${state.picker.filter === value ? 'is-active' : ''}" data-filter="${escapeHtml(value)}">${escapeHtml(label)}</button>`;
    html += mk('all', 'Все');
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
    } else if (kind === 'boost') {
      html += mk('food', 'Еда');
      html += mk('drink', 'Напитки');
      html += mk('medicine', 'Медицина');
      html += '<span class="picker-filter-sep"></span>';
      html += mk('purpose:Усиление', 'Усиление');
      html += mk('purpose:Кратковременное усиление', 'Кратковременное');
      html += mk('purpose:Подвижность', 'Подвижность');
      html += mk('purpose:Лечение', 'Лечение');
      html += mk('purpose:Защита', 'Защита');
      html += mk('purpose:Защита от пси-излучения', 'Пси-защита');
      html += mk('purpose:Вывод пси-излучения', 'Вывод пси');
      html += mk('purpose:Защита от температуры', 'Темп. защита');
      html += mk('purpose:Защита от радиации', 'Рад. защита');
      html += mk('purpose:Вывод', 'Вывод');
    }
    els.pickerFilters.innerHTML = html;
  }

  function renderPickerList() {
    const kind = state.picker.kind;
    const q = (els.pickerSearch.value || '').trim().toLowerCase();
    const filter = state.picker.filter;
    let items = getPickerItems();
    if (filter && filter !== 'all') {
      if (filter.startsWith('purpose:')) {
        const p = filter.slice('purpose:'.length);
        items = items.filter((it) => Array.isArray(it.purposes) ? it.purposes.includes(p) : false);
      } else {
        items = items.filter((it) => it.category === filter);
      }
    }
    if (q) {
      items = items.filter((it) => (it.name || '').toLowerCase().includes(q) || (it.id || '').toLowerCase().includes(q));
    }
    if (!items.length) {
      els.pickerList.innerHTML = '<div class="picker-empty">Ничего не найдено.</div>';
      if (kind === 'artifact') renderPickerDetail(null);
      return;
    }
    const limited = items.slice(0, 300);
    els.pickerList.innerHTML = limited.map((it) => {
      const name = it.name || it.id;
      const icon = kind === 'boost' ? (it.icon || '') : iconUrl(it.icon);
      const rColor = kind === 'boost' ? '#bdbdbd' : rankColor(it.color);
      const rank = kind === 'boost' ? ({food:'Еда',drink:'Напиток',medicine:'Медицина'}[it.category] || '') : rankLabel(it.color);
      const sub = kind === 'artifact' ? (ART_CATEGORY_LABELS[it.category] || it.category || '')
        : kind === 'boost' ? ({food:'Еда',drink:'Напиток',medicine:'Медицина'}[it.category] || '')
        : (kind === 'container' ? (it.category === 'backpacks' ? 'Рюкзак' : 'Контейнер') : ( {combat:'Боевой',combined:'Комбинированный',scientist:'Научный',clothes:'Одежда'}[it.category] || ''));
      const selected = kind === 'artifact' && state.picker.selectedId === it.id;
      return `
        <button type="button" class="picker-item ${selected ? 'is-selected' : ''}" data-pick-id="${escapeHtml(it.id)}" data-pick-kind="${escapeHtml(kind)}">
          <span class="picker-item__icon" style="--rank-color:${escapeHtml(rColor)}; border-color:${escapeHtml(rColor)}88; box-shadow:0 0 0 1px ${escapeHtml(rColor)}55;">
            ${icon ? `<img src="${escapeHtml(icon)}" alt="" loading="lazy" />` : '<span class="build-empty-icon">?</span>'}
          </span>
          <span class="picker-item__body">
            <span class="picker-item__name" style="color:${escapeHtml(rColor)}">${escapeHtml(name)}</span>
            <span class="picker-item__sub">${escapeHtml(sub)}${sub && rank ? ' · ' : ''}${escapeHtml(rank)}</span>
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

  function renderPickerDetail(item) {
    if (!els.pickerDetail) return;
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
        rows.push(`<div class="picker-detail-stat"><span class="picker-detail-stat__label">${escapeHtml(st.name)}</span><span class="picker-detail-stat__value is-pos">${escapeHtml(val)}</span></div>`);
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
    if (kind === 'artifact') {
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
        if (!state.boosts.some(b => b.id === item.id && b.name === item.name)) {
          state.boosts.push({ id: item.id, name: item.name, icon: item.icon, category: item.category });
        }
        renderBoosts();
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


  function renderBoosts() {
    const list = state.boosts || [];
    els.boostsCountBadge.textContent = String(list.length);
    if (!list.length) {
      els.boostsList.innerHTML = '<div class="build-empty-state">Бусты не выбраны.</div>';
      return;
    }
    els.boostsList.innerHTML = list.map((b, i) => {
      return `
      <div class="boost-chip" title="${escapeHtml(b.name)}">
        <span class="boost-chip__icon">${b.icon ? `<img src="${escapeHtml(b.icon)}" alt="" loading="lazy" />` : ''}</span>
        <span class="boost-chip__name">${escapeHtml(b.name)}</span>
        <button type="button" class="boost-chip__remove" data-remove-boost="${i}" aria-label="Убрать">×</button>
      </div>`;
    }).join('');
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

    els.boostCats.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-boost-cat]');
      if (!btn) return;
      const cat = btn.getAttribute('data-boost-cat') || 'all';
      els.boostCats.querySelectorAll('.boost-cat-btn').forEach(b => b.classList.toggle('is-active', b === btn));
      openPicker('boost', null, cat);
    });
    els.boostClearBtn.addEventListener('click', () => { state.boosts = []; renderBoosts(); });
    els.boostsList.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-remove-boost]');
      if (!rm) return;
      const idx = Number(rm.getAttribute('data-remove-boost'));
      state.boosts.splice(idx, 1);
      renderBoosts();
    });

    els.pickerClose.addEventListener('click', closePicker);
    els.pickerModal.addEventListener('click', (e) => {
      if (e.target && e.target.closest('[data-picker-close]')) closePicker();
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
        if (state.picker.kind === 'artifact') {
          selectPickerItem(id);
        } else {
          pickItem(id);
        }
      }
    });
    els.pickerSearch.addEventListener('input', renderPickerList);
    els.pickerSelectBtn.addEventListener('click', () => {
      if (state.picker.kind === 'artifact' && state.picker.selectedId) {
        pickItem(state.picker.selectedId);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && els.pickerModal.classList.contains('is-open')) closePicker();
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
      const input = e.target.closest('[data-action="art-level-input"]');
      if (input) {
        const idx = Number(input.getAttribute('data-index'));
        if (state.artifacts[idx]) applyArtifactLevel(idx, input.value);
        return;
      }
      const qualityInput = e.target.closest('[data-action="art-quality"]');
      if (qualityInput) {
        const idx = Number(qualityInput.getAttribute('data-index'));
        const slot = state.artifacts[idx];
        if (slot) {
          const parsed = Number(String(qualityInput.value).replace(',', '.'));
          slot.quality = Math.round(clamp(Number.isFinite(parsed) && parsed > 0 ? parsed : 100, 1, 200) * 100) / 100;
          renderArtifactSlots();
          renderTotals();
        }
        return;
      }
      const sel = e.target.closest('[data-action="art-rarity"]');
      if (sel) {
        const idx = Number(sel.getAttribute('data-index'));
        const slot = state.artifacts[idx];
        if (slot) {
          const rar = rarityByKey(sel.value);
          slot.quality = rar.quality;
          renderArtifactSlots();
          renderTotals();
        }
      }
    });

    // Drag-copy artifact to another slot
    let dragArtIndex = null;
    els.artifactSlots.addEventListener('dragstart', (e) => {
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
        boosts: Array.isArray(state.boosts) ? state.boosts : [],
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
          quality: clamp(Number(s.quality) || 100, 1, 200),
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

      state.boosts = Array.isArray(data.boosts) ? data.boosts.filter(b => b && b.name).map(b => ({
        id: b.id || b.name, name: b.name, icon: b.icon || '', category: b.category || '', color: b.color || 'DEFAULT', purposes: Array.isArray(b.purposes) ? b.purposes : []
      })) : [];

      return true;
    } catch (e) {
      console.warn('restoreState failed', e);
      return false;
    }
  }

  async function init() {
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
