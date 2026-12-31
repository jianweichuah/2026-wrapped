/* 2026 Travel Wrapped — Universal 1080x1920 (9:16) Flight-Map & Full-Screen Photo Canvas Engine
 *
 * Features:
 * - True worldwide Mercator flight-arc engine with [-360, 0, +360] dateline wraparound
 * - Full-screen 1080x1920 edge-to-edge photos (plus seamless feathered wide-group mode)
 * - Universal iPhone 17 (19.5:9 + Dynamic Island), Pixel 11 (20:9), & Instagram Reels UI safe zones
 *   ([x: 108..972, y: 186..1560], lower caption right-bounded at x <= 912)
 */
(function () {
  const W = 1080;
  const H = 1920;
  const SAFE_X = 108;
  const SAFE_W = W - SAFE_X * 2; // 864px
  const SAFE_TEXT_W = 804;       // leaves 168px on right for Reels action buttons
  const SAFE_TOP = 186;
  const SAFE_BOT_Y = 1560;

  const ACCENT_PALETTE = [
    '#F59E0B',
    '#38BDF8',
    '#FB7185',
    '#2DD4BF',
    '#FBBF24',
    '#FB923C',
    '#34D399',
    '#60A5FA',
    '#F472B6',
    '#EF4444'
  ];

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function easeOutCubic(x) {
    return 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  }

  function easeInOutSine(x) {
    return -(Math.cos(Math.PI * clamp(x, 0, 1)) - 1) / 2;
  }

  function smootherstep(x) {
    const u = clamp(x, 0, 1);
    return u * u * u * (u * (u * 6 - 15) + 10);
  }

  function mercY(lat) {
    const rad = (clamp(lat, -72, 75) * Math.PI) / 180;
    return Math.log(Math.tan(Math.PI / 4 + rad / 2)) * (180 / Math.PI);
  }

  function shortestDeltaLon(lon0, lon1) {
    let d = ((lon1 - lon0 + 540) % 360) - 180;
    if (d < -180) d += 360;
    return d;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, maxLines);
  }

  function buildRowCounts(n) {
    if (n <= 0) return [];
    if (n === 1) return [1];
    if (n === 2) return [2];
    if (n === 3) return [3];
    if (n === 4) return [2, 2];
    if (n === 5) return [2, 3];
    if (n === 6) return [3, 3];
    if (n === 7) return [3, 4];
    if (n === 8) return [4, 4];
    if (n === 9) return [3, 3, 3];
    if (n === 10) return [3, 3, 4];
    if (n === 11) return [3, 4, 4];
    if (n === 12) return [3, 3, 3, 3];
    if (n === 13) return [3, 3, 3, 4];
    const rows = [];
    let rem = n;
    while (rem > 0) {
      const rLeft = Math.ceil(rem / 4);
      const c = Math.min(4, Math.ceil(rem / rLeft));
      rows.push(c);
      rem -= c;
    }
    return rows;
  }

  // Precompute polygon lon bounds for fast frustum culling across [-360, 0, +360]
  let cachedFeatures = null;
  function getPreparedFeatures() {
    const raw = window.WORLD_MAP_FEATURES || [];
    if (cachedFeatures && cachedFeatures.length === raw.length) return cachedFeatures;
    cachedFeatures = raw.map((feat) => {
      let minLon = 999;
      let maxLon = -999;
      let minLat = 999;
      let maxLat = -999;
      for (const ring of feat.polys) {
        for (let i = 0; i < ring.length; i++) {
          const lon = ring[i][0];
          const lat = ring[i][1];
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
      return {
        name: feat.name,
        code: feat.code,
        polys: feat.polys,
        minLon,
        maxLon,
        minMy: mercY(minLat),
        maxMy: mercY(maxLat)
      };
    });
    return cachedFeatures;
  }

  class WrappedRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.canvas.width = W;
      this.canvas.height = H;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.blurredCache = new Map();
      this.featheredCache = new Map();
      this.showSafeZoneGuide = false;
      this.timeline = null;
    }

    clearImageCaches() {
      this.blurredCache.clear();
      this.featheredCache.clear();
    }

    compileTimeline(project) {
      const cityDB = (window.TravelCities && window.TravelCities.CITY_DB) || {};
      const homeCity = cityDB[project.homeCity] || cityDB.SIN || {
        code: 'SIN',
        name: 'Singapore',
        country: 'Singapore',
        iso2: 'SG',
        iso3: 'SGP',
        flag: '🇸🇬',
        lat: 1.3521,
        lon: 103.8198
      };
      const secPerPhoto = clamp(Number(project.secPerPhoto) || 1.5, 0.9, 4.0);
      const trips = Array.isArray(project.trips) ? project.trips : [];

      let curT = 0;
      let accKm = 0;
      const compiledLegs = [];
      const allFlags = [];
      const flagSeen = new Set();
      if (homeCity.flag) {
        flagSeen.add(homeCity.flag);
        allFlags.push(homeCity.flag);
      }

      trips.forEach((trip, idx) => {
        const fromC = cityDB[trip.fromCode] || homeCity;
        const destC = cityDB[trip.destCode] || homeCity;
        const viaC = trip.viaCode ? cityDB[trip.viaCode] : null;

        if (fromC.flag && !flagSeen.has(fromC.flag)) {
          flagSeen.add(fromC.flag);
          allFlags.push(fromC.flag);
        }
        if (viaC && viaC.flag && !flagSeen.has(viaC.flag)) {
          flagSeen.add(viaC.flag);
          allFlags.push(viaC.flag);
        }
        if (destC.flag && !flagSeen.has(destC.flag)) {
          flagSeen.add(destC.flag);
          allFlags.push(destC.flag);
        }

        const dLon = shortestDeltaLon(fromC.lon, destC.lon);
        const L0 = fromC.lon;
        const L1 = L0 + dLon;
        const Y0 = mercY(fromC.lat);
        const Y1 = mercY(destC.lat);
        const geoSpan = Math.hypot(dLon, Y1 - Y0);

        const startSpan = clamp(Math.max(geoSpan * 1.65, 11.5), 11.5, 165);
        const endSpan = clamp(Math.max(geoSpan * 0.95, 8.2), 8.2, 72);
        const cam0 = {
          lon: L0 + dLon * 0.44,
          my: Y0 + (Y1 - Y0) * 0.44,
          span: startSpan
        };
        const cam1 = {
          lon: L0 + dLon * 0.68,
          my: Y0 + (Y1 - Y0) * 0.68,
          span: endSpan
        };

        const flyDur = idx === 0 ? 2.3 : clamp(1.85 + geoSpan / 150, 1.85, 2.55);
        const photos = Array.isArray(trip.photos) ? trip.photos : [];
        const slideCount = Math.max(1, photos.length);
        const highDur = Math.max(2.3, slideCount * secPerPhoto);

        const distKm = Math.max(
          0,
          Number(trip.distanceKm) ||
            (window.TravelCities
              ? window.TravelCities.computeTripDistanceKm(fromC.code, destC.code, viaC ? viaC.code : '', trip.mode || 'roundtrip')
              : 1000)
        );
        const kmStart = accKm;
        const kmEnd = accKm + distKm;
        accKm = kmEnd;

        const pills = String(trip.tags || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 4);

        const routeLabel = viaC
          ? `${fromC.flag} ${fromC.name.toUpperCase()}  ➔  ${viaC.flag} ${viaC.name.toUpperCase()}  ➔  ${destC.flag} ${destC.name.toUpperCase()}`
          : `${fromC.flag} ${fromC.name.toUpperCase()}  ➔  ${destC.flag} ${destC.name.toUpperCase()}`;

        const unlockCountries = [fromC.iso3, destC.iso3];
        if (viaC && viaC.iso3) unlockCountries.push(viaC.iso3);

        let heroIdx = Number(trip.heroIndex) || 0;
        if (heroIdx < 0 || heroIdx >= photos.length) heroIdx = 0;

        const leg = {
          id: trip.id || `trip_${idx}`,
          index: idx,
          start: Number(curT.toFixed(3)),
          flyEnd: Number((curT + flyDur).toFixed(3)),
          end: Number((curT + flyDur + highDur).toFixed(3)),
          kmStart,
          kmEnd,
          fromCity: fromC,
          destCity: destC,
          viaCity: viaC,
          L0,
          L1,
          Y0,
          Y1,
          arcLift: dLon >= 0 ? 0.18 : -0.18,
          cam0,
          cam1,
          routeLabel,
          dateLabel: (trip.dates || `TRIP ${String(idx + 1).padStart(2, '0')}`).toUpperCase(),
          chapterHeader: `${(trip.dates || `TRIP ${idx + 1}`).toUpperCase()}  ·  ${destC.name.toUpperCase()}, ${destC.country.toUpperCase()}`,
          locationPill: `📍 ${trip.locationLabel || `${destC.name}, ${destC.country}`} ${destC.flag}`,
          title: trip.title || `Exploring ${destC.name}`,
          flightTeaser:
            trip.teaser ||
            (pills.length ? pills.join('  ·  ') : (photos[0] && photos[0].caption) || `Memories in ${destC.name}`),
          pills,
          photos,
          heroPhoto: photos[heroIdx] || photos[0] || null,
          mosaicLabel: `${String(idx + 1).padStart(2, '0')} · ${destC.name} ${destC.flag}`,
          unlockCountries,
          accent: ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
          showIntroBanner: idx === 0
        };

        curT = leg.end;
        compiledLegs.push(leg);
      });

      const finaleDur = compiledLegs.length > 0 ? 5.6 : 4.5;
      const totalDuration = Number((curT + finaleDur).toFixed(2));

      // Compute optimal global Finale map bounding box centered around homeCity
      let minL = homeCity.lon - 8;
      let maxL = homeCity.lon + 8;
      let minY = mercY(homeCity.lat) - 8;
      let maxY = mercY(homeCity.lat) + 8;
      const destCountries = new Set([homeCity.iso3]);

      compiledLegs.forEach((l) => {
        const aL = homeCity.lon + shortestDeltaLon(homeCity.lon, l.fromCity.lon);
        const bL = aL + shortestDeltaLon(l.fromCity.lon, l.destCity.lon);
        minL = Math.min(minL, aL, bL);
        maxL = Math.max(maxL, aL, bL);
        minY = Math.min(minY, l.Y0, l.Y1);
        maxY = Math.max(maxY, l.Y0, l.Y1);
        l.unlockCountries.forEach((c) => c && destCountries.add(c));
      });

      const spanLon = (maxL - minL) * 1.28;
      const boxAspect = SAFE_W / 256; // Finale map card aspect ratio
      const spanLatEquiv = (maxY - minY) * 1.42 * boxAspect;
      const finaleSpan = clamp(Math.max(spanLon, spanLatEquiv, 24), 24, 290);

      this.timeline = {
        yearLabel: String(project.yearLabel || '2026').trim() || '2026',
        reelTitle: String(project.reelTitle || 'OUR 2026 MEMORIES').trim(),
        travelersSubtitle: String(project.travelersSubtitle || 'Every mile & memory together').trim(),
        closingBanner: String(project.closingBanner || 'Grateful for Every Memory in 2026!').trim(),
        homeCity,
        legs: compiledLegs,
        totalKm: accKm,
        totalTrips: compiledLegs.length,
        destinationCount: destCountries.size,
        unlockedAll: destCountries,
        flags: allFlags.slice(0, 10),
        finaleCam: {
          lon: (minL + maxL) * 0.5,
          my: (minY + maxY) * 0.5,
          span: finaleSpan
        },
        finaleStart: curT,
        finaleDur,
        totalDuration
      };

      return this.timeline;
    }

    makeProjector(camLon, camMy, spanDeg, centerY = H * 0.44, refWidth = W) {
      const scale = refWidth / spanDeg;
      return (lonUnwrapped, latOrMy, isMy = false) => {
        const my = isMy ? latOrMy : mercY(latOrMy);
        return [
          W * 0.5 + (lonUnwrapped - camLon) * scale,
          centerY - (my - camMy) * scale
        ];
      };
    }

    arcPoint(L0, Y0, L1, Y1, u, arcLift = 0.18) {
      const dL = L1 - L0;
      const dY = Y1 - Y0;
      const dist = Math.hypot(dL, dY);
      const lift = clamp(dist * Math.abs(arcLift), 1.5, 25);
      const cL = (L0 + L1) * 0.5 - dY * 0.08 * Math.sign(arcLift || 1);
      const cY = (Y0 + Y1) * 0.5 + lift;

      const uu = clamp(u, 0, 1);
      const om = 1 - uu;
      const lon = om * om * L0 + 2 * om * uu * cL + uu * uu * L1;
      const my = om * om * Y0 + 2 * om * uu * cY + uu * uu * Y1;
      const tLon = 2 * om * (cL - L0) + 2 * uu * (L1 - cL);
      const tMy = 2 * om * (cY - Y0) + 2 * uu * (Y1 - cY);
      const angle = Math.atan2(-tMy, tLon);
      return { lon, my, angle };
    }

    drawWorldMap(camLon, camMy, spanDeg, unlockedSet, completedLegCount, activeLeg, planeU, arrivalPulse = 0, centerY = H * 0.44, clipBox = null) {
      const ctx = this.ctx;
      const tl = this.timeline;
      ctx.save();
      if (clipBox) {
        roundRect(ctx, clipBox.x, clipBox.y, clipBox.w, clipBox.h, clipBox.r || 0);
        ctx.clip();
      }

      const refW = clipBox ? clipBox.w : W;
      const ocean = ctx.createRadialGradient(W * 0.5, centerY, 80, W * 0.5, centerY, 1250);
      ocean.addColorStop(0, '#132D52');
      ocean.addColorStop(0.55, '#0C1F3B');
      ocean.addColorStop(1, '#081529');
      ctx.fillStyle = ocean;
      ctx.fillRect(0, 0, W, H);

      const proj = this.makeProjector(camLon, camMy, spanDeg, centerY, refW);
      const halfSpanLon = (spanDeg * (W / refW)) * 0.62;
      const viewMinLon = camLon - halfSpanLon;
      const viewMaxLon = camLon + halfSpanLon;

      // Graticule grid
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
      ctx.lineWidth = 1;
      const lonStep = spanDeg > 95 ? 30 : 15;
      const startGridLon = Math.floor(viewMinLon / lonStep) * lonStep;
      for (let gLon = startGridLon; gLon <= viewMaxLon; gLon += lonStep) {
        const [gx] = proj(gLon, 0, true);
        if (gx >= 0 && gx <= W) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, H);
          ctx.stroke();
        }
      }
      for (let lat = -60; lat <= 75; lat += 15) {
        const [, gy] = proj(camLon, lat, false);
        if (gy >= 0 && gy <= H) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(W, gy);
          ctx.stroke();
        }
      }
      ctx.restore();

      // World land polygons across [-360, 0, +360] offsets so Pacific & Atlantic flights wrap cleanly
      const features = getPreparedFeatures();
      const offsets = [-360, 0, 360];
      for (const offset of offsets) {
        for (let f = 0; f < features.length; f++) {
          const feat = features[f];
          if (feat.maxLon + offset < viewMinLon || feat.minLon + offset > viewMaxLon) continue;
          const isVisited = unlockedSet.has(feat.code);
          ctx.fillStyle = isVisited ? 'rgba(245, 158, 11, 0.27)' : '#182C49';
          ctx.strokeStyle = isVisited ? 'rgba(253, 224, 71, 0.84)' : 'rgba(71, 112, 170, 0.70)';
          ctx.lineWidth = isVisited ? (clipBox ? 1.5 : 2.1) : (clipBox ? 0.9 : 1.25);

          for (let p = 0; p < feat.polys.length; p++) {
            const ring = feat.polys[p];
            ctx.beginPath();
            for (let i = 0; i < ring.length; i++) {
              const [sx, sy] = proj(ring[i][0] + offset, ring[i][1], false);
              if (i === 0) ctx.moveTo(sx, sy);
              else ctx.lineTo(sx, sy);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      const pinMap = new Map();
      const putPin = (city, unwrappedLon) => {
        if (!city) return;
        const bestLon = camLon + shortestDeltaLon(camLon, unwrappedLon);
        if (!pinMap.has(city.code)) {
          pinMap.set(city.code, { city, lon: bestLon });
        }
      };

      if (tl && tl.homeCity) {
        putPin(tl.homeCity, tl.homeCity.lon);
      }

      // Completed flight arcs
      for (let i = 0; i < completedLegCount; i++) {
        const past = tl.legs[i];
        const baseShift = Math.round((camLon - (past.L0 + past.L1) * 0.5) / 360) * 360;
        this.drawArcCurve(proj, past.L0 + baseShift, past.Y0, past.L1 + baseShift, past.Y1, past.arcLift, 1.0, 'past', !!clipBox);
        putPin(past.fromCity, past.L0 + baseShift);
        putPin(past.destCity, past.L1 + baseShift);
        if (past.viaCity) putPin(past.viaCity, past.viaCity.lon);
      }

      // Active flight arc + airplane
      let planePose = null;
      if (activeLeg) {
        const baseShift = Math.round((camLon - (activeLeg.L0 + activeLeg.L1) * 0.5) / 360) * 360;
        planePose = this.drawArcCurve(
          proj,
          activeLeg.L0 + baseShift,
          activeLeg.Y0,
          activeLeg.L1 + baseShift,
          activeLeg.Y1,
          activeLeg.arcLift,
          planeU,
          'active',
          !!clipBox
        );
        putPin(activeLeg.fromCity, activeLeg.L0 + baseShift);
        if (activeLeg.viaCity && planeU > 0.3) {
          putPin(activeLeg.viaCity, activeLeg.viaCity.lon);
        }
        putPin(activeLeg.destCity, activeLeg.L1 + baseShift);
      }

      const activeDestCode = activeLeg ? activeLeg.destCity.code : null;
      let drawnLabels = 0;
      pinMap.forEach(({ city, lon }) => {
        if (city.code === activeDestCode) return;
        const showLabel = clipBox ? drawnLabels < 7 : spanDeg < 115 || drawnLabels < 8;
        this.drawCityPin(proj, city, lon, false, 0, showLabel, clipBox);
        if (showLabel) drawnLabels++;
      });

      if (activeLeg) {
        const destEntry = pinMap.get(activeDestCode);
        const dLon = destEntry ? destEntry.lon : camLon + shortestDeltaLon(camLon, activeLeg.L1);
        this.drawCityPin(proj, activeLeg.destCity, dLon, true, arrivalPulse, true, clipBox);
      }

      if (planePose && !clipBox) {
        this.drawAirplaneIcon(planePose.x, planePose.y, planePose.angle, 1.18);
      }

      ctx.restore();
      return proj;
    }

    drawArcCurve(proj, L0, Y0, L1, Y1, arcLift, progress, style, compact = false) {
      const ctx = this.ctx;
      const prog = clamp(progress, 0, 1);
      if (prog <= 0.0005) {
        const pt0 = this.arcPoint(L0, Y0, L1, Y1, 0, arcLift);
        const [sx, sy] = proj(pt0.lon, pt0.my, true);
        return { x: sx, y: sy, angle: pt0.angle };
      }
      const N = 60;
      ctx.save();
      ctx.beginPath();
      let firstXY = null;
      let lastXY = null;
      let lastAngle = 0;
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * prog;
        const pt = this.arcPoint(L0, Y0, L1, Y1, u, arcLift);
        const [sx, sy] = proj(pt.lon, pt.my, true);
        if (i === 0) {
          firstXY = [sx, sy];
          ctx.moveTo(sx, sy);
        } else {
          ctx.lineTo(sx, sy);
        }
        if (i === N) {
          lastXY = [sx, sy];
          lastAngle = pt.angle;
        }
      }

      if (style === 'past') {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.52)';
        ctx.lineWidth = compact ? 2.2 : 3.2;
        ctx.setLineDash(compact ? [7, 6] : [11, 8]);
        ctx.stroke();
      } else {
        ctx.shadowColor = 'rgba(245, 158, 11, 0.90)';
        ctx.shadowBlur = 20;
        const grad = ctx.createLinearGradient(firstXY[0], firstXY[1], lastXY[0], lastXY[1]);
        grad.addColorStop(0, 'rgba(251, 191, 36, 0.30)');
        grad.addColorStop(1, '#FEF08A');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 5.6;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.restore();
      return { x: lastXY[0], y: lastXY[1], angle: lastAngle };
    }

    drawJetPath() {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.quadraticCurveTo(22, 4.2, 10, 4.5);
      ctx.lineTo(-4, 26);
      ctx.lineTo(-10, 26);
      ctx.lineTo(-3, 4.5);
      ctx.lineTo(-17, 3.2);
      ctx.lineTo(-24, 12);
      ctx.lineTo(-28, 12);
      ctx.lineTo(-24, 2.2);
      ctx.lineTo(-27, 0);
      ctx.lineTo(-24, -2.2);
      ctx.lineTo(-28, -12);
      ctx.lineTo(-24, -12);
      ctx.lineTo(-17, -3.2);
      ctx.lineTo(-3, -4.5);
      ctx.lineTo(-10, -26);
      ctx.lineTo(-4, -26);
      ctx.lineTo(10, -4.5);
      ctx.quadraticCurveTo(22, -4.2, 28, 0);
      ctx.closePath();
    }

    drawAirplaneIcon(x, y, angle, scale = 1.18) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(scale, scale);

      ctx.save();
      ctx.translate(-6, 12);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      this.drawJetPath();
      ctx.fill();
      ctx.restore();

      ctx.shadowColor = 'rgba(251, 191, 36, 0.90)';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#FFFFFF';
      this.drawJetPath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }

    drawCityPin(proj, city, unwrappedLon, isDest = false, pulse = 0, showLabel = true, clipBox = null) {
      const ctx = this.ctx;
      const [x, y] = proj(unwrappedLon, city.lat, false);
      const minX = clipBox ? clipBox.x + 8 : SAFE_X + 6;
      const maxX = clipBox ? clipBox.x + clipBox.w - 8 : W - SAFE_X - 6;
      if (x < -60 || x > W + 60 || y < -60 || y > H + 60) return;

      ctx.save();
      if (isDest && pulse > 0) {
        const r = 11 + pulse * 46;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(253, 224, 71, ${(1 - pulse) * 0.95})`;
        ctx.lineWidth = 3.6;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(x, y, isDest ? 9.2 : clipBox ? 4.8 : 6.0, 0, Math.PI * 2);
      ctx.fillStyle = isDest ? '#FDE047' : '#F59E0B';
      ctx.fill();
      ctx.lineWidth = clipBox ? 1.8 : 2.4;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      if (!showLabel) {
        ctx.restore();
        return;
      }

      const fontSize = clipBox ? 14 : isDest ? 22 : 18;
      ctx.font = `${isDest ? 800 : 700} ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      const label = `${city.name} ${city.flag || ''}`.trim();
      const lw = ctx.measureText(label).width;

      let alignRight = x + 13 + lw > maxX;
      if (alignRight && x - 13 - lw < minX) alignRight = false;

      ctx.textAlign = alignRight ? 'right' : 'left';
      const ox = alignRight ? -13 : 13;
      const oy = clipBox ? 5 : isDest ? -14 : 22;
      const tx = clamp(x + ox, alignRight ? minX + lw : minX, alignRight ? maxX : maxX - lw);

      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(7, 17, 34, 0.92)';
      ctx.lineWidth = clipBox ? 4.2 : 5.8;
      ctx.strokeText(label, tx, y + oy);
      ctx.fillStyle = isDest ? '#FEF9C3' : 'rgba(241, 245, 249, 0.95)';
      ctx.fillText(label, tx, y + oy);
      ctx.restore();
    }

    drawCoverImage(img, x, y, w, h, scale = 1, panX = 0, panY = 0) {
      if (!img || !img.complete || !img.naturalWidth) return;
      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      const imgRatio = img.naturalWidth / img.naturalHeight;
      const boxRatio = w / h;
      let baseW, baseH;
      if (imgRatio > boxRatio) {
        baseH = h;
        baseW = baseH * imgRatio;
      } else {
        baseW = w;
        baseH = baseW / imgRatio;
      }
      const reqScaleX = (w + Math.abs(panX) * 2.04) / baseW;
      const reqScaleY = (h + Math.abs(panY) * 2.04) / baseH;
      const effScale = Math.max(scale, reqScaleX, reqScaleY);
      const dw = baseW * effScale;
      const dh = baseH * effScale;
      const dx = x + (w - dw) / 2 + panX;
      const dy = y + (h - dh) / 2 + panY;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    }

    getBlurredBackdrop(photo) {
      const key = photo.id || photo.src;
      if (this.blurredCache.has(key)) return this.blurredCache.get(key);
      const img = photo.imgEl;
      const oc = document.createElement('canvas');
      oc.width = 270;
      oc.height = 480;
      const octx = oc.getContext('2d');
      octx.filter = 'blur(10px) brightness(0.60) saturate(1.22)';
      const imgRatio = img.naturalWidth / img.naturalHeight;
      const boxRatio = 270 / 480;
      let dw, dh;
      if (imgRatio > boxRatio) {
        dh = 520;
        dw = dh * imgRatio;
      } else {
        dw = 300;
        dh = dw / imgRatio;
      }
      octx.drawImage(img, (270 - dw) / 2, (480 - dh) / 2, dw, dh);
      this.blurredCache.set(key, oc);
      return oc;
    }

    getFeatheredWide(photo, baseDw, baseDh) {
      const key = `${photo.id || photo.src}_${baseDw}x${baseDh}`;
      if (this.featheredCache.has(key)) return this.featheredCache.get(key);
      const oc = document.createElement('canvas');
      oc.width = baseDw;
      oc.height = baseDh;
      const octx = oc.getContext('2d');
      octx.drawImage(photo.imgEl, 0, 0, baseDw, baseDh);
      const feather = Math.max(36, Math.round(baseDh * 0.12));
      octx.globalCompositeOperation = 'destination-in';
      const maskGrad = octx.createLinearGradient(0, 0, 0, baseDh);
      maskGrad.addColorStop(0, 'rgba(0,0,0,0)');
      maskGrad.addColorStop(feather / baseDh, 'rgba(0,0,0,1)');
      maskGrad.addColorStop(1 - feather / baseDh, 'rgba(0,0,0,1)');
      maskGrad.addColorStop(1, 'rgba(0,0,0,0)');
      octx.fillStyle = maskGrad;
      octx.fillRect(0, 0, baseDw, baseDh);
      this.featheredCache.set(key, oc);
      return oc;
    }

    drawFullScreenPhoto(photo, leg, scale = 1.015, motionX = 0, motionY = 0) {
      const ctx = this.ctx;
      if (!photo || !photo.imgEl || !photo.imgEl.complete || !photo.imgEl.naturalWidth) {
        // Sleek fallback gradient when a trip has no photos uploaded yet
        const g = ctx.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, '#0F2544');
        g.addColorStop(0.5, '#152E54');
        g.addColorStop(1, '#091527');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '800 96px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(leg.destCity.flag || '✈️', W / 2, 790);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(leg.destCity.name, W / 2, 875);
        ctx.restore();
        return;
      }

      const img = photo.imgEl;
      const userPanX = Number(photo.panX) || 0;
      const userPanY = Number(photo.panY);
      const effectivePanY = Number.isFinite(userPanY) ? userPanY : -18;

      if (photo.fitMode === 'wide') {
        const bg = this.getBlurredBackdrop(photo);
        ctx.drawImage(bg, 0, 0, W, H);
        const kMotion = 1.0 + (scale - 1.005) * 0.55;
        const baseDw = Math.round(W * 1.16);
        const baseDh = Math.round(baseDw * (img.naturalHeight / img.naturalWidth));
        const fCanvas = this.getFeatheredWide(photo, baseDw, baseDh);
        const dw = baseDw * kMotion;
        const dh = baseDh * kMotion;
        const dx = (W - dw) / 2 + userPanX + motionX * 0.45;
        const dy = 825 - dh / 2 + effectivePanY * 0.6 + motionY * 0.45;
        ctx.drawImage(fCanvas, dx, dy, dw, dh);
        return;
      }

      this.drawCoverImage(img, 0, 0, W, H, scale, userPanX + motionX, effectivePanY + motionY);
    }

    drawKmOdometerHUD(kmValue, badgeText) {
      const ctx = this.ctx;
      const tl = this.timeline;
      ctx.save();
      const pillW = SAFE_W;
      const pillH = 86;
      const px = SAFE_X;
      const py = SAFE_TOP;

      ctx.shadowColor = 'rgba(0, 0, 0, 0.44)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 7;
      roundRect(ctx, px, py, pillW, pillH, 43);
      ctx.fillStyle = 'rgba(10, 18, 34, 0.86)';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.50)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const formattedKm = Math.round(kmValue).toLocaleString('en-US') + ' KM';
      ctx.font = '800 33px "Plus Jakarta Sans", sans-serif';
      const kmW = ctx.measureText(formattedKm).width;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(formattedKm, px + pillW - 28, py + 56);

      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(191, 219, 254, 0.90)';
      ctx.font = '700 13.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${tl.yearLabel} TRAVEL WRAPPED`, px + 28, py + 28);

      const maxBadgeW = pillW - kmW - 76;
      let bFont = 19;
      ctx.font = `800 ${bFont}px "Plus Jakarta Sans", sans-serif`;
      while (bFont > 13.5 && ctx.measureText(badgeText).width > maxBadgeW) {
        bFont -= 0.5;
        ctx.font = `800 ${bFont}px "Plus Jakarta Sans", sans-serif`;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(badgeText, px + 28, py + 61);
      ctx.restore();
    }

    drawFlightBottomCard(leg, alpha = 1.0) {
      if (alpha <= 0.01) return;
      const ctx = this.ctx;
      const tl = this.timeline;
      ctx.save();
      ctx.globalAlpha = alpha;

      if (leg.showIntroBanner) {
        const gradBg = ctx.createLinearGradient(0, 1180, 0, H);
        gradBg.addColorStop(0, 'rgba(8, 21, 41, 0)');
        gradBg.addColorStop(0.28, 'rgba(8, 21, 41, 0.78)');
        gradBg.addColorStop(1, 'rgba(8, 21, 41, 0.95)');
        ctx.fillStyle = gradBg;
        ctx.fillRect(0, 1180, W, H - 1180);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#FCD34D';
        ctx.font = '800 20px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`✈️  ${tl.yearLabel} YEAR IN TRAVELS  ·  ${tl.totalTrips} ${tl.totalTrips === 1 ? 'TRIP' : 'TRIPS'}`, W / 2, 1352);

        let titleFont = 56;
        ctx.font = `800 ${titleFont}px "Plus Jakarta Sans", sans-serif`;
        while (titleFont > 34 && ctx.measureText(tl.reelTitle).width > SAFE_W) {
          titleFont -= 2;
          ctx.font = `800 ${titleFont}px "Plus Jakarta Sans", sans-serif`;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(tl.reelTitle, W / 2, 1424);

        if (tl.travelersSubtitle) {
          let subFont = 27;
          ctx.font = `700 ${subFont}px "Plus Jakarta Sans", sans-serif`;
          while (subFont > 18 && ctx.measureText(tl.travelersSubtitle).width > SAFE_W) {
            subFont -= 1;
            ctx.font = `700 ${subFont}px "Plus Jakarta Sans", sans-serif`;
          }
          ctx.fillStyle = '#FDE68A';
          ctx.fillText(tl.travelersSubtitle, W / 2, 1478);
        }

        ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
        ctx.font = '600 21px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`${Math.round(tl.totalKm).toLocaleString('en-US')} km across ${tl.destinationCount} ${tl.destinationCount === 1 ? 'country' : 'destinations'}`, W / 2, 1524);
        ctx.restore();
        return;
      }

      const cardW = SAFE_W;
      const cardH = 142;
      const cx = SAFE_X;
      const cy = SAFE_BOT_Y - cardH;

      ctx.shadowColor = 'rgba(0, 0, 0, 0.50)';
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 9;
      roundRect(ctx, cx, cy, cardW, cardH, 30);
      ctx.fillStyle = 'rgba(10, 19, 36, 0.88)';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = leg.accent;
      roundRect(ctx, cx + 24, cy + 24, 7, cardH - 48, 3.5);
      ctx.fill();

      const deltaKm = '+' + Math.round(leg.kmEnd - leg.kmStart).toLocaleString('en-US') + ' KM';
      ctx.font = '800 19px "Plus Jakarta Sans", sans-serif';
      const bw = ctx.measureText(deltaKm).width + 30;
      roundRect(ctx, cx + cardW - bw - 22, cy + 24, bw, 40, 20);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.50)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#FDE68A';
      ctx.textAlign = 'center';
      ctx.fillText(deltaKm, cx + cardW - bw / 2 - 22, cy + 51);

      const numStr = String(leg.index + 1).padStart(2, '0');
      const totStr = String(tl.totalTrips).padStart(2, '0');
      ctx.textAlign = 'left';
      ctx.fillStyle = leg.accent;
      ctx.font = '800 17.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`TRIP ${numStr} OF ${totStr}  ·  ${leg.dateLabel}`, cx + 44, cy + 44);

      let rFont = 24;
      ctx.font = `800 ${rFont}px "Plus Jakarta Sans", sans-serif`;
      while (rFont > 16 && ctx.measureText(leg.routeLabel).width > cardW - 68) {
        rFont -= 1;
        ctx.font = `800 ${rFont}px "Plus Jakarta Sans", sans-serif`;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(leg.routeLabel, cx + 44, cy + 84);

      let tFont = 18.5;
      ctx.font = `600 ${tFont}px "Plus Jakarta Sans", sans-serif`;
      while (tFont > 14.5 && ctx.measureText(leg.flightTeaser).width > cardW - 68) {
        tFont -= 0.5;
        ctx.font = `600 ${tFont}px "Plus Jakarta Sans", sans-serif`;
      }
      ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
      ctx.fillText(leg.flightTeaser, cx + 44, cy + 118);

      ctx.restore();
    }

    drawHighlightScene(leg, localHighlightT, highlightDur) {
      const ctx = this.ctx;
      const p = clamp(localHighlightT / highlightDur, 0, 1);
      const photos = leg.photos.length ? leg.photos : [null];
      const slideCount = photos.length;
      const rawPos = p * slideCount;
      const activeIdx = Math.min(slideCount - 1, Math.floor(rawPos));
      const slideLocal = rawPos - activeIdx;

      const dir = activeIdx % 2 === 0 ? 1 : -1;
      const sCur = 1.005 + 0.03 * slideLocal;
      const pxCur = dir * (-5 + 10 * slideLocal);
      const pyCur = -4 + 8 * slideLocal;
      const curPhoto = photos[activeIdx];
      this.drawFullScreenPhoto(curPhoto, leg, sCur, pxCur, pyCur);

      let activeCaption = (curPhoto && curPhoto.caption) || '';

      if (activeIdx < slideCount - 1 && slideLocal > 0.76) {
        const blend = smootherstep((slideLocal - 0.76) / 0.24);
        const nextPhoto = photos[activeIdx + 1];
        const nextDir = (activeIdx + 1) % 2 === 0 ? 1 : -1;
        ctx.save();
        ctx.globalAlpha = blend;
        this.drawFullScreenPhoto(nextPhoto, leg, 1.005, nextDir * -5, -4);
        ctx.restore();
        if (blend > 0.5 && nextPhoto && nextPhoto.caption) {
          activeCaption = nextPhoto.caption;
        }
      }

      // Top & bottom contrast gradients over full-bleed photo
      const topGrad = ctx.createLinearGradient(0, 0, 0, 355);
      topGrad.addColorStop(0, 'rgba(5, 10, 20, 0.54)');
      topGrad.addColorStop(0.65, 'rgba(5, 10, 20, 0.24)');
      topGrad.addColorStop(1, 'rgba(5, 10, 20, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, W, 355);

      const botGrad = ctx.createLinearGradient(0, 1180, 0, H);
      botGrad.addColorStop(0, 'rgba(5, 10, 20, 0)');
      botGrad.addColorStop(0.30, 'rgba(5, 10, 20, 0.68)');
      botGrad.addColorStop(0.64, 'rgba(5, 10, 20, 0.88)');
      botGrad.addColorStop(1, 'rgba(5, 10, 20, 0.94)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, 1180, W, H - 1180);

      // Location pill inside safe zone (x = 116, y = 280..322)
      const enter = easeOutCubic(localHighlightT / 0.36);
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.translate(SAFE_X + 8, 280 + (1 - enter) * 12);
      let locFont = 18;
      ctx.font = `700 ${locFont}px "Plus Jakarta Sans", sans-serif`;
      while (locFont > 14 && ctx.measureText(leg.locationPill).width + 36 > SAFE_W - 24) {
        locFont -= 0.5;
        ctx.font = `700 ${locFont}px "Plus Jakarta Sans", sans-serif`;
      }
      const locW = Math.min(SAFE_W - 24, ctx.measureText(leg.locationPill).width + 36);
      roundRect(ctx, 0, 0, locW, 42, 21);
      ctx.fillStyle = 'rgba(10, 18, 34, 0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.fillText(leg.locationPill, 18, 27);
      ctx.restore();

      // Compact Bottom Stack inside [x = 122..912, y <= 1560]
      const textLeft = SAFE_X + 14;
      const maxContentW = SAFE_TEXT_W - 14;
      const pillMaxRight = textLeft + maxContentW;

      let pillRows = 0;
      if (leg.pills.length > 0) {
        pillRows = 1;
        ctx.font = '600 17.5px "Plus Jakarta Sans", sans-serif';
        let testX = textLeft;
        leg.pills.forEach((pill) => {
          const pw = ctx.measureText(pill).width + 28;
          if (testX + pw > pillMaxRight && testX > textLeft) {
            pillRows++;
            testX = textLeft + pw + 8;
          } else {
            testX += pw + 8;
          }
        });
      }

      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      const capLines = activeCaption ? wrapTextLines(ctx, `“${activeCaption}”`, maxContentW, 2) : [];

      const singleTitle = String(leg.title || '').replace(/\s*\n\s*/g, ' ');
      let titleFont = 35;
      ctx.font = `800 ${titleFont}px "Plus Jakarta Sans", sans-serif`;
      while (titleFont > 23 && ctx.measureText(singleTitle).width > maxContentW) {
        titleFont -= 1;
        ctx.font = `800 ${titleFont}px "Plus Jakarta Sans", sans-serif`;
      }

      const pillH = 38;
      const pillRowStep = 46;
      const pillAreaH = pillRows > 0 ? pillRows * pillH + (pillRows - 1) * 8 : 0;
      const pillsStartY = SAFE_BOT_Y - pillAreaH;
      const capLineStep = 29;
      const lastTextBottom = pillRows > 0 ? pillsStartY - 18 : SAFE_BOT_Y - 8;
      const firstCapY = capLines.length > 0 ? lastTextBottom - (capLines.length - 1) * capLineStep : lastTextBottom;
      const firstTitleY = capLines.length > 0 ? firstCapY - 32 : lastTextBottom - 4;
      const chapterTagY = firstTitleY - Math.round(titleFont + 10);
      const dotsY = chapterTagY - 28;

      ctx.save();
      ctx.globalAlpha = enter;
      ctx.translate(0, (1 - enter) * 18);

      for (let d = 0; d < slideCount; d++) {
        const isAct = d === activeIdx;
        roundRect(ctx, textLeft + d * 18, dotsY, isAct ? 15 : 7, 7, 3.5);
        ctx.fillStyle = isAct ? leg.accent : 'rgba(255, 255, 255, 0.44)';
        ctx.fill();
      }

      ctx.fillStyle = leg.accent;
      roundRect(ctx, textLeft, chapterTagY - 18, 6, 21, 3);
      ctx.fill();

      let chapFont = 17;
      ctx.font = `800 ${chapFont}px "Plus Jakarta Sans", sans-serif`;
      while (chapFont > 13.5 && ctx.measureText(leg.chapterHeader).width > maxContentW - 18) {
        chapFont -= 0.5;
        ctx.font = `800 ${chapFont}px "Plus Jakarta Sans", sans-serif`;
      }
      ctx.fillStyle = leg.accent;
      ctx.textAlign = 'left';
      ctx.fillText(leg.chapterHeader, textLeft + 15, chapterTagY);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${titleFont}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(singleTitle, textLeft, firstTitleY);

      if (capLines.length > 0) {
        ctx.fillStyle = '#FEF3C7';
        ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
        capLines.forEach((cl, ci) => {
          ctx.fillText(cl, textLeft, firstCapY + ci * capLineStep);
        });
      }

      if (pillRows > 0) {
        let px = textLeft;
        let py = pillsStartY;
        ctx.font = '600 17.5px "Plus Jakarta Sans", sans-serif';
        leg.pills.forEach((pill, idx) => {
          const pAlpha = clamp((localHighlightT - 0.06 - idx * 0.04) / 0.25, 0, 1);
          const pw = ctx.measureText(pill).width + 28;
          if (px + pw > pillMaxRight && px > textLeft) {
            px = textLeft;
            py += pillRowStep;
          }
          ctx.save();
          ctx.globalAlpha = enter * pAlpha;
          roundRect(ctx, px, py, pw, pillH, 19);
          ctx.fillStyle = 'rgba(10, 18, 34, 0.78)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(pill, px + 14, py + 25);
          ctx.restore();
          px += pw + 8;
        });
      }

      ctx.restore();
    }

    drawFinale(localT, dur) {
      const ctx = this.ctx;
      const tl = this.timeline;
      const p = clamp(localT / dur, 0, 1);
      const enter = easeOutCubic(localT / 0.55);

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0B1D36');
      bg.addColorStop(0.45, '#09172C');
      bg.addColorStop(1, '#0D1526');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const mapCard = { x: SAFE_X, y: 342, w: SAFE_W, h: 256, r: 24 };
      const span = tl.finaleCam.span * (1.03 - 0.03 * easeOutCubic(p));
      this.drawWorldMap(
        tl.finaleCam.lon,
        tl.finaleCam.my,
        span,
        tl.unlockedAll,
        tl.legs.length,
        null,
        0,
        0,
        mapCard.y + mapCard.h * 0.5,
        mapCard
      );

      ctx.save();
      roundRect(ctx, mapCard.x, mapCard.y, mapCard.w, mapCard.h, mapCard.r);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = enter;
      ctx.translate(0, (1 - enter) * 18);
      ctx.textAlign = 'center';

      const topHeader = tl.travelersSubtitle
        ? `✈️  ${tl.reelTitle.toUpperCase()}  ·  ${tl.travelersSubtitle.toUpperCase()}`
        : `✈️  ${tl.reelTitle.toUpperCase()}`;
      let hFont = 18.5;
      ctx.font = `800 ${hFont}px "Plus Jakarta Sans", sans-serif`;
      while (hFont > 13 && ctx.measureText(topHeader).width > SAFE_W) {
        hFont -= 0.5;
        ctx.font = `800 ${hFont}px "Plus Jakarta Sans", sans-serif`;
      }
      ctx.fillStyle = '#FCD34D';
      ctx.fillText(topHeader, W / 2, 212);

      const gradNum = ctx.createLinearGradient(220, 232, 860, 300);
      gradNum.addColorStop(0, '#FEF08A');
      gradNum.addColorStop(0.5, '#F59E0B');
      gradNum.addColorStop(1, '#FB7185');
      ctx.fillStyle = gradNum;
      ctx.font = '800 72px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${Math.round(tl.totalKm).toLocaleString('en-US')} KM`, W / 2, 286);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `🌍  ${tl.totalTrips} ${tl.totalTrips === 1 ? 'Trip' : 'Trips'} · ${tl.destinationCount} ${tl.destinationCount === 1 ? 'Country' : 'Destinations'} — ${tl.yearLabel} Wrapped`,
        W / 2,
        322
      );

      // Best-photo mosaic across all trips inside [SAFE_X..SAFE_X+SAFE_W, 614..1410]
      const rowCounts = buildRowCounts(tl.legs.length);
      if (rowCounts.length > 0) {
        const gridTop = 614;
        const gridW = SAFE_W;
        const gridTotalH = 796;
        const rowGap = 10;
        const numRows = rowCounts.length;
        const th = Math.floor((gridTotalH - (numRows - 1) * rowGap) / numRows);

        let itemIdx = 0;
        rowCounts.forEach((colsInRow, rIdx) => {
          const colGap = colsInRow >= 4 ? 10 : 12;
          const tw = (gridW - (colsInRow - 1) * colGap) / colsInRow;
          const ty = gridTop + rIdx * (th + rowGap);

          for (let cIdx = 0; cIdx < colsInRow; cIdx++) {
            const leg = tl.legs[itemIdx];
            const tx = SAFE_X + cIdx * (tw + colGap);
            const ta = easeOutCubic((localT - 0.06 - itemIdx * 0.03) / 0.42);

            ctx.save();
            ctx.globalAlpha = enter * ta;
            roundRect(ctx, tx, ty, tw, th, 16);
            ctx.clip();

            if (leg.heroPhoto && leg.heroPhoto.imgEl && leg.heroPhoto.imgEl.complete && leg.heroPhoto.imgEl.naturalWidth) {
              const panRatio = th / 1400;
              this.drawCoverImage(
                leg.heroPhoto.imgEl,
                tx,
                ty,
                tw,
                th,
                1.03 + 0.03 * p,
                (Number(leg.heroPhoto.panX) || 0) * panRatio,
                (Number(leg.heroPhoto.panY) || 0) * panRatio
              );
            } else {
              ctx.fillStyle = '#142949';
              ctx.fillRect(tx, ty, tw, th);
              ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(leg.destCity.flag || '✈️', tx + tw / 2, ty + th / 2 + 12);
            }

            const lg = ctx.createLinearGradient(0, ty + th - 46, 0, ty + th);
            lg.addColorStop(0, 'rgba(5, 10, 22, 0)');
            lg.addColorStop(0.45, 'rgba(5, 10, 22, 0.72)');
            lg.addColorStop(1, 'rgba(5, 10, 22, 0.92)');
            ctx.fillStyle = lg;
            ctx.fillRect(tx, ty + th - 46, tw, 46);

            let lblFont = colsInRow >= 4 ? 13.5 : 15.5;
            ctx.font = `700 ${lblFont}px "Plus Jakarta Sans", sans-serif`;
            while (lblFont > 11 && ctx.measureText(leg.mosaicLabel).width > tw - 18) {
              lblFont -= 0.5;
              ctx.font = `700 ${lblFont}px "Plus Jakarta Sans", sans-serif`;
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'left';
            ctx.fillText(leg.mosaicLabel, tx + 10, ty + th - 11);
            ctx.restore();

            ctx.save();
            ctx.globalAlpha = enter * ta;
            roundRect(ctx, tx, ty, tw, th, 16);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();

            itemIdx++;
          }
        });
      }

      // Country flags row
      const flags = tl.flags;
      if (flags.length > 0) {
        const fSpacing = Math.min(92, Math.floor((SAFE_W - 60) / Math.max(1, flags.length - 1)));
        const fStart = W / 2 - ((flags.length - 1) * fSpacing) / 2;
        ctx.textAlign = 'center';
        ctx.font = '34px "Plus Jakarta Sans", sans-serif';
        flags.forEach((fl, fi) => {
          ctx.fillText(fl, fStart + fi * fSpacing, 1460);
        });
      }

      // Closing banner ending cleanly at y = 1560
      const ctaW = SAFE_W - 16;
      const ctaX = (W - ctaW) / 2;
      const ctaY = 1488;
      const ctaH = 72;
      roundRect(ctx, ctaX, ctaY, ctaW, ctaH, 36);
      const nextGrad = ctx.createLinearGradient(ctaX, ctaY, ctaX + ctaW, ctaY + ctaH);
      nextGrad.addColorStop(0, '#F59E0B');
      nextGrad.addColorStop(1, '#EC4899');
      ctx.fillStyle = nextGrad;
      ctx.fill();

      let ctaFont = 23.5;
      const ctaLabel = `✨  ${tl.closingBanner}`;
      ctx.font = `800 ${ctaFont}px "Plus Jakarta Sans", sans-serif`;
      while (ctaFont > 15 && ctx.measureText(ctaLabel).width > ctaW - 44) {
        ctaFont -= 0.5;
        ctx.font = `800 ${ctaFont}px "Plus Jakarta Sans", sans-serif`;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(ctaLabel, W / 2, ctaY + 45);

      ctx.restore();
    }

    drawSafeZoneOverlay() {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(SAFE_X, SAFE_TOP, SAFE_W, SAFE_BOT_Y - SAFE_TOP);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(10, 18, 34, 0.85)';
      roundRect(ctx, SAFE_X + 12, SAFE_BOT_Y + 12, 420, 34, 8);
      ctx.fill();
      ctx.fillStyle = '#7DD3FC';
      ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Phone & Reels UI Safe Zone (iPhone 17 / Pixel 11)', SAFE_X + 24, SAFE_BOT_Y + 34);
      ctx.restore();
    }

    renderAtTime(timeSec, isExporting = false) {
      const tl = this.timeline;
      if (!tl) return;
      const ctx = this.ctx;
      const t = clamp(timeSec, 0, Math.max(0.001, tl.totalDuration - 0.0001));

      if (tl.legs.length === 0 || t >= tl.finaleStart) {
        this.drawFinale(Math.max(0, t - tl.finaleStart), tl.finaleDur);
        if (this.showSafeZoneGuide && !isExporting) this.drawSafeZoneOverlay();
        return;
      }

      let legIdx = 0;
      for (let i = 0; i < tl.legs.length; i++) {
        if (t >= tl.legs[i].start && t < tl.legs[i].end) {
          legIdx = i;
          break;
        }
      }

      const leg = tl.legs[legIdx];
      const flyDur = leg.flyEnd - leg.start;
      const highDur = leg.end - leg.flyEnd;
      const isFlying = t < leg.flyEnd;

      const rawFly = isFlying ? clamp((t - leg.start) / flyDur, 0, 1) : 1.0;
      const planeU = isFlying ? smootherstep((rawFly - 0.06) / 0.82) : 1.0;
      const camEase = isFlying ? easeInOutSine(rawFly) : 1.0;
      const arrivalPulse = isFlying && rawFly > 0.78 ? clamp((rawFly - 0.78) / 0.22, 0, 1) : 0;

      const unlocked = new Set([tl.homeCity.iso3]);
      for (let i = 0; i < legIdx; i++) {
        tl.legs[i].unlockCountries.forEach((c) => c && unlocked.add(c));
      }
      if (planeU >= 0.85) {
        leg.unlockCountries.forEach((c) => c && unlocked.add(c));
      }

      const getCam = (l, e) => ({
        lon: l.cam0.lon + (l.cam1.lon - l.cam0.lon) * e,
        my: l.cam0.my + (l.cam1.my - l.cam0.my) * e,
        span: l.cam0.span * Math.pow(l.cam1.span / l.cam0.span, e)
      });

      const currentKm = leg.kmStart + (leg.kmEnd - leg.kmStart) * planeU;

      if (isFlying) {
        const cam = getCam(leg, camEase);
        this.drawWorldMap(cam.lon, cam.my, cam.span, unlocked, legIdx, leg, planeU, arrivalPulse);
        const cardAlpha = leg.showIntroBanner
          ? 1 - clamp((rawFly - 0.78) / 0.22, 0, 1)
          : Math.min(clamp(rawFly / 0.16, 0, 1), 1 - clamp((rawFly - 0.86) / 0.14, 0, 1));
        this.drawFlightBottomCard(leg, cardAlpha);
      } else {
        const ht = t - leg.flyEnd;
        const popInDur = 0.40;
        const exitFadeDur = 0.36;

        if (ht < popInDur) {
          const cam = getCam(leg, 1.0);
          const proj = this.drawWorldMap(cam.lon, cam.my, cam.span, unlocked, legIdx, leg, 1.0, 1.0);
          const popFrac = smootherstep(ht / popInDur);
          const destLon = cam.lon + shortestDeltaLon(cam.lon, leg.L1);
          const [pinX, pinY] = proj(destLon, leg.destCity.lat, false);
          const boxW = Math.max(24, W * popFrac);
          const boxH = Math.max(24, H * popFrac);
          const bx = pinX * (1 - popFrac);
          const by = pinY * (1 - popFrac);
          const radius = (1 - popFrac) * 44;

          ctx.save();
          roundRect(ctx, bx, by, boxW, boxH, radius);
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.clip();
          ctx.translate(bx, by);
          ctx.scale(popFrac, popFrac);
          this.drawHighlightScene(leg, ht, highDur);
          ctx.restore();
        } else if (ht > highDur - exitFadeDur) {
          const fadeOut = smootherstep((highDur - ht) / exitFadeDur);
          if (legIdx + 1 < tl.legs.length) {
            const nextLeg = tl.legs[legIdx + 1];
            const nextCam = getCam(nextLeg, 0.0);
            const nextUnlocked = new Set(unlocked);
            leg.unlockCountries.forEach((c) => c && nextUnlocked.add(c));
            this.drawWorldMap(nextCam.lon, nextCam.my, nextCam.span, nextUnlocked, legIdx + 1, nextLeg, 0.0, 0.0);
          } else {
            this.drawFinale(0.0, tl.finaleDur);
          }
          ctx.save();
          ctx.globalAlpha = fadeOut;
          this.drawHighlightScene(leg, ht, highDur);
          ctx.restore();
        } else {
          this.drawHighlightScene(leg, ht, highDur);
        }
      }

      const numStr = String(legIdx + 1).padStart(2, '0');
      const totStr = String(tl.totalTrips).padStart(2, '0');
      const hudLabel = isFlying
        ? `✈️  ${leg.routeLabel}`
        : `${numStr} / ${totStr}  ·  ${leg.destCity.name.toUpperCase()} ${leg.destCity.flag}`;
      this.drawKmOdometerHUD(currentKm, hudLabel);

      if (this.showSafeZoneGuide && !isExporting) {
        this.drawSafeZoneOverlay();
      }
    }
  }

  window.WrappedRenderer = WrappedRenderer;
})();
