(() => {
  const WEIGHT_PER_GIFT_G = 200;
  const STORAGE_PRICES_KEY = "stalzone_gift_prices_v1";
  const STORAGE_API_KEY = "stalzone_gift_api_base_v1";

  const CATEGORIES = ["huge", "large", "other"];

  const els = {
    dropZone: document.getElementById("drop-zone"),
    fileInput: document.getElementById("file-input"),
    pickFileBtn: document.getElementById("pick-file-btn"),
    clearScreenshotBtn: document.getElementById("clear-screenshot-btn"),
    dropPlaceholder: document.getElementById("drop-placeholder"),
    dropArea: document.querySelector(".drop-area"),
    previewContainer: document.getElementById("preview-container"),
    previewImg: document.getElementById("preview-img"),
    slotMarkers: document.getElementById("slot-markers"),
    analyzeOverlay: document.getElementById("analyze-overlay"),
    analyzeStatusText: document.getElementById("analyze-status-text"),
    analysisBanner: document.getElementById("analysis-banner"),
    resetCountsBtn: document.getElementById("reset-counts-btn"),
    slotsSection: document.getElementById("slots-section"),
    slotsTitle: document.getElementById("slots-title"),
    slotsGrid: document.getElementById("slots-grid"),
    slotsToggleBtn: document.getElementById("slots-toggle-btn"),
    reviewBadge: document.getElementById("review-badge"),
    grandTotal: document.getElementById("grand-total"),
    totalGifts: document.getElementById("total-gifts"),
    totalWeight: document.getElementById("total-weight"),
    backendPill: document.getElementById("backend-pill"),
    backendStatusText: document.getElementById("backend-status-text"),
    apiBaseInput: document.getElementById("api-base-input"),
    apiSaveBtn: document.getElementById("api-save-btn"),
    prices: {
      huge: document.getElementById("price-huge"),
      large: document.getElementById("price-large"),
      other: document.getElementById("price-other"),
    },
    qtys: {
      huge: document.getElementById("qty-huge"),
      large: document.getElementById("qty-large"),
      other: document.getElementById("qty-other"),
    },
    subs: {
      huge: document.getElementById("sub-huge"),
      large: document.getElementById("sub-large"),
      other: document.getElementById("sub-other"),
    },
    marketStatus: document.getElementById("market-status"),
    marketList: document.getElementById("market-list"),
    marketRefreshBtn: document.getElementById("market-refresh-btn"),
    marketApplyBtn: document.getElementById("market-apply-btn"),
  };

  let currentPreviewUrl = null;
  let detectedSlots = [];
  let backendOnline = false;
  let audioCtx = null;
  let marketPrices = null;

  function getAudioCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playClickSound(freq = 640) {
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.045);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    } catch {
      // ignore audio errors
    }
  }

  function playDoneSound() {
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      [520, 680].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        const t = now + idx * 0.065;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.032, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.12);
      });
    } catch {
      // ignore
    }
  }

  function getDefaultApiBase() {
    const saved = localStorage.getItem(STORAGE_API_KEY);
    if (saved) return saved.replace(/\/+$/, "");
    const { protocol, hostname, origin } = window.location;
    if (protocol.startsWith("http") && (hostname === "127.0.0.1" || hostname === "localhost")) {
      return origin;
    }
    return "http://127.0.0.1:8000";
  }

  function getApiBase() {
    return (els.apiBaseInput.value || getDefaultApiBase()).trim().replace(/\/+$/, "");
  }

  function formatNumber(num) {
    if (!Number.isFinite(num)) return "0";
    return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(num);
  }

  function loadPrices() {
    try {
      const raw = localStorage.getItem(STORAGE_PRICES_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      for (const cat of CATEGORIES) {
        if (parsed[cat] !== undefined && parsed[cat] !== null) {
          els.prices[cat].value = parsed[cat];
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }

  function savePrices() {
    const data = {};
    for (const cat of CATEGORIES) {
      data[cat] = els.prices[cat].value;
    }
    localStorage.setItem(STORAGE_PRICES_KEY, JSON.stringify(data));
  }

  function recalculateTotals() {
    let grand = 0;
    let totalCount = 0;

    for (const cat of CATEGORIES) {
      const price = Math.max(0, parseFloat(els.prices[cat].value) || 0);
      const qty = Math.max(0, parseInt(els.qtys[cat].value, 10) || 0);
      const sub = price * qty;
      els.subs[cat].textContent = formatNumber(sub);
      grand += sub;
      totalCount += qty;
    }

    const weightGrams = totalCount * WEIGHT_PER_GIFT_G;
    const weightKg = weightGrams / 1000;

    els.grandTotal.textContent = formatNumber(grand);
    els.totalGifts.textContent = `${formatNumber(totalCount)} шт.`;
    els.totalWeight.textContent = `${formatNumber(weightGrams)} г (${formatNumber(weightKg)} кг)`;
  }

  function showBanner(text, type = "ok") {
    els.analysisBanner.textContent = text;
    els.analysisBanner.className = `analysis-banner banner-${type}`;
    els.analysisBanner.classList.remove("hidden");
  }

  function hideBanner() {
    els.analysisBanner.classList.add("hidden");
    els.analysisBanner.textContent = "";
  }

  function resetCountsOnly() {
    for (const cat of CATEGORIES) {
      els.qtys[cat].value = "0";
    }
    recalculateTotals();
  }

  function clearScreenshotAndResults() {
    if (currentPreviewUrl) {
      URL.revokeObjectURL(currentPreviewUrl);
      currentPreviewUrl = null;
    }
    els.previewImg.removeAttribute("src");
    els.previewContainer.classList.add("hidden");
    els.dropPlaceholder.classList.remove("hidden");
    els.clearScreenshotBtn.classList.add("hidden");
    els.analyzeOverlay.classList.add("hidden");
    els.fileInput.value = "";
    hideBanner();

    clearSlotsUI();
    resetCountsOnly();
  }

  function clearSlotsUI() {
    detectedSlots = [];
    setActiveSlot(null);
    els.slotsGrid.innerHTML = "";
    els.slotMarkers.innerHTML = "";
    els.slotMarkers.classList.add("hidden");
    els.slotsSection.classList.add("hidden");
    els.reviewBadge.classList.add("hidden");
    els.reviewBadge.removeAttribute("title");
    els.slotsTitle.textContent = "Слоты";
    els.dropArea.classList.remove("has-slots");
    document.body.classList.remove("slots-visible");
    setSlotsCollapsed(false);
  }

  function setSlotsCollapsed(collapsed) {
    els.slotsSection.classList.toggle("is-collapsed", collapsed);
    els.dropArea.classList.toggle("slots-collapsed", collapsed);
    els.slotsToggleBtn.setAttribute("aria-expanded", String(!collapsed));
    els.slotsToggleBtn.textContent = collapsed ? "▸" : "▾";
    els.slotsToggleBtn.title = collapsed ? "Развернуть блоки слотов" : "Свернуть блоки слотов";
  }

  function setActiveSlot(index) {
    for (const el of els.slotsGrid.querySelectorAll(".slot-item")) {
      el.classList.toggle("is-active", Number(el.dataset.slotIndex) === index);
    }
    for (const el of els.slotMarkers.querySelectorAll(".slot-marker")) {
      el.classList.toggle("is-active", Number(el.dataset.slotIndex) === index);
    }
  }

  function focusSlot(index, { scroll = false } = {}) {
    setActiveSlot(index);
    if (scroll && index !== null) {
      const item = els.slotsGrid.querySelector(`.slot-item[data-slot-index="${index}"]`);
      if (item) item.scrollIntoView({ block: "nearest" });
    }
  }

  function renderSlotMarkers() {
    els.slotMarkers.innerHTML = "";
    const nw = els.previewImg.naturalWidth;
    const nh = els.previewImg.naturalHeight;
    if (!detectedSlots.length || !nw || !nh) {
      els.slotMarkers.classList.add("hidden");
      return;
    }

    detectedSlots.forEach((slot, index) => {
      if (!Array.isArray(slot.bbox) || slot.bbox.length < 4) return;
      const [bx, by, bw, bh] = slot.bbox.map(Number);
      if (![bx, by, bw, bh].every(Number.isFinite) || bw <= 0 || bh <= 0) return;
      const x1 = Math.max(0, Math.min(nw, bx));
      const y1 = Math.max(0, Math.min(nh, by));
      const x2 = Math.max(0, Math.min(nw, bx + bw));
      const y2 = Math.max(0, Math.min(nh, by + bh));
      if (x2 <= x1 || y2 <= y1) return;

      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = `slot-marker${slot.needs_review ? " is-review" : ""}`;
      marker.dataset.slotIndex = String(index);
      marker.style.left = `${(x1 / nw) * 100}%`;
      marker.style.top = `${(y1 / nh) * 100}%`;
      marker.style.width = `${((x2 - x1) / nw) * 100}%`;
      marker.style.height = `${((y2 - y1) / nh) * 100}%`;
      marker.setAttribute("aria-label", `Слот ${slot.slot_index} на скриншоте`);

      const tag = document.createElement("span");
      tag.className = "slot-marker-tag";
      tag.textContent = String(slot.slot_index);
      marker.appendChild(tag);

      marker.addEventListener("click", (e) => {
        e.stopPropagation();
        focusSlot(index, { scroll: true });
      });
      marker.addEventListener("mouseenter", () => setActiveSlot(index));
      marker.addEventListener("mouseleave", () => setActiveSlot(null));

      els.slotMarkers.appendChild(marker);
    });

    els.slotMarkers.classList.toggle("hidden", !els.slotMarkers.childElementCount);
  }

  function syncCountsFromSlots() {
    const totals = { huge: 0, large: 0, other: 0 };
    for (const slot of detectedSlots) {
      if (totals[slot.category] !== undefined) {
        totals[slot.category] += Math.max(0, parseInt(slot.count, 10) || 0);
      }
    }
    for (const cat of CATEGORIES) {
      els.qtys[cat].value = String(totals[cat]);
    }
    recalculateTotals();
  }

  function renderSlots() {
    els.slotsGrid.innerHTML = "";
    if (!detectedSlots.length) {
      els.slotsSection.classList.add("hidden");
      els.reviewBadge.classList.add("hidden");
      els.slotMarkers.innerHTML = "";
      els.slotMarkers.classList.add("hidden");
      els.dropArea.classList.remove("has-slots");
      document.body.classList.remove("slots-visible");
      return;
    }

    els.dropArea.classList.add("has-slots");
    document.body.classList.add("slots-visible");
    setSlotsCollapsed(false);
    els.slotsSection.classList.remove("hidden");
    els.slotsTitle.textContent = `Слоты: ${detectedSlots.length}`;

    const reviewCount = detectedSlots.filter((s) => s.needs_review).length;
    if (reviewCount > 0) {
      els.reviewBadge.textContent = `Проверить: ${reviewCount}`;
      els.reviewBadge.title = `Требуют проверки: ${reviewCount}`;
      els.reviewBadge.classList.remove("hidden");
    } else {
      els.reviewBadge.classList.add("hidden");
      els.reviewBadge.removeAttribute("title");
    }

    detectedSlots.forEach((slot, index) => {
      const card = document.createElement("div");
      card.className = `slot-item${slot.needs_review ? " slot-review" : ""}`;
      card.dataset.slotIndex = String(index);

      const top = document.createElement("div");
      top.className = "slot-top";

      if (slot.thumbnail_data_url) {
        const img = document.createElement("img");
        img.className = "slot-thumb";
        img.src = slot.thumbnail_data_url;
        img.alt = `Слот ${slot.slot_index}`;
        top.appendChild(img);
      }

      const meta = document.createElement("div");
      meta.className = "slot-meta";
      const weightText = `${formatNumber(slot.count * WEIGHT_PER_GIFT_G)} г`;
      meta.innerHTML = `
        <strong>Слот #${slot.slot_index}</strong>
        <span>${weightText} • OCR ${Math.round((slot.ocr_confidence || 0) * 100)}%</span>
      `;
      const metaLine = meta.querySelector("span");
      top.appendChild(meta);
      card.appendChild(top);

      const controls = document.createElement("div");
      controls.className = "slot-controls";

      const select = document.createElement("select");
      select.setAttribute("aria-label", `Категория слота ${slot.slot_index}`);
      [
        { value: "huge", label: "Огромный" },
        { value: "large", label: "Большой" },
        { value: "other", label: "Остальные" },
      ].forEach((opt) => {
        const option = document.createElement("option");
        option.value = opt.value;
        option.textContent = opt.label;
        if (opt.value === slot.category) option.selected = true;
        select.appendChild(option);
      });

      const countInput = document.createElement("input");
      countInput.type = "number";
      countInput.min = "0";
      countInput.step = "1";
      countInput.value = String(slot.count);
      countInput.setAttribute("aria-label", `Количество в слоте ${slot.slot_index}`);

      select.addEventListener("change", () => {
        detectedSlots[index].category = select.value;
        detectedSlots[index].needs_review = false;
        card.classList.remove("slot-review");
        card.querySelector(".slot-warning")?.remove();
        const marker = els.slotMarkers.querySelector(`.slot-marker[data-slot-index="${index}"]`);
        marker?.classList.remove("is-review");
        const remainingReview = detectedSlots.filter((s) => s.needs_review).length;
        if (remainingReview > 0) {
          els.reviewBadge.textContent = `Проверить: ${remainingReview}`;
          els.reviewBadge.title = `Требуют проверки: ${remainingReview}`;
          els.reviewBadge.classList.remove("hidden");
        } else {
          els.reviewBadge.classList.add("hidden");
          els.reviewBadge.removeAttribute("title");
        }
        syncCountsFromSlots();
      });

      countInput.addEventListener("input", () => {
        const val = Math.max(0, parseInt(countInput.value, 10) || 0);
        detectedSlots[index].count = val;
        metaLine.textContent = `${formatNumber(val * WEIGHT_PER_GIFT_G)} г • OCR ${Math.round((slot.ocr_confidence || 0) * 100)}%`;
        syncCountsFromSlots();
      });

      controls.appendChild(select);
      controls.appendChild(countInput);
      card.appendChild(controls);

      if (slot.needs_review && slot.review_reasons && slot.review_reasons.length) {
        const warn = document.createElement("div");
        warn.className = "slot-warning";
        warn.textContent = `⚠ ${slot.review_reasons.join("; ")}`;
        card.appendChild(warn);
      }

      card.addEventListener("mouseenter", () => setActiveSlot(index));
      card.addEventListener("mouseleave", () => setActiveSlot(null));
      card.addEventListener("focusin", () => setActiveSlot(index));

      els.slotsGrid.appendChild(card);
    });

    renderSlotMarkers();
  }

  async function checkBackendHealth() {
    const base = getApiBase();
    els.backendPill.className = "status-pill status-checking";
    els.backendStatusText.textContent = "Проверка OCR-движка…";

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${base}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      backendOnline = true;
      const tmplCount = data?.templates_loaded?.total ?? 0;
      els.backendPill.className = "status-pill status-online";
      els.backendStatusText.textContent =
        tmplCount > 0
          ? `Локальный OCR онлайн (эталонов: ${tmplCount})`
          : "Локальный OCR онлайн";
    } catch {
      backendOnline = false;
      els.backendPill.className = "status-pill status-online";
      els.backendStatusText.textContent = "OCR в браузере (онлайн)";
    }
  }

  function applyAnalysisResult(data) {
    detectedSlots = Array.isArray(data.slots) ? data.slots : [];

    for (const cat of CATEGORIES) {
      const val = data.counts?.[cat] ?? 0;
      els.qtys[cat].value = String(val);
    }
    recalculateTotals();
    renderSlots();

    const engineNote = data.engine === "browser-tesseract" ? " (в браузере)" : "";

    if (data.slots_detected === 0) {
      showBanner(
        "Слоты с подарками не найдены. Попробуйте вставить более чёткий фрагмент инвентаря или введите количество вручную.",
        "warn"
      );
    } else if (data.needs_review_count > 0) {
      showBanner(
        `Распознано слотов: ${data.slots_detected}${engineNote} (всего ${data.total_gifts} шт.). Подсвечено для проверки: ${data.needs_review_count}.`,
        "warn"
      );
    } else {
      showBanner(
        `Успешно распознано слотов: ${data.slots_detected}${engineNote} • Всего подарков: ${data.total_gifts} шт. (${data.total_weight_kg} кг).`,
        "ok"
      );
    }
  }

  async function handleImageFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      showBanner("Пожалуйста, выберите или вставьте изображение (PNG, JPG, WEBP, BMP).", "error");
      return;
    }

    if (currentPreviewUrl) {
      URL.revokeObjectURL(currentPreviewUrl);
    }
    currentPreviewUrl = URL.createObjectURL(file);
    clearSlotsUI();
    els.previewImg.src = currentPreviewUrl;
    els.dropPlaceholder.classList.add("hidden");
    els.previewContainer.classList.remove("hidden");
    els.clearScreenshotBtn.classList.remove("hidden");
    hideBanner();

    if (els.analyzeStatusText) {
      els.analyzeStatusText.textContent = "Распознавание слотов и чисел…";
    }
    els.analyzeOverlay.classList.remove("hidden");

    try {
      let data = null;

      if (backendOnline) {
        try {
          const formData = new FormData();
          formData.append("file", file, file.name || "screenshot.png");
          const res = await fetch(`${getApiBase()}/api/analyze`, {
            method: "POST",
            body: formData,
          });
          if (!res.ok) {
            let detail = `Ошибка сервера (${res.status})`;
            try {
              const errJson = await res.json();
              if (errJson.detail) detail = errJson.detail;
            } catch {
              // ignore
            }
            throw new Error(detail);
          }
          data = await res.json();
        } catch {
          // Fallback to browser OCR if backend became unreachable
          backendOnline = false;
          els.backendPill.className = "status-pill status-online";
          els.backendStatusText.textContent = "OCR в браузере (онлайн)";
        }
      }

      if (!data) {
        if (!window.BrowserGiftOCR) {
          throw new Error("Модуль браузерного OCR не загрузился.");
        }
        data = await window.BrowserGiftOCR.analyzeImage(file, (statusMsg) => {
          if (els.analyzeStatusText) {
            els.analyzeStatusText.textContent = statusMsg;
          }
        });
      }

      applyAnalysisResult(data);
      playDoneSound();
    } catch (err) {
      showBanner(err?.message || "Не удалось распознать скриншот.", "error");
    } finally {
      els.analyzeOverlay.classList.add("hidden");
    }
  }

  // Subtle UI click sound on buttons & toggles
  document.addEventListener("click", (e) => {
    const target = e.target.closest("button, summary, .yt-banner");
    if (!target) return;
    if (target.id === "clear-screenshot-btn" || target.id === "reset-counts-btn") {
      playClickSound(480);
    } else {
      playClickSound(640);
    }
  });

  // Global Ctrl+V paste support
  document.addEventListener("paste", (event) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          event.preventDefault();
          handleImageFile(blob);
          return;
        }
      }
    }
  });

  // Drag & Drop
  ["dragenter", "dragover"].forEach((evt) => {
    els.dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.dropZone.classList.add("drag-over");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    els.dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.dropZone.classList.remove("drag-over");
    });
  });

  els.dropZone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleImageFile(file);
  });

  els.pickFileBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    els.fileInput.click();
  });

  els.dropZone.addEventListener("click", (e) => {
    if (e.target === els.dropZone || e.target.closest("#drop-placeholder")) {
      els.fileInput.click();
    }
  });

  els.fileInput.addEventListener("change", () => {
    const file = els.fileInput.files?.[0];
    if (file) handleImageFile(file);
  });

  els.clearScreenshotBtn.addEventListener("click", clearScreenshotAndResults);
  els.resetCountsBtn.addEventListener("click", resetCountsOnly);
  els.slotsToggleBtn.addEventListener("click", () => {
    setSlotsCollapsed(!els.slotsSection.classList.contains("is-collapsed"));
  });
  els.previewImg.addEventListener("load", () => {
    if (detectedSlots.length) renderSlotMarkers();
  });

  for (const cat of CATEGORIES) {
    els.prices[cat].addEventListener("input", () => {
      savePrices();
      recalculateTotals();
    });
    els.qtys[cat].addEventListener("input", recalculateTotals);
  }

  els.apiSaveBtn.addEventListener("click", () => {
    const val = getApiBase();
    localStorage.setItem(STORAGE_API_KEY, val);
    checkBackendHealth();
  });

  // Ambient snowfall effect
  function initSnowfall() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = document.getElementById("snow-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const flakes = Array.from({ length: 48 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1 + Math.random() * 2.2,
      speedY: 0.35 + Math.random() * 0.75,
      drift: (Math.random() - 0.5) * 0.4,
      alpha: 0.25 + Math.random() * 0.45,
    }));

    window.addEventListener("resize", () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    function tick() {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.speedY;
        f.x += f.drift;
        if (f.y > height + 5) {
          f.y = -5;
          f.x = Math.random() * width;
        }
        if (f.x > width + 5) f.x = -5;
        if (f.x < -5) f.x = width + 5;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(230, 244, 255, ${f.alpha})`;
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // --- Auction market prices ---

  function setMarketStatus(text, kind = "loading") {
    els.marketStatus.textContent = text;
    els.marketStatus.className = `market-status market-status-${kind}`;
  }

  function formatPrice(value) {
    if (!Number.isFinite(value)) return "—";
    return `${formatNumber(value)} ₽`;
  }

  function renderMarket(data) {
    els.marketList.innerHTML = "";
    const gifts = Array.isArray(data?.gifts) ? data.gifts : [];
    if (!gifts.length) {
      setMarketStatus("Нет данных о ценах.", "error");
      return;
    }

    let pricedCount = 0;

    gifts.forEach((gift) => {
      const row = document.createElement("div");
      row.className = "market-row";

      const info = document.createElement("div");
      const name = document.createElement("span");
      name.className = "market-row-name";
      name.textContent = gift.name || gift.category;

      const meta = document.createElement("span");
      meta.className = "market-row-meta";
      if (gift.status === "no_id") {
        meta.textContent = "id предмета не задан в auction-config.json";
      } else if (gift.status === "no_data") {
        meta.textContent = gift.note || "нет активных лотов";
      } else {
        const parts = [];
        if (gift.lots) {
          parts.push(`лотов: ${formatNumber(gift.lots)}${gift.lots_capped ? "+" : ""}`);
        }
        if (gift.week_sales) {
          parts.push(`сделок за 7 дн.: ${formatNumber(gift.week_sales)}`);
        }
        if (gift.note) parts.push(gift.note);
        meta.textContent = parts.length ? parts.join(" • ") : "цена за 1 шт.";
      }

      info.appendChild(name);
      info.appendChild(meta);

      // For a category with several gifts (e.g. "other") show all variants.
      const variants = Array.isArray(gift.variants) ? gift.variants : [];
      if (variants.length > 1) {
        const breakdown = document.createElement("span");
        breakdown.className = "market-row-meta market-row-variants";
        breakdown.textContent = variants
          .map((v) => {
            const shortName = String(v.name || "").replace(/\s+подарок$/i, "");
            return `${shortName}: ${Number.isFinite(v.price) ? formatPrice(v.price) : "нет данных"}`;
          })
          .join(" • ");
        info.appendChild(breakdown);
      }

      const priceWrap = document.createElement("div");
      priceWrap.className = "market-row-price-wrap";
      const price = document.createElement("div");
      const hasPrice = Number.isFinite(gift.price);
      price.className = `market-row-price${hasPrice ? "" : " is-empty"}`;
      price.textContent = hasPrice ? formatPrice(gift.price) : "нет данных";
      priceWrap.appendChild(price);
      if (hasPrice) {
        const priceNote = document.createElement("span");
        priceNote.className = "market-row-price-note";
        priceNote.textContent = gift.price_kind === "min" ? "мин. цена" : "средняя за 7 дн.";
        priceWrap.appendChild(priceNote);
        pricedCount += 1;
      }

      row.appendChild(info);
      row.appendChild(priceWrap);
      els.marketList.appendChild(row);
    });

    const fetchedAt = data.fetched_at ? new Date(data.fetched_at * 1000) : null;
    const timeNote = fetchedAt
      ? `обновлено ${fetchedAt.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`
      : "";

    if (pricedCount === 0) {
      setMarketStatus(
        "Цены недоступны: проверьте игровые id подарков в auction-config.json (см. README).",
        "warn"
      );
      els.marketApplyBtn.disabled = true;
    } else {
      const parts = [`Цен с аукциона: ${pricedCount} из ${gifts.length}`];
      if (timeNote) parts.push(timeNote);
      setMarketStatus(parts.join(" • "), "ok");
      els.marketApplyBtn.disabled = false;
    }
  }

  async function loadMarketPrices(force = false) {
    setMarketStatus("Загрузка цен…", "loading");
    els.marketList.innerHTML = "";

    // 1) Static snapshot generated at build time (works on GitHub Pages without a backend).
    try {
      const url = force
        ? `auction-prices.json?t=${Date.now()}`
        : "auction-prices.json";
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        marketPrices = data;
        renderMarket(data);
        return;
      }
    } catch {
      // fall through to the live backend below
    }

    // 2) Live backend endpoint (local start.bat or a deployed API).
    try {
      const res = await fetch(`${getApiBase()}/api/auction/gifts`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        marketPrices = data;
        renderMarket(data);
        return;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch {
      setMarketStatus("Не удалось загрузить цены аукциона.", "error");
      els.marketApplyBtn.disabled = true;
    }
  }

  function applyMarketPrices() {
    if (!marketPrices || !Array.isArray(marketPrices.gifts)) return;
    for (const gift of marketPrices.gifts) {
      const cat = gift.category;
      if (!CATEGORIES.includes(cat)) continue;
      if (!Number.isFinite(gift.price)) continue;
      els.prices[cat].value = String(gift.price);
    }
    savePrices();
    recalculateTotals();
    playDoneSound();
  }

  els.marketRefreshBtn.addEventListener("click", () => loadMarketPrices(true));
  els.marketApplyBtn.addEventListener("click", applyMarketPrices);

  // Init
  els.apiBaseInput.value = getDefaultApiBase();
  loadPrices();
  recalculateTotals();
  checkBackendHealth();
  loadMarketPrices();
  initSnowfall();
})();
