/* 2026 Travel Wrapped Studio — Interactive Storyboard Controller, IndexedDB Drafts & Live Preview */
(function () {
  const DB_NAME = 'travel_wrapped_2026_db';
  const STORE_NAME = 'drafts';
  const DRAFT_KEY = 'active_project_v1';

  const uid = () => 'id_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  function buildSampleProject() {
    const TC = window.TravelCities;
    return {
      yearLabel: '2026',
      reelTitle: 'OUR 2026 MEMORIES',
      travelersSubtitle: 'Every flight, landmark & memory together',
      homeCity: 'SIN',
      secPerPhoto: 1.5,
      closingBanner: 'Grateful for Every Memory in 2026!',
      musicMode: 'builtin',
      customCities: [],
      trips: [
        {
          id: uid(),
          fromCode: 'SIN',
          destCode: 'DPS',
          viaCode: '',
          mode: 'roundtrip',
          distanceKm: TC.computeTripDistanceKm('SIN', 'DPS', '', 'roundtrip'),
          autoDistance: true,
          dates: 'MAR 14 – 19',
          title: 'Golden Cliffs & Sunset Surf in Bali',
          locationLabel: 'Uluwatu & Canggu, Bali',
          tags: '🌊 Uluwatu Cliffs, 🌅 Sunset Surf, 🥥 Coastal Cafes',
          heroIndex: 0,
          expanded: true,
          photos: [
            {
              id: uid(),
              src: 'assets/demo/bali.jpg',
              caption: 'Golden-hour ocean breeze above Bali’s limestone cliffs',
              panX: 0,
              panY: -18,
              fitMode: 'cover'
            }
          ]
        },
        {
          id: uid(),
          fromCode: 'SIN',
          destCode: 'KYO',
          viaCode: 'OSA',
          mode: 'roundtrip',
          distanceKm: TC.computeTripDistanceKm('SIN', 'KYO', 'OSA', 'roundtrip'),
          autoDistance: true,
          dates: 'OCT 22 – NOV 1',
          title: 'Crimson Autumn Maples Across Kyoto',
          locationLabel: 'Higashiyama & Arashiyama, Kyoto',
          tags: '🍁 Autumn Maples, ⛩️ Lantern Alleys, 🍵 Matcha Stops',
          heroIndex: 0,
          expanded: false,
          photos: [
            {
              id: uid(),
              src: 'assets/demo/kyoto.jpg',
              caption: 'Evening lantern glow down Kyoto’s historic wooden streets',
              panX: 0,
              panY: -18,
              fitMode: 'cover'
            }
          ]
        },
        {
          id: uid(),
          fromCode: 'SIN',
          destCode: 'INT',
          viaCode: 'ZRH',
          mode: 'roundtrip',
          distanceKm: TC.computeTripDistanceKm('SIN', 'INT', 'ZRH', 'roundtrip'),
          autoDistance: true,
          dates: 'DEC 16 – 26',
          title: 'Alpine Trains & Turquoise Lakes',
          locationLabel: 'Interlaken & Lauterbrunnen, Switzerland',
          tags: '🏔️ Jungfrau Peaks, 🚆 Panoramic Rail, ❄️ Winter Chalets',
          heroIndex: 0,
          expanded: false,
          photos: [
            {
              id: uid(),
              src: 'assets/demo/swiss.jpg',
              caption: 'Scenic mountain railway winding past snow-dusted Alpine peaks',
              panX: 0,
              panY: -18,
              fitMode: 'cover'
            }
          ]
        }
      ]
    };
  }

  function buildBlankProject(homeCity = 'SIN') {
    const TC = window.TravelCities;
    const defaultDest = homeCity === 'SIN' ? 'TYO' : 'SIN';
    return {
      yearLabel: '2026',
      reelTitle: 'MY 2026 TRAVELS',
      travelersSubtitle: 'Every mile & memory from 2026',
      homeCity,
      secPerPhoto: 1.5,
      closingBanner: 'Here’s to More Adventures in 2027!',
      musicMode: 'builtin',
      customCities: [],
      trips: [
        {
          id: uid(),
          fromCode: homeCity,
          destCode: defaultDest,
          viaCode: '',
          mode: 'roundtrip',
          distanceKm: TC.computeTripDistanceKm(homeCity, defaultDest, '', 'roundtrip'),
          autoDistance: true,
          dates: 'JAN 2026',
          title: `First Adventure in ${TC.CITY_DB[defaultDest].name}`,
          locationLabel: `${TC.CITY_DB[defaultDest].name}, ${TC.CITY_DB[defaultDest].country}`,
          tags: '',
          heroIndex: 0,
          expanded: true,
          photos: []
        }
      ]
    };
  }

  // IndexedDB helpers for persisting large multi-photo drafts locally
  function openDraftDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveDraftToIDB(project) {
    try {
      const db = await openDraftDB();
      const serializable = serializeProject(project);
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(serializable, DRAFT_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (_) {}
  }

  async function loadDraftFromIDB() {
    try {
      const db = await openDraftDB();
      const res = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const g = tx.objectStore(STORE_NAME).get(DRAFT_KEY);
        g.onsuccess = () => resolve(g.result || null);
        g.onerror = () => reject(g.error);
      });
      db.close();
      return res;
    } catch (_) {
      return null;
    }
  }

  function serializeProject(project) {
    const customCities = [];
    const seenCodes = new Set();
    const checkCode = (code) => {
      if (!code || seenCodes.has(code)) return;
      seenCodes.add(code);
      if (String(code).startsWith('GEO_') && window.TravelCities.CITY_DB[code]) {
        customCities.push(window.TravelCities.CITY_DB[code]);
      }
    };
    checkCode(project.homeCity);
    (project.trips || []).forEach((t) => {
      checkCode(t.fromCode);
      checkCode(t.destCode);
      checkCode(t.viaCode);
    });

    return {
      yearLabel: project.yearLabel,
      reelTitle: project.reelTitle,
      travelersSubtitle: project.travelersSubtitle,
      homeCity: project.homeCity,
      secPerPhoto: project.secPerPhoto,
      closingBanner: project.closingBanner,
      musicMode: project.musicMode === 'custom' ? 'builtin' : project.musicMode,
      customCities,
      trips: (project.trips || []).map((t) => ({
        id: t.id,
        fromCode: t.fromCode,
        destCode: t.destCode,
        viaCode: t.viaCode || '',
        mode: t.mode || 'roundtrip',
        distanceKm: Number(t.distanceKm) || 0,
        autoDistance: !!t.autoDistance,
        dates: t.dates || '',
        title: t.title || '',
        locationLabel: t.locationLabel || '',
        tags: t.tags || '',
        heroIndex: Number(t.heroIndex) || 0,
        expanded: !!t.expanded,
        photos: (t.photos || []).map((p) => ({
          id: p.id,
          src: p.src,
          caption: p.caption || '',
          panX: Number(p.panX) || 0,
          panY: Number.isFinite(Number(p.panY)) ? Number(p.panY) : -18,
          fitMode: p.fitMode === 'wide' ? 'wide' : 'cover'
        }))
      }))
    };
  }

  async function hydratePhotoElement(photo) {
    if (!photo || !photo.src) return photo;
    if (photo.imgEl && photo.imgEl.complete && photo.imgEl.naturalWidth) return photo;
    await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        photo.imgEl = img;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = photo.src;
    });
    return photo;
  }

  async function hydrateProjectImages(project) {
    if (Array.isArray(project.customCities)) {
      project.customCities.forEach((c) => window.TravelCities.registerCustomCity(c));
    }
    const jobs = [];
    (project.trips || []).forEach((t) => {
      (t.photos || []).forEach((p) => jobs.push(hydratePhotoElement(p)));
    });
    await Promise.all(jobs);
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (_) {}
    }
  }

  async function normalizeUploadedImage(file) {
    const MAX_EDGE = 1600;
    let source = null;
    let sw = 0;
    let sh = 0;

    if (typeof createImageBitmap === 'function') {
      try {
        source = await createImageBitmap(file, { imageOrientation: 'from-image' });
        sw = source.width;
        sh = source.height;
      } catch (_) {
        source = null;
      }
    }

    if (!source) {
      const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(file);
      });
      source = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = (e) => reject(e);
        im.src = dataUrl;
      });
      sw = source.naturalWidth;
      sh = source.naturalHeight;
    }

    const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh));
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    const oc = document.createElement('canvas');
    oc.width = dw;
    oc.height = dh;
    const octx = oc.getContext('2d');
    octx.drawImage(source, 0, 0, dw, dh);
    if (source && typeof source.close === 'function') source.close();

    const jpegDataUrl = oc.toDataURL('image/jpeg', 0.90);
    const photo = {
      id: uid(),
      src: jpegDataUrl,
      caption: '',
      panX: 0,
      panY: -18,
      fitMode: 'cover'
    };
    await hydratePhotoElement(photo);
    return photo;
  }

  function formatTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = (s - mins * 60).toFixed(1);
    return `${mins}:${rem.padStart(4, '0')}`;
  }

  function formatShortDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const mins = Math.floor(s / 60);
    const rem = String(s % 60).padStart(2, '0');
    return `${mins}:${rem}`;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Studio Application State
  const canvas = document.getElementById('previewCanvas');
  const renderer = new window.WrappedRenderer(canvas);

  const state = {
    project: null,
    currentTime: 0,
    isPlaying: false,
    playLastWall: 0,
    rafId: 0,
    customAudioBuffer: null,
    customAudioUrl: null,
    customAudioFileName: '',
    previewAudioEl: new Audio(),
    saveTimer: null,
    exportAbort: null,
    lastExportBlob: null,
    lastExportFileName: '2026_Travel_Wrapped_1080x1920.mp4'
  };

  state.previewAudioEl.preload = 'auto';
  state.previewAudioEl.src = 'assets/audio/for_life_cc.mp3';

  function scheduleDraftSave() {
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      if (state.project) saveDraftToIDB(state.project);
    }, 550);
  }

  function syncPreviewAudioSrc() {
    const mode = state.project ? state.project.musicMode : 'builtin';
    if (mode === 'none') {
      state.previewAudioEl.pause();
      return;
    }
    const desired = mode === 'custom' && state.customAudioUrl ? state.customAudioUrl : 'assets/audio/for_life_cc.mp3';
    if (!state.previewAudioEl.src.endsWith(desired) && state.previewAudioEl.src !== desired) {
      state.previewAudioEl.src = desired;
    }
  }

  function updateStatsAndStage(keepTime = true) {
    const tl = renderer.compileTimeline(state.project);
    const totalPhotos = (state.project.trips || []).reduce((sum, t) => sum + (t.photos ? t.photos.length : 0), 0);

    document.getElementById('statTotalKm').textContent = `${Math.round(tl.totalKm).toLocaleString('en-US')} KM`;
    document.getElementById('statTrips').textContent = String(tl.totalTrips);
    document.getElementById('statCountries').textContent = String(tl.destinationCount);
    document.getElementById('statPhotos').textContent = String(totalPhotos);
    document.getElementById('statDuration').textContent = formatShortDuration(tl.totalDuration);

    const scrubber = document.getElementById('timelineScrubber');
    scrubber.max = String(tl.totalDuration);
    if (!keepTime || state.currentTime > tl.totalDuration) {
      state.currentTime = 0;
    }
    scrubber.value = String(state.currentTime);
    renderCurrentPreviewFrame();
  }

  function renderCurrentPreviewFrame() {
    const tl = renderer.timeline;
    if (!tl) return;
    renderer.renderAtTime(state.currentTime, false);
    document.getElementById('timecodeReadout').textContent = `${formatTime(state.currentTime)} / ${formatTime(tl.totalDuration)}`;
    document.getElementById('timelineScrubber').value = String(state.currentTime);
  }

  function stopPlayback() {
    state.isPlaying = false;
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = 0;
    state.previewAudioEl.pause();
    document.getElementById('btnPlayPause').textContent = '▶ Play Preview';
  }

  function startPlayback() {
    const tl = renderer.timeline;
    if (!tl) return;
    if (state.currentTime >= tl.totalDuration - 0.08) {
      state.currentTime = 0;
    }
    state.isPlaying = true;
    state.playLastWall = performance.now();
    document.getElementById('btnPlayPause').textContent = '⏸ Pause';

    syncPreviewAudioSrc();
    if (state.project.musicMode !== 'none') {
      try {
        const aDur = state.previewAudioEl.duration;
        if (Number.isFinite(aDur) && aDur > 0) {
          state.previewAudioEl.currentTime = state.currentTime % aDur;
        } else {
          state.previewAudioEl.currentTime = state.currentTime;
        }
        state.previewAudioEl.volume = 1;
        state.previewAudioEl.loop = true;
        state.previewAudioEl.play().catch(() => {});
      } catch (_) {}
    }

    const tick = (now) => {
      if (!state.isPlaying) return;
      const dt = Math.min(0.1, (now - state.playLastWall) / 1000);
      state.playLastWall = now;
      state.currentTime += dt;

      const dur = renderer.timeline ? renderer.timeline.totalDuration : 10;
      // Live S-curve volume fade-out over the last 2.6s
      if (state.project.musicMode !== 'none' && !state.previewAudioEl.paused) {
        const rem = dur - state.currentTime;
        const fadeWindow = Math.min(2.6, dur * 0.25);
        if (rem < fadeWindow && rem > 0) {
          const u = 1 - rem / fadeWindow;
          state.previewAudioEl.volume = clampVol(0.5 * (1 + Math.cos(Math.PI * u)));
        } else {
          state.previewAudioEl.volume = 1;
        }
      }

      if (state.currentTime >= dur) {
        state.currentTime = dur - 0.001;
        renderCurrentPreviewFrame();
        stopPlayback();
        return;
      }

      renderCurrentPreviewFrame();
      state.rafId = requestAnimationFrame(tick);
    };

    state.rafId = requestAnimationFrame(tick);
  }

  function clampVol(v) {
    return Math.max(0, Math.min(1, v));
  }

  function jumpPreviewToTripPhoto(tripIdx, photoIdx = -1) {
    const tl = renderer.timeline;
    if (!tl || !tl.legs[tripIdx]) return;
    stopPlayback();
    const leg = tl.legs[tripIdx];
    if (photoIdx < 0) {
      state.currentTime = leg.start + (leg.flyEnd - leg.start) * 0.55;
    } else {
      const count = Math.max(1, leg.photos.length);
      const highDur = leg.end - leg.flyEnd;
      state.currentTime = leg.flyEnd + highDur * ((photoIdx + 0.45) / count);
    }
    renderCurrentPreviewFrame();
  }

  // City Combobox Attachment (instant local 140+ cities + debounced global Open-Meteo geocoding)
  function attachCityCombobox(inputEl, dropdownEl, currentCodeGetter, onSelectCity, allowEmpty = false) {
    let debounceTimer = null;

    const formatCityDisplay = (code) => {
      if (!code) return '';
      const c = window.TravelCities.CITY_DB[code];
      return c ? `${c.flag} ${c.name}, ${c.country}` : code;
    };

    inputEl.value = formatCityDisplay(currentCodeGetter());

    const renderOptions = (cities, showClear) => {
      dropdownEl.innerHTML = '';
      if (showClear) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'city-option';
        clearBtn.innerHTML = `<span>No stopover (direct)</span><span class="city-option-sub">Clear</span>`;
        clearBtn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          inputEl.value = '';
          dropdownEl.classList.remove('open');
          onSelectCity(null);
        });
        dropdownEl.appendChild(clearBtn);
      }
      if (!cities.length) {
        const empty = document.createElement('div');
        empty.style.padding = '8px 10px';
        empty.style.fontSize = '0.8rem';
        empty.style.color = 'var(--text-muted)';
        empty.textContent = 'Type any city name worldwide…';
        dropdownEl.appendChild(empty);
      } else {
        cities.forEach((city) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'city-option';
          const codeLabel = String(city.code).startsWith('GEO_') ? city.iso2 : city.code;
          btn.innerHTML = `<span>${escapeHtml(city.flag)} ${escapeHtml(city.name)}</span><span class="city-option-sub">${escapeHtml(city.country)} · ${escapeHtml(codeLabel)}</span>`;
          btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            window.TravelCities.registerCustomCity(city);
            inputEl.value = formatCityDisplay(city.code);
            dropdownEl.classList.remove('open');
            onSelectCity(city);
          });
          dropdownEl.appendChild(btn);
        });
      }
      dropdownEl.classList.add('open');
    };

    inputEl.addEventListener('focus', () => {
      inputEl.select();
      const local = window.TravelCities.searchLocalCities('', 10);
      renderOptions(local, allowEmpty && !!currentCodeGetter());
    });

    inputEl.addEventListener('input', () => {
      const q = inputEl.value.trim();
      if (allowEmpty && !q) {
        onSelectCity(null);
      }
      const local = window.TravelCities.searchLocalCities(q, 8);
      renderOptions(local, allowEmpty);

      if (debounceTimer) clearTimeout(debounceTimer);
      if (q.length >= 2) {
        debounceTimer = setTimeout(async () => {
          const remote = await window.TravelCities.searchRemoteCities(q);
          if (document.activeElement !== inputEl) return;
          const seen = new Set(local.map((c) => `${c.name.toLowerCase()}_${c.iso2}`));
          const merged = [...local];
          remote.forEach((rc) => {
            const key = `${rc.name.toLowerCase()}_${rc.iso2}`;
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(rc);
            }
          });
          renderOptions(merged.slice(0, 11), allowEmpty);
        }, 260);
      }
    });

    inputEl.addEventListener('blur', () => {
      setTimeout(() => {
        dropdownEl.classList.remove('open');
        const code = currentCodeGetter();
        inputEl.value = code ? formatCityDisplay(code) : '';
      }, 140);
    });
  }

  function syncTopSettingsInputs() {
    const p = state.project;
    document.getElementById('inpReelTitle').value = p.reelTitle || '';
    document.getElementById('inpTravelers').value = p.travelersSubtitle || '';
    document.getElementById('inpYearLabel').value = p.yearLabel || '2026';
    document.getElementById('selPace').value = String(p.secPerPhoto || 1.5);
    document.getElementById('inpClosingBanner').value = p.closingBanner || '';
    document.getElementById('selMusicMode').value = p.musicMode || 'builtin';
    document.getElementById('customAudioBox').style.display = p.musicMode === 'custom' ? 'flex' : 'none';
    document.getElementById('customAudioName').textContent =
      state.customAudioFileName || 'No custom audio selected (using built-in track)';

    const homeInp = document.getElementById('inpHomeCity');
    const c = window.TravelCities.CITY_DB[p.homeCity];
    if (c) homeInp.value = `${c.flag} ${c.name}, ${c.country}`;
  }

  function updateTripCardSummaryInPlace(cardEl, trip, idx) {
    const TC = window.TravelCities;
    const fromC = TC.CITY_DB[trip.fromCode] || TC.CITY_DB[state.project.homeCity] || TC.CITY_DB.SIN;
    const destC = TC.CITY_DB[trip.destCode] || fromC;
    const viaC = trip.viaCode ? TC.CITY_DB[trip.viaCode] : null;
    const routeText = viaC
      ? `${fromC.flag} ${fromC.name} ➔ ${viaC.flag} ${viaC.name} ➔ ${destC.flag} ${destC.name}`
      : `${fromC.flag} ${fromC.name} ➔ ${destC.flag} ${destC.name}`;

    const badge = cardEl.querySelector('.trip-index-badge');
    if (badge) badge.textContent = String(idx + 1).padStart(2, '0');
    const titleEl = cardEl.querySelector('.trip-route-title');
    if (titleEl) titleEl.textContent = routeText;
    const metaEl = cardEl.querySelector('.trip-meta-line');
    if (metaEl) {
      const pCount = (trip.photos || []).length;
      metaEl.textContent = `${trip.dates || '2026'} · +${Math.round(Number(trip.distanceKm) || 0).toLocaleString('en-US')} km · ${pCount} ${pCount === 1 ? 'photo' : 'photos'}`;
    }
  }

  function renderTripsList() {
    const container = document.getElementById('tripsContainer');
    container.innerHTML = '';
    const trips = state.project.trips || [];

    if (trips.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-trips-state';
      empty.innerHTML = `
        <h4>No trips added yet</h4>
        <p>Add your first 2026 trip to plot your animated flight arc and upload highlight photos.</p>
        <button type="button" class="btn btn-primary btn-sm" id="btnAddFirstTrip">+ Add First Trip</button>
      `;
      container.appendChild(empty);
      empty.querySelector('#btnAddFirstTrip').addEventListener('click', addNewTrip);
      return;
    }

    trips.forEach((trip, idx) => {
      const card = document.createElement('article');
      card.className = `trip-item${trip.expanded ? ' expanded active-trip' : ''}`;

      card.innerHTML = `
        <div class="trip-summary-bar">
          <div class="trip-summary-left">
            <span class="trip-index-badge"></span>
            <div class="trip-summary-text">
              <div class="trip-route-title"></div>
              <div class="trip-meta-line"></div>
            </div>
          </div>
          <div class="trip-summary-controls">
            <button type="button" class="icon-btn act-preview" title="Jump preview to this trip">▶</button>
            <button type="button" class="icon-btn act-up" title="Move trip earlier" ${idx === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="icon-btn act-down" title="Move trip later" ${idx === trips.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="icon-btn btn-danger-ghost act-delete" title="Delete trip">✕</button>
          </div>
        </div>

        <div class="trip-body">
          <div class="field-grid-3">
            <div class="field">
              <label>From City</label>
              <div class="city-combobox">
                <input type="text" class="input inp-from" autocomplete="off" placeholder="Origin city…" />
                <div class="city-dropdown dd-from"></div>
              </div>
            </div>
            <div class="field">
              <label>Destination City</label>
              <div class="city-combobox">
                <input type="text" class="input inp-dest" autocomplete="off" placeholder="Destination city…" />
                <div class="city-dropdown dd-dest"></div>
              </div>
            </div>
            <div class="field">
              <label>Stopover / Via (Optional)</label>
              <div class="city-combobox">
                <input type="text" class="input inp-via" autocomplete="off" placeholder="Direct (optional via)…" />
                <div class="city-dropdown dd-via"></div>
              </div>
            </div>
          </div>

          <div class="field-grid-3" style="margin-top:12px;">
            <div class="field">
              <label>Dates Label</label>
              <input type="text" class="input inp-dates" maxlength="32" placeholder="e.g. APR 12 – 20" value="${escapeHtml(trip.dates)}" />
            </div>
            <div class="field">
              <label>Travel Mode</label>
              <select class="select sel-mode">
                <option value="roundtrip" ${trip.mode === 'roundtrip' ? 'selected' : ''}>Round-Trip Flight (2×)</option>
                <option value="oneway" ${trip.mode === 'oneway' ? 'selected' : ''}>One-Way Flight (1×)</option>
                <option value="roadtrip" ${trip.mode === 'roadtrip' ? 'selected' : ''}>Road Trip (2.3×)</option>
              </select>
            </div>
            <div class="field">
              <label>Trip Distance (KM)</label>
              <input type="number" class="input inp-km" min="0" max="200000" step="10" value="${Math.round(Number(trip.distanceKm) || 0)}" />
            </div>
          </div>

          <div class="field-grid" style="margin-top:12px;">
            <div class="field">
              <label>Trip Headline</label>
              <input type="text" class="input inp-title" maxlength="56" placeholder="e.g. Three Weeks Across California" value="${escapeHtml(trip.title)}" />
            </div>
            <div class="field">
              <label>Location Pill</label>
              <input type="text" class="input inp-loc" maxlength="58" placeholder="e.g. Golden Gate · Monterey" value="${escapeHtml(trip.locationLabel)}" />
            </div>
            <div class="field span-2">
              <label>Highlight Tags (comma-separated, up to 3–4)</label>
              <input type="text" class="input inp-tags" maxlength="95" placeholder="e.g. 🌉 Golden Gate, 🚋 Cable Car, 🦦 Monterey Bay" value="${escapeHtml(trip.tags)}" />
            </div>
          </div>

          <div class="photo-dropzone">
            <input type="file" class="inp-photo-files" accept="image/*" multiple hidden />
            <div class="photo-dropzone-title">+ Drop Trip Photos Here or Tap to Select</div>
            <div class="photo-dropzone-sub">Select multiple photos from your Camera Roll · Auto-optimized on your device</div>
          </div>

          <div class="photo-list"></div>
        </div>
      `;

      updateTripCardSummaryInPlace(card, trip, idx);

      // Summary bar expand/collapse
      const summaryBar = card.querySelector('.trip-summary-bar');
      summaryBar.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        trip.expanded = !trip.expanded;
        card.classList.toggle('expanded', trip.expanded);
        card.classList.toggle('active-trip', trip.expanded);
        scheduleDraftSave();
      });

      card.querySelector('.act-preview').addEventListener('click', () => {
        jumpPreviewToTripPhoto(idx, trip.photos.length ? 0 : -1);
        if (window.innerWidth < 980) switchMobileTab('preview');
      });

      card.querySelector('.act-up').addEventListener('click', () => {
        if (idx === 0) return;
        const arr = state.project.trips;
        [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
        renderTripsList();
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      card.querySelector('.act-down').addEventListener('click', () => {
        const arr = state.project.trips;
        if (idx >= arr.length - 1) return;
        [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
        renderTripsList();
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      card.querySelector('.act-delete').addEventListener('click', () => {
        state.project.trips.splice(idx, 1);
        renderTripsList();
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      const recalcDistIfAuto = () => {
        if (trip.autoDistance !== false) {
          trip.distanceKm = window.TravelCities.computeTripDistanceKm(
            trip.fromCode,
            trip.destCode,
            trip.viaCode,
            trip.mode
          );
          card.querySelector('.inp-km').value = String(trip.distanceKm);
        }
      };

      // Attach 3 city comboboxes
      attachCityCombobox(
        card.querySelector('.inp-from'),
        card.querySelector('.dd-from'),
        () => trip.fromCode,
        (city) => {
          if (!city) return;
          trip.fromCode = city.code;
          recalcDistIfAuto();
          updateTripCardSummaryInPlace(card, trip, idx);
          updateStatsAndStage(true);
          jumpPreviewToTripPhoto(idx, -1);
          scheduleDraftSave();
        },
        false
      );

      attachCityCombobox(
        card.querySelector('.inp-dest'),
        card.querySelector('.dd-dest'),
        () => trip.destCode,
        (city) => {
          if (!city) return;
          const prevDest = window.TravelCities.CITY_DB[trip.destCode];
          trip.destCode = city.code;
          if (!trip.locationLabel || (prevDest && trip.locationLabel.includes(prevDest.name))) {
            trip.locationLabel = `${city.name}, ${city.country}`;
            card.querySelector('.inp-loc').value = trip.locationLabel;
          }
          if (!trip.title || (prevDest && trip.title.includes(prevDest.name))) {
            trip.title = `Exploring ${city.name}`;
            card.querySelector('.inp-title').value = trip.title;
          }
          recalcDistIfAuto();
          updateTripCardSummaryInPlace(card, trip, idx);
          updateStatsAndStage(true);
          jumpPreviewToTripPhoto(idx, -1);
          scheduleDraftSave();
        },
        false
      );

      attachCityCombobox(
        card.querySelector('.inp-via'),
        card.querySelector('.dd-via'),
        () => trip.viaCode,
        (city) => {
          trip.viaCode = city ? city.code : '';
          recalcDistIfAuto();
          updateTripCardSummaryInPlace(card, trip, idx);
          updateStatsAndStage(true);
          jumpPreviewToTripPhoto(idx, -1);
          scheduleDraftSave();
        },
        true
      );

      // Text & number inputs update live without losing focus
      card.querySelector('.inp-dates').addEventListener('input', (e) => {
        trip.dates = e.target.value;
        updateTripCardSummaryInPlace(card, trip, idx);
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      card.querySelector('.sel-mode').addEventListener('change', (e) => {
        trip.mode = e.target.value;
        trip.autoDistance = true;
        recalcDistIfAuto();
        updateTripCardSummaryInPlace(card, trip, idx);
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      card.querySelector('.inp-km').addEventListener('input', (e) => {
        trip.distanceKm = Math.max(0, Number(e.target.value) || 0);
        trip.autoDistance = false;
        updateTripCardSummaryInPlace(card, trip, idx);
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      card.querySelector('.inp-title').addEventListener('input', (e) => {
        trip.title = e.target.value;
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      card.querySelector('.inp-loc').addEventListener('input', (e) => {
        trip.locationLabel = e.target.value;
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      card.querySelector('.inp-tags').addEventListener('input', (e) => {
        trip.tags = e.target.value;
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      // Photo dropzone & multi-upload
      const dropzone = card.querySelector('.photo-dropzone');
      const fileInput = card.querySelector('.inp-photo-files');
      const photoListEl = card.querySelector('.photo-list');

      const handleFiles = async (fileList) => {
        const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
        if (!files.length) return;
        dropzone.querySelector('.photo-dropzone-title').textContent = `Optimizing ${files.length} ${files.length === 1 ? 'photo' : 'photos'}…`;
        for (const f of files) {
          try {
            const norm = await normalizeUploadedImage(f);
            trip.photos.push(norm);
          } catch (err) {
            console.warn('Skipped unreadable image:', err);
          }
        }
        dropzone.querySelector('.photo-dropzone-title').textContent = '+ Drop Trip Photos Here or Tap to Select';
        renderPhotoRows(photoListEl, trip, idx, card);
        updateTripCardSummaryInPlace(card, trip, idx);
        updateStatsAndStage(true);
        jumpPreviewToTripPhoto(idx, Math.max(0, trip.photos.length - 1));
        scheduleDraftSave();
      };

      dropzone.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => {
        handleFiles(fileInput.files);
        fileInput.value = '';
      });

      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        if (e.dataTransfer && e.dataTransfer.files) {
          handleFiles(e.dataTransfer.files);
        }
      });

      renderPhotoRows(photoListEl, trip, idx, card);
      container.appendChild(card);
    });
  }

  function renderPhotoRows(photoListEl, trip, tripIdx, cardEl) {
    photoListEl.innerHTML = '';
    const photos = trip.photos || [];
    if (!photos.length) return;

    if (trip.heroIndex >= photos.length || trip.heroIndex < 0) {
      trip.heroIndex = 0;
    }

    photos.forEach((photo, pIdx) => {
      const isHero = pIdx === trip.heroIndex;
      const row = document.createElement('div');
      row.className = 'photo-row';

      const panVal = Number.isFinite(Number(photo.panY)) ? Number(photo.panY) : -18;
      const isWide = photo.fitMode === 'wide';

      row.innerHTML = `
        <div class="photo-thumb-wrap" title="Click to preview this slide">
          <img src="${escapeHtml(photo.src)}" alt="Trip photo ${pIdx + 1}" />
          ${isHero ? '<span class="hero-star-badge" title="Featured in Finale Mosaic">★ Cover</span>' : ''}
        </div>

        <div class="photo-controls-mid">
          <input type="text" class="input inp-photo-cap" maxlength="86" placeholder="Add a short memory caption for this photo…" value="${escapeHtml(photo.caption)}" />
          <div class="photo-framing-row">
            <span>Vertical align</span>
            <input type="range" class="rng-pany" min="-180" max="180" step="4" value="${panVal}" aria-label="Vertical photo alignment" />
            <button type="button" class="fit-toggle-btn ${isWide ? 'active' : ''} act-fit" title="Switch between Full-Screen edge-to-edge and Wide Group uncropped blend">
              ${isWide ? 'Wide Group' : 'Full-Screen'}
            </button>
            <button type="button" class="fit-toggle-btn ${isHero ? 'active' : ''} act-hero" title="Feature this photo on the Finale Mosaic screen">
              ${isHero ? '★ Finale Cover' : '☆ Set Cover'}
            </button>
          </div>
        </div>

        <div class="photo-row-actions">
          <button type="button" class="icon-btn act-p-up" title="Move photo earlier" ${pIdx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="icon-btn act-p-down" title="Move photo later" ${pIdx === photos.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="icon-btn btn-danger-ghost act-p-del" title="Remove photo">✕</button>
        </div>
      `;

      row.querySelector('.photo-thumb-wrap').addEventListener('click', () => {
        jumpPreviewToTripPhoto(tripIdx, pIdx);
      });

      row.querySelector('.inp-photo-cap').addEventListener('focus', () => {
        jumpPreviewToTripPhoto(tripIdx, pIdx);
      });

      row.querySelector('.inp-photo-cap').addEventListener('input', (e) => {
        photo.caption = e.target.value;
        updateStatsAndStage(true);
        jumpPreviewToTripPhoto(tripIdx, pIdx);
        scheduleDraftSave();
      });

      row.querySelector('.rng-pany').addEventListener('input', (e) => {
        photo.panY = Number(e.target.value) || 0;
        updateStatsAndStage(true);
        jumpPreviewToTripPhoto(tripIdx, pIdx);
        scheduleDraftSave();
      });

      row.querySelector('.act-fit').addEventListener('click', () => {
        photo.fitMode = photo.fitMode === 'wide' ? 'cover' : 'wide';
        renderPhotoRows(photoListEl, trip, tripIdx, cardEl);
        updateStatsAndStage(true);
        jumpPreviewToTripPhoto(tripIdx, pIdx);
        scheduleDraftSave();
      });

      row.querySelector('.act-hero').addEventListener('click', () => {
        trip.heroIndex = pIdx;
        renderPhotoRows(photoListEl, trip, tripIdx, cardEl);
        updateStatsAndStage(true);
        // Jump to Finale Mosaic so user immediately sees their selected cover tile
        if (renderer.timeline) {
          stopPlayback();
          state.currentTime = renderer.timeline.finaleStart + 1.4;
          renderCurrentPreviewFrame();
        }
        scheduleDraftSave();
      });

      row.querySelector('.act-p-up').addEventListener('click', () => {
        if (pIdx === 0) return;
        [photos[pIdx - 1], photos[pIdx]] = [photos[pIdx], photos[pIdx - 1]];
        if (trip.heroIndex === pIdx) trip.heroIndex = pIdx - 1;
        else if (trip.heroIndex === pIdx - 1) trip.heroIndex = pIdx;
        renderPhotoRows(photoListEl, trip, tripIdx, cardEl);
        updateStatsAndStage(true);
        jumpPreviewToTripPhoto(tripIdx, pIdx - 1);
        scheduleDraftSave();
      });

      row.querySelector('.act-p-down').addEventListener('click', () => {
        if (pIdx >= photos.length - 1) return;
        [photos[pIdx + 1], photos[pIdx]] = [photos[pIdx], photos[pIdx + 1]];
        if (trip.heroIndex === pIdx) trip.heroIndex = pIdx + 1;
        else if (trip.heroIndex === pIdx + 1) trip.heroIndex = pIdx;
        renderPhotoRows(photoListEl, trip, tripIdx, cardEl);
        updateStatsAndStage(true);
        jumpPreviewToTripPhoto(tripIdx, pIdx + 1);
        scheduleDraftSave();
      });

      row.querySelector('.act-p-del').addEventListener('click', () => {
        photos.splice(pIdx, 1);
        if (trip.heroIndex >= photos.length) trip.heroIndex = Math.max(0, photos.length - 1);
        renderPhotoRows(photoListEl, trip, tripIdx, cardEl);
        updateTripCardSummaryInPlace(cardEl, trip, tripIdx);
        updateStatsAndStage(true);
        scheduleDraftSave();
      });

      photoListEl.appendChild(row);
    });
  }

  function addNewTrip() {
    const TC = window.TravelCities;
    const homeCode = state.project.homeCity || 'SIN';
    const fallbackDests = ['TYO', 'PAR', 'LON', 'SFO', 'DPS', 'ICN', 'SYD', 'BKK'];
    const used = new Set((state.project.trips || []).map((t) => t.destCode));
    const destCode = fallbackDests.find((c) => c !== homeCode && !used.has(c)) || (homeCode === 'SIN' ? 'TYO' : 'SIN');
    const destCity = TC.CITY_DB[destCode];

    (state.project.trips || []).forEach((t) => {
      t.expanded = false;
    });

    const newTrip = {
      id: uid(),
      fromCode: homeCode,
      destCode,
      viaCode: '',
      mode: 'roundtrip',
      distanceKm: TC.computeTripDistanceKm(homeCode, destCode, '', 'roundtrip'),
      autoDistance: true,
      dates: `TRIP ${String(state.project.trips.length + 1).padStart(2, '0')}`,
      title: `Exploring ${destCity.name}`,
      locationLabel: `${destCity.name}, ${destCity.country}`,
      tags: '',
      heroIndex: 0,
      expanded: true,
      photos: []
    };

    state.project.trips.push(newTrip);
    renderTripsList();
    updateStatsAndStage(true);
    jumpPreviewToTripPhoto(state.project.trips.length - 1, -1);
    scheduleDraftSave();
  }

  function switchMobileTab(view) {
    document.getElementById('workspaceRoot').setAttribute('data-mobile-view', view);
    document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === view);
    });
  }

  async function loadProjectIntoStudio(proj, saveDraft = true) {
    stopPlayback();
    renderer.clearImageCaches();
    state.project = proj;
    await hydrateProjectImages(state.project);
    syncTopSettingsInputs();
    renderTripsList();
    state.currentTime = 0;
    updateStatsAndStage(false);
    if (saveDraft) scheduleDraftSave();
  }

  async function runMp4Export() {
    if (!state.project || !state.project.trips || state.project.trips.length === 0) {
      alert('Add at least one trip before exporting your video.');
      return;
    }
    stopPlayback();

    const modal = document.getElementById('exportModal');
    const titleEl = document.getElementById('exportModalTitle');
    const descEl = document.getElementById('exportModalDesc');
    const barEl = document.getElementById('exportProgressBar');
    const frameStatEl = document.getElementById('exportFrameStat');
    const pctStatEl = document.getElementById('exportPctStat');
    const btnCancel = document.getElementById('btnCancelExport');
    const btnDownload = document.getElementById('btnDownloadReady');
    const btnShare = document.getElementById('btnShareVideo');
    const btnClose = document.getElementById('btnCloseExportModal');

    titleEl.textContent = 'Exporting Full-HD Reel…';
    descEl.textContent = 'Encoding 1080×1920 frames directly on your device. Keep this tab open until complete.';
    barEl.style.width = '1%';
    frameStatEl.textContent = 'Initializing encoder…';
    pctStatEl.textContent = '0%';
    btnCancel.style.display = 'inline-flex';
    btnDownload.style.display = 'none';
    btnShare.style.display = 'none';
    btnClose.style.display = 'none';
    modal.classList.add('open');

    const abortController = new AbortController();
    state.exportAbort = abortController;

    const timeline = renderer.compileTimeline(state.project);
    const audioSetting = {
      mode: state.project.musicMode || 'builtin',
      builtinUrl: 'assets/audio/for_life_cc.mp3',
      customBuffer: state.customAudioBuffer
    };

    try {
      const result = await window.WrappedExporter.exportReelVideo({
        renderer,
        timeline,
        audioSetting,
        signal: abortController.signal,
        onProgress: ({ phase, percent, frame, totalFrames, etaSec }) => {
          barEl.style.width = `${percent}%`;
          pctStatEl.textContent = `${percent}%`;
          const etaPart = Number.isFinite(etaSec) && etaSec > 0 ? ` · ~${etaSec}s left` : '';
          frameStatEl.textContent = totalFrames ? `Frame ${frame} / ${totalFrames}${etaPart}` : phase;
        }
      });

      if (state.lastExportBlobUrl) {
        URL.revokeObjectURL(state.lastExportBlobUrl);
      }
      state.lastExportBlob = result.blob;
      state.lastExportBlobUrl = URL.createObjectURL(result.blob);
      const safeYear = (state.project.yearLabel || '2026').replace(/[^a-zA-Z0-9_-]/g, '');
      state.lastExportFileName = `${safeYear}_Travel_Wrapped_1080x1920.${result.ext}`;

      const sizeMb = (result.blob.size / (1024 * 1024)).toFixed(1);
      barEl.style.width = '100%';
      pctStatEl.textContent = '100%';
      titleEl.textContent = 'Your Full-HD Reel Is Ready!';
      descEl.textContent = `1080×1920 · ${formatShortDuration(timeline.totalDuration)} · ${sizeMb} MB · Ready for Instagram Reels, Stories, or WhatsApp.`;
      frameStatEl.textContent = 'Complete';

      btnCancel.style.display = 'none';
      btnDownload.href = state.lastExportBlobUrl;
      btnDownload.download = state.lastExportFileName;
      btnDownload.textContent = `⬇ Download ${result.ext.toUpperCase()} (${sizeMb} MB)`;
      btnDownload.style.display = 'inline-flex';
      btnClose.style.display = 'inline-flex';

      // Enable mobile native Share / Save to Camera Roll sheet when supported
      try {
        const shareFile = new File([result.blob], state.lastExportFileName, { type: result.mimeType });
        if (navigator.canShare && navigator.canShare({ files: [shareFile] })) {
          btnShare.style.display = 'inline-flex';
        }
      } catch (_) {}
    } catch (err) {
      if (err && err.name === 'AbortError') {
        modal.classList.remove('open');
      } else {
        console.error('Video export failed:', err);
        titleEl.textContent = 'Export Interrupted';
        descEl.textContent = (err && err.message) || 'Your browser could not complete video encoding. Try Chrome, Edge, or Safari 17+.';
        btnCancel.style.display = 'none';
        btnClose.style.display = 'inline-flex';
      }
    } finally {
      state.exportAbort = null;
    }
  }

  // Wire Global UI Controls
  function bindGlobalEvents() {
    document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchMobileTab(btn.getAttribute('data-view')));
    });

    document.getElementById('btnStartBlank').addEventListener('click', async () => {
      const home = (state.project && state.project.homeCity) || 'SIN';
      await loadProjectIntoStudio(buildBlankProject(home), true);
    });

    const handleLoadDemo = async () => {
      await loadProjectIntoStudio(buildSampleProject(), true);
    };
    const handleSaveJson = () => {
      const data = JSON.stringify(serializeProject(state.project), null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(state.project.yearLabel || '2026').trim()}_travel_wrapped_project.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    };
    const handleLoadJsonFile = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || !Array.isArray(parsed.trips)) throw new Error('Invalid project JSON');
        await loadProjectIntoStudio(parsed, true);
      } catch (err) {
        alert('Could not read project JSON file: ' + (err.message || err));
      }
      e.target.value = '';
    };

    document.getElementById('btnLoadDemo').addEventListener('click', handleLoadDemo);
    const btnLoadDemoMob = document.getElementById('btnLoadDemoMobile');
    if (btnLoadDemoMob) btnLoadDemoMob.addEventListener('click', handleLoadDemo);

    document.getElementById('btnSaveJson').addEventListener('click', handleSaveJson);
    const btnSaveJsonMob = document.getElementById('btnSaveJsonMobile');
    if (btnSaveJsonMob) btnSaveJsonMob.addEventListener('click', handleSaveJson);

    document.getElementById('inputLoadJson').addEventListener('change', handleLoadJsonFile);
    const inpLoadJsonMob = document.getElementById('inputLoadJsonMobile');
    if (inpLoadJsonMob) inpLoadJsonMob.addEventListener('change', handleLoadJsonFile);

    const btnMobPreview = document.getElementById('btnMobileGoPreview');
    if (btnMobPreview) {
      btnMobPreview.addEventListener('click', () => {
        switchMobileTab('preview');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    attachCityCombobox(
      document.getElementById('inpHomeCity'),
      document.getElementById('homeCityDropdown'),
      () => (state.project ? state.project.homeCity : 'SIN'),
      (city) => {
        if (!city || !state.project) return;
        const prevHome = state.project.homeCity;
        state.project.homeCity = city.code;
        (state.project.trips || []).forEach((t) => {
          if (t.fromCode === prevHome) {
            t.fromCode = city.code;
            if (t.autoDistance !== false) {
              t.distanceKm = window.TravelCities.computeTripDistanceKm(t.fromCode, t.destCode, t.viaCode, t.mode);
            }
          }
        });
        renderTripsList();
        updateStatsAndStage(true);
        scheduleDraftSave();
      },
      false
    );

    document.getElementById('inpReelTitle').addEventListener('input', (e) => {
      state.project.reelTitle = e.target.value;
      updateStatsAndStage(true);
      scheduleDraftSave();
    });

    document.getElementById('inpTravelers').addEventListener('input', (e) => {
      state.project.travelersSubtitle = e.target.value;
      updateStatsAndStage(true);
      scheduleDraftSave();
    });

    document.getElementById('inpYearLabel').addEventListener('input', (e) => {
      state.project.yearLabel = e.target.value;
      updateStatsAndStage(true);
      scheduleDraftSave();
    });

    document.getElementById('selPace').addEventListener('change', (e) => {
      state.project.secPerPhoto = Number(e.target.value) || 1.5;
      updateStatsAndStage(true);
      scheduleDraftSave();
    });

    document.getElementById('inpClosingBanner').addEventListener('input', (e) => {
      state.project.closingBanner = e.target.value;
      updateStatsAndStage(true);
      scheduleDraftSave();
    });

    document.getElementById('selMusicMode').addEventListener('change', (e) => {
      state.project.musicMode = e.target.value;
      document.getElementById('customAudioBox').style.display = e.target.value === 'custom' ? 'flex' : 'none';
      if (state.isPlaying) stopPlayback();
      syncPreviewAudioSrc();
      scheduleDraftSave();
    });

    document.getElementById('inpCustomAudio').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      state.customAudioBuffer = await file.arrayBuffer();
      if (state.customAudioUrl) URL.revokeObjectURL(state.customAudioUrl);
      state.customAudioUrl = URL.createObjectURL(file);
      state.customAudioFileName = file.name;
      document.getElementById('customAudioName').textContent = file.name;
      syncPreviewAudioSrc();
    });

    document.getElementById('btnAddTripTop').addEventListener('click', addNewTrip);
    document.getElementById('btnAddTripBottom').addEventListener('click', addNewTrip);

    document.getElementById('btnPlayPause').addEventListener('click', () => {
      if (state.isPlaying) stopPlayback();
      else startPlayback();
    });

    document.getElementById('btnRestart').addEventListener('click', () => {
      stopPlayback();
      state.currentTime = 0;
      renderCurrentPreviewFrame();
    });

    document.getElementById('timelineScrubber').addEventListener('input', (e) => {
      if (state.isPlaying) stopPlayback();
      state.currentTime = Number(e.target.value) || 0;
      renderCurrentPreviewFrame();
    });

    document.getElementById('chkSafeZone').addEventListener('change', (e) => {
      renderer.showSafeZoneGuide = !!e.target.checked;
      renderCurrentPreviewFrame();
    });

    document.getElementById('btnExportMp4').addEventListener('click', runMp4Export);
    document.getElementById('btnTopExport').addEventListener('click', runMp4Export);

    document.getElementById('btnCancelExport').addEventListener('click', () => {
      if (state.exportAbort) state.exportAbort.abort();
    });

    document.getElementById('btnCloseExportModal').addEventListener('click', () => {
      document.getElementById('exportModal').classList.remove('open');
    });

    document.getElementById('btnShareVideo').addEventListener('click', async () => {
      if (!state.lastExportBlob) return;
      try {
        const shareFile = new File([state.lastExportBlob], state.lastExportFileName, { type: 'video/mp4' });
        await navigator.share({
          title: state.project.reelTitle || '2026 Travel Wrapped',
          files: [shareFile]
        });
      } catch (_) {}
    });
  }

  async function init() {
    bindGlobalEvents();
    const saved = await loadDraftFromIDB();
    if (saved && Array.isArray(saved.trips) && saved.trips.length > 0) {
      await loadProjectIntoStudio(saved, false);
    } else {
      await loadProjectIntoStudio(buildSampleProject(), false);
    }
  }

  init();
})();
