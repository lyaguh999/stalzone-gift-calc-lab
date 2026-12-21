(() => {
  'use strict';

  const DB_BASE = 'https://lunar-zone.ru/database/STALCRAFT/ru';
  const CATALOG_URL = 'data/builds-catalog.json';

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

  const state = {
    catalog: { containers: [], armor: [], artifacts: [], boosts: [] },
    container: null,      // { item, detail }
    armor: null,          // { item, detail, level }
    artifacts: [],        // [{ item, detail, level, quality }]
    boosts: [],           // [{ id, name, icon, category }]
    picker: { kind: null, slotIndex: null, filter: 'all' },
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
    totalsArtifacts: $('totals-artifacts'),
    summaryContainer: $('summary-container'),
    summaryArmor: $('summary-armor'),
    summaryArtifacts: $('summary-artifacts'),
    buildClearBtn: $('build-clear-btn'),
    buildSaveBtn: $('build-save-btn'),
    buildLoadBtn: $('build-load-btn'),
    buildFileInput: $('build-file-input'),
    boostsList: $('boosts-list'),
    boostsCountBadge: $('boosts-count-badge'),
    boostAddBtn: $('boost-add-btn'),
    boostClearBtn: $('boost-clear-btn'),
    pickerModal: $('picker-modal'),
    pickerTitle: $('picker-title'),
    pickerEyebrow: $('picker-eyebrow'),
    pickerSearch: $('picker-search'),
    pickerFilters: $('picker-filters'),
    pickerList: $('picker-list'),
    pickerClose: $('picker-close'),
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

  function calcArtifactPrimaryDisplay(stat, level, quality) {
    // Variant JSON already contains level-scaled ranges when fetched for level>0.
    // Quality interpolation for buffs: value = max(min,maxRange) * (quality/100) when using base positive? 
    // But easier: show the range from detail (already level-specific if variant loaded), and a computed value at quality.
    // Lunar: for positive buff stats, value = lerped * (quality/100)? Wait, re-check:
    // For buff (l true): takes max of scaled min/max in terms of magnitude, multiplies by quality/100.
    // For debuff: interpolates between min/max based on quality within rarity.
    // We'll show range as given and also computed "at 100%" value.
    const q = clamp(Number(quality) || 100, 1, 200);
    // If we have a level-specific variant detail, ranges already include level scaling.
    // Compute display: for simplicity show range and the "max at quality" for positives, min at quality for negatives.
    return { ...stat, quality: q };
  }

  function artifactComputedValue(stat, quality) {
    // stat: {min,max} where these are already level-adjusted (from variant) OR base.
    // We need to mimic lunar logic roughly.
    const q = clamp(Number(quality) || 100, 1, 200);
    const min = Number(stat.min);
    const max = Number(stat.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    // Determine if positive buff by color or by values
    const color = (stat.color || '').toUpperCase().replace('#', '');
    const isPositive = color === '53C353' || (min >= 0 && max >= 0 && color !== 'C15252');
    const isNegative = color === 'C15252' || (min < 0 && max < 0);
    if (isPositive) {
      // lunar: pick bound with larger abs as base after scaling, then * quality/100
      const base = Math.abs(max) >= Math.abs(min) ? max : min;
      return base * (q / 100);
    }
    if (isNegative) {
      // interpolate by quality (rarity range 85..100 default) - approximate: use quality 100 => closest to 0 (best) end
      // lunar does interpolation within rarity band; simpler: linear from min(abs big)=worst to max(abs small)=best by quality
      // but easier show range. Return the "best" (closer to 0) at 100%.
      const best = Math.abs(min) < Math.abs(max) ? min : max;
      const worst = Math.abs(min) >= Math.abs(max) ? min : max;
      // at q=100 assume best for common; rough linear
      const t = clamp((q - 85) / (100 - 85), 0, 2);
      return worst + (best - worst) * clamp(t, 0, 1);
    }
    // mixed/unknown: interpolate
    const t = clamp((q - 85) / 15, 0, 2);
    return min + (max - min) * clamp(t, 0, 1);
  }

  function secondaryComputedValue(stat, level, quality) {
    const q = clamp(Number(quality) || 100, 1, 200);
    const lvl = clamp(Number(level) || 0, 0, 15);
    const min = Number(stat.min);
    const max = Number(stat.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    // lunar: positive secondary scales by (1+0.02*level) then by quality/100
    if (stat.isPositive) {
      const base = Math.abs(max) >= Math.abs(min) ? max : min;
      return base * (1 + 0.02 * lvl) * (q / 100);
    }
    // debuff-like: interpolate by quality
    const best = Math.abs(min) < Math.abs(max) ? min : max;
    const worst = Math.abs(min) >= Math.abs(max) ? min : max;
    const t = clamp((q - 85) / 15, 0, 2);
    return worst + (best - worst) * clamp(t, 0, 1);
  }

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

  function aggregateArtifactStats() {
    const totals = new Map();
    for (const slot of state.artifacts) {
      if (!slot || !slot.item) continue;
      const detail = slot.variantDetail || slot.detail;
      if (!detail) continue;
      const primary = extractArtifactPrimary(detail);
      for (const st of primary) {
        const v = artifactComputedValue(st, slot.quality);
        if (v === null) continue;
        const key = st.name;
        const isPct = /%/.test(st.formatted || '') || isPercentName(st.name);
        const prev = totals.get(key) || { name: st.name, value: 0, color: st.color || null, kind: 'primary', isPct };
        prev.value += v;
        if (!prev.color && st.color) prev.color = st.color;
        if (isPct) prev.isPct = true;
        totals.set(key, prev);
      }
    }
    return Array.from(totals.values());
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
        <div class="artifact-slot artifact-slot--empty" data-drop-slot="${index}">
          <button class="artifact-slot__pick" type="button" data-action="pick-artifact" data-index="${index}">
            <span class="artifact-slot__empty-icon">+</span>
            <span class="artifact-slot__empty-text">Пустой слот</span>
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
    const statsHtml = primary.slice(0, 3).map((st) => {
      const v = artifactComputedValue(st, quality);
      const color = statColor(st.name, v == null ? 0 : v, st.color);
      const isPct = /%/.test(st.formatted || '') || isPercentName(st.name);
      const txt = v == null ? (st.formatted || '—') : formatSigned(v, isPct);
      return `<div class="artifact-stat"><span class="artifact-stat__name">${escapeHtml(st.name)}</span><span class="artifact-stat__val" style="color:${escapeHtml(color)}">${escapeHtml(txt)}</span></div>`;
    }).join('');
    const more = primary.length > 3 ? `<div class="artifact-stat artifact-stat--more">+ ещё ${primary.length - 3}</div>` : '';
    const rarityOptions = ART_RARITIES.map((r) => `<option value="${r.key}" ${r.key === artRarity.key ? 'selected' : ''}>${escapeHtml(r.label)}</option>`).join('');
    return `
      <div class="artifact-slot artifact-slot--filled" style="border-color:${escapeHtml(rColor)}55;" data-drop-slot="${index}" data-drag-slot="${index}" draggable="true">
        <div class="artifact-slot__top">
          <button class="artifact-slot__iconbtn" type="button" data-action="pick-artifact" data-index="${index}" aria-label="Выбрать артефакт" style="border-color:${escapeHtml(rColor)}; box-shadow:0 0 0 1px ${escapeHtml(rColor)}, 0 0 10px ${escapeHtml(rColor)}22;" title="Перетащите, чтобы скопировать">
            <img src="${escapeHtml(icon)}" alt="${escapeHtml(name)}" class="artifact-slot__icon" loading="lazy" draggable="false" />
          </button>
          <div class="artifact-slot__meta">
            <div class="artifact-slot__name" title="${escapeHtml(name)}" style="color:${escapeHtml(rColor)}">${escapeHtml(name)}</div>
            <div class="artifact-slot__sub"><span style="color:${escapeHtml(artRarity.color)}">${escapeHtml(artRarity.label)}</span> · +${level}</div>
          </div>
          <button class="artifact-slot__remove" type="button" data-action="remove-artifact" data-index="${index}" aria-label="Убрать артефакт">×</button>
        </div>
        <div class="artifact-slot__stats">${statsHtml || '<div class="artifact-stat artifact-stat--more">Нет данных</div>'}${more}</div>
        <div class="artifact-slot__controls">
          <label class="artifact-mini-label">Редкость
            <select class="artifact-rarity-select" data-action="art-rarity" data-index="${index}" style="border-color:${escapeHtml(artRarity.color)}88; color:${escapeHtml(artRarity.color)}">
              ${rarityOptions}
            </select>
          </label>
          <label class="artifact-mini-label">Заточка
            <div class="sharpen-controls sharpen-controls--compact">
              <button class="sharpen-btn" type="button" data-action="art-level" data-index="${index}" data-delta="-1" aria-label="Уменьшить заточку">−</button>
              <input class="sharpen-input sharpen-input--compact" type="number" min="0" max="15" value="${level}" data-action="art-level-input" data-index="${index}" inputmode="numeric" />
              <button class="sharpen-btn" type="button" data-action="art-level" data-index="${index}" data-delta="1" aria-label="Увеличить заточку">+</button>
            </div>
          </label>
        </div>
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
    const agg = aggregateArtifactStats();
    if (!agg.length) {
      els.totalsArtifacts.innerHTML = '<div class="build-empty-note">Артефакты не выбраны.</div>';
    } else {
      // sort: positives first by value desc, then negatives
      agg.sort((a,b) => (Math.abs(b.value) - Math.abs(a.value)));
      els.totalsArtifacts.innerHTML = agg.map((s) => {
        const color = statColor(s.name, s.value, s.color);
        const isPct = !!s.isPct || isPercentName(s.name);
        return `<div class="build-kv"><span class="build-kv__k">${escapeHtml(s.name)}</span><span class="build-kv__v" style="color:${escapeHtml(color)}">${escapeHtml(formatSigned(s.value, isPct))}</span></div>`;
      }).join('');
    }
  }


  // ---------- Picker ----------
  function openPicker(kind, slotIndex) {
    state.picker.kind = kind;
    state.picker.slotIndex = typeof slotIndex === 'number' ? slotIndex : null;
    state.picker.filter = 'all';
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
  }

  function getPickerItems() {
    const kind = state.picker.kind;
    if (kind === 'container') return state.catalog.containers;
    if (kind === 'armor') return state.catalog.armor;
    if (kind === 'artifact') return state.catalog.artifacts;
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
    }
    els.pickerFilters.innerHTML = html;
  }

  function renderPickerList() {
    const kind = state.picker.kind;
    const q = (els.pickerSearch.value || '').trim().toLowerCase();
    const filter = state.picker.filter;
    let items = getPickerItems();
    if (filter && filter !== 'all') {
      items = items.filter((it) => it.category === filter);
    }
    if (q) {
      items = items.filter((it) => (it.name || '').toLowerCase().includes(q) || (it.id || '').toLowerCase().includes(q));
    }
    if (!items.length) {
      els.pickerList.innerHTML = '<div class="picker-empty">Ничего не найдено.</div>';
      return;
    }
    const limited = items.slice(0, 300);
    els.pickerList.innerHTML = limited.map((it) => {
      const name = it.name || it.id;
      const icon = kind === 'boost' ? (it.icon || '') : iconUrl(it.icon);
      const rColor = kind === 'boost' ? '#bdbdbd' : rankColor(it.color);
      const rank = kind === 'boost' ? '' : rankLabel(it.color);
      const sub = kind === 'artifact' ? (ART_CATEGORY_LABELS[it.category] || it.category || '')
        : kind === 'boost' ? ({food:'Еда',drink:'Напиток',medicine:'Медицина'}[it.category] || '')
        : (kind === 'container' ? (it.category === 'backpacks' ? 'Рюкзак' : 'Контейнер') : ( {combat:'Боевой',combined:'Комбинированный',scientist:'Научный',clothes:'Одежда'}[it.category] || ''));
      return `
        <button type="button" class="picker-item" data-pick-id="${escapeHtml(it.id)}" data-pick-kind="${escapeHtml(kind)}">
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
  }


  function renderBoosts() {
    const list = state.boosts || [];
    els.boostsCountBadge.textContent = String(list.length);
    if (!list.length) {
      els.boostsList.innerHTML = '<div class="build-empty-state">Бусты не выбраны.</div>';
      return;
    }
    els.boostsList.innerHTML = list.map((b, i) => `
      <div class="boost-chip" title="${escapeHtml(b.name)}">
        <span class="boost-chip__icon">${b.icon ? `<img src="${escapeHtml(b.icon)}" alt="" loading="lazy" />` : ''}</span>
        <span class="boost-chip__name">${escapeHtml(b.name)}</span>
        <button type="button" class="boost-chip__remove" data-remove-boost="${i}" aria-label="Убрать">×</button>
      </div>
    `).join('');
  }

  function buildSavePayload() {
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      container: state.container ? { id: state.container.item.id, data: state.container.item.data, category: state.container.item.category, name: state.container.item.name, icon: state.container.item.icon, color: state.container.item.color } : null,
      armor: state.armor ? { id: state.armor.item.id, data: state.armor.item.data, category: state.armor.item.category, name: state.armor.item.name, icon: state.armor.item.icon, color: state.armor.item.color, level: state.armor.level || 0 } : null,
      artifacts: state.artifacts.map((s) => s ? { id: s.item.id, data: s.item.data, category: s.item.category, name: s.item.name, icon: s.item.icon, color: s.item.color, level: s.level || 0, quality: s.quality || 100 } : null),
      boosts: state.boosts.map(b => ({ id: b.id, name: b.name, icon: b.icon, category: b.category })),
    };
  }

  function downloadJson(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }

  function saveBuild() {
    const payload = buildSavePayload();
    try { localStorage.setItem('stalzone_build_v1', JSON.stringify(payload)); } catch (_) {}
    downloadJson('stalzone-build.json', payload);
  }

  async function loadBuildFromFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      await applyBuildPayload(data);
    } catch (err) {
      console.error(err);
      alert('Не удалось загрузить сборку.');
    }
  }

  async function applyBuildPayload(data) {
    if (!data || typeof data !== 'object') return;
    // container
    if (data.container && data.container.data) {
      try {
        const detail = await fetchJson(dataUrl(data.container.data));
        state.container = { item: data.container, detail };
        const cap = getContainerCapacity(detail);
        state.artifacts = Array.from({ length: cap }, () => null);
      } catch (_) { state.container = null; state.artifacts = []; }
    } else {
      state.container = null; state.artifacts = [];
    }
    // armor
    if (data.armor && data.armor.data) {
      try {
        const detail = await fetchJson(dataUrl(data.armor.data));
        state.armor = { item: data.armor, detail, variantDetail: null, level: clamp(Number(data.armor.level)||0,0,15) };
        if (state.armor.level > 0) {
          try { state.armor.variantDetail = await fetchJson(variantDataUrl(state.armor.item.data, state.armor.level)); } catch (_) {}
        }
      } catch (_) { state.armor = null; }
    } else { state.armor = null; }
    // artifacts
    const arts = Array.isArray(data.artifacts) ? data.artifacts : [];
    for (let i = 0; i < Math.min(arts.length, state.artifacts.length); i++) {
      const a = arts[i];
      if (!a || !a.data) { state.artifacts[i] = null; continue; }
      try {
        const detail = await fetchJson(dataUrl(a.data));
        const slot = { item: a, detail, variantDetail: null, level: clamp(Number(a.level)||0,0,15), quality: clamp(Number(a.quality)||100,1,200) };
        if (slot.level > 0) {
          try { slot.variantDetail = await fetchJson(variantDataUrl(a.data, slot.level)); } catch (_) {}
        }
        state.artifacts[i] = slot;
      } catch (_) { state.artifacts[i] = null; }
    }
    // boosts
    state.boosts = Array.isArray(data.boosts) ? data.boosts.filter(b => b && b.name).slice(0, 20) : [];
    renderContainer();
    renderArmor();
    renderBoosts();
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

    els.boostAddBtn.addEventListener('click', () => openPicker('boost'));
    els.boostClearBtn.addEventListener('click', () => { state.boosts = []; renderBoosts(); });
    els.boostsList.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-remove-boost]');
      if (!rm) return;
      const idx = Number(rm.getAttribute('data-remove-boost'));
      state.boosts.splice(idx, 1);
      renderBoosts();
    });

    els.buildSaveBtn.addEventListener('click', saveBuild);
    els.buildLoadBtn.addEventListener('click', () => els.buildFileInput.click());
    els.buildFileInput.addEventListener('change', loadBuildFromFile);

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
        pickItem(pickBtn.getAttribute('data-pick-id'));
      }
    });
    els.pickerSearch.addEventListener('input', renderPickerList);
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
      const levelBtn = e.target.closest('[data-action="art-level"]');
      if (levelBtn) {
        const idx = Number(levelBtn.getAttribute('data-index'));
        const delta = Number(levelBtn.getAttribute('data-delta'));
        const slot = state.artifacts[idx];
        if (slot) applyArtifactLevel(idx, (Number(slot.level) || 0) + delta);
      }
    });

    els.artifactSlots.addEventListener('change', (e) => {
      const input = e.target.closest('[data-action="art-level-input"]');
      if (input) {
        const idx = Number(input.getAttribute('data-index'));
        if (state.artifacts[idx]) applyArtifactLevel(idx, input.value);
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
      };
      renderArtifactSlots();
      renderTotals();
      renderContainer();
    });
  }

  async function loadCatalog() {
    try {
      const [catRes, boostRes] = await Promise.all([
        fetch(CATALOG_URL, { cache: 'no-store' }),
        fetch('data/boosts.json', { cache: 'no-store' }).catch(() => null)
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
    } catch (err) {
      console.error('catalog load failed', err);
      els.artifactSlots.innerHTML = '<div class="build-empty-state">Не удалось загрузить каталог предметов.</div>';
    }
  }

  async function init() {
    bindEvents();
    renderContainer();
    renderArmor();
    renderBoosts();
    await loadCatalog();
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
    renderContainer();
    renderArmor();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
