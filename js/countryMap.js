// Mapa principal: MapLibre GL com projecao GLOBO + estilo OpenFreeMap Dark.
// Tiles vetoriais gratuitos e ilimitados, sem chave nem conta
// (tiles.openfreemap.org), dados OpenStreetMap — zoom suave tipo Google
// Maps, nomes de regioes e localidades nos tiles a todos os niveis.
// Gira sozinho (como um globo) no modo mundo; ao clicar num pais, mostra
// as radios como bolas brancas nas localidades reais desse pais.
// A associacao radio->localidade e aproximada (a fonte nao publica lat/lon
// por radio): ponto semeado na area do pais -> localidade mais proxima.
import { centroidFor, matchLocalityForStation } from "./countryCentroids.js";
import { t } from "./i18n.js";

const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
const WORLD_CENTER = [-30, 20];
const WORLD_ZOOM = 1.35;

function esc(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function seededRand(seedStr) {
  let seed = 2166136261;
  const s = String(seedStr || "");
  for (let i = 0; i < s.length; i++) { seed ^= s.charCodeAt(i); seed = Math.imul(seed, 16777619); }
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ringContains(ring, lon, lat) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Grelha de 1° para vizinho mais proximo rapido (milhares de radios x localidades)
function buildLocalityGrid(localities) {
  const grid = new Map();
  localities.forEach((loc, i) => {
    const key = `${Math.floor(loc.lat)},${Math.floor(loc.lon)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });
  return grid;
}

function nearestLocalityIndex(grid, localities, lat, lon) {
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const clat = Math.floor(lat);
  const clon = Math.floor(lon);
  let best = -1;
  let bestD = Infinity;
  for (let ring = 0; ring <= 180; ring++) {
    if (best >= 0 && ring > Math.sqrt(bestD) + 1) break;
    for (let dla = -ring; dla <= ring; dla++) {
      for (let dlo = -ring; dlo <= ring; dlo++) {
        if (ring > 0 && Math.abs(dla) !== ring && Math.abs(dlo) !== ring) continue;
        const cell = grid.get(`${clat + dla},${clon + dlo}`);
        if (!cell) continue;
        for (const idx of cell) {
          const loc = localities[idx];
          const dx = (loc.lon - lon) * cosLat;
          const dy = loc.lat - lat;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = idx; }
        }
      }
    }
    if (best >= 0 && ring >= 2 && ring > Math.sqrt(bestD) + 1) break;
  }
  return best;
}

export class CountryMap {
  constructor(wrapEl, mapEl, callbacks = {}) {
    this.wrap = wrapEl;
    this.mapEl = mapEl;
    this.onPlayStation = callbacks.onPlayStation || (() => {});
    this.onCountryClick = callbacks.onCountryClick || (() => {});
    this.onModeChange = callbacks.onModeChange || (() => {});
    this.onError = callbacks.onError || (() => {});
    this.map = null;
    this.ready = null;
    this.byUuid = new Map();
    this.openCountry = null;
    this._allStations = null;
    this._allFeatures = null;
    this._allByUuid = new Map();
    this._poolCache = new Map();
    this._countryFeatures = null;
    this._byCountry = new Map();
    this._lastCountryName = "";
    this._lastCountryClickAt = 0;
    this.borders = null; // features com bbox para clique em pais
    this._autoRotate = !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    this._pauseUntil = 0;
    this._raf = null;
    this._lastT = null;
    mapEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".map-play");
      if (!btn) return;
      const station = this.byUuid.get(btn.dataset.uuid);
      if (station) this.onPlayStation(station);
    });
  }

  get isOpen() { return !this.wrap.hidden; }
  get isAutoRotate() { return this._autoRotate; }

  setAutoRotate(on) {
    this._autoRotate = on;
    if (on) this.startRotation();
  }

  close() {
    this.wrap.hidden = true;
    this.openCountry = null;
  }

  initMap() {
    if (this.map) return this.ready;
    const ml = window.maplibregl;
    this.map = new ml.Map({
      container: this.mapEl,
      style: STYLE_URL,
      projection: "globe",
      center: WORLD_CENTER,
      zoom: WORLD_ZOOM,
      maxZoom: 18,
      attributionControl: { compact: true },
    });
    this.ready = new Promise((resolve) => {
      let resolved = false;
      const resolveOnce = () => { if (!resolved) { resolved = true; resolve(); } };
      this.map.on("load", () => {
        try {
        try { this.map.setProjection({ type: "globe" }); } catch { /* versao sem setProjection */ }
        this.map.addSource("radios", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        this.map.addLayer({
          id: "radios-dots",
          type: "circle",
          source: "radios",
          paint: {
            "circle-radius": 7,
            "circle-color": "#ffffff",
            "circle-stroke-color": "#111111",
            "circle-stroke-width": 1,
            "circle-opacity": 0.95,
          },
        });
        this.map.on("click", "radios-dots", (e) => {
          const feature = e.features && e.features[0];
          if (!feature) return;
          const station = this.byUuid.get(feature.properties.uuid);
          if (!station) return;
          new ml.Popup({ closeButton: true, closeOnClick: true })
            .setLngLat(e.lngLat)
            .setHTML(
              `<strong>${esc(station.name)}</strong><br>` +
              `<small>${esc(station.country || this.openCountry?.name || "")}</small><br>` +
              `<button type="button" class="map-play" data-uuid="${esc(station.stationuuid)}">▶ Tocar rádio</button>`
            )
            .addTo(this.map);
        });
        this.map.on("mouseenter", "radios-dots", () => {
          this.map.getCanvas().style.cursor = "pointer";
        });
        this.map.on("mouseleave", "radios-dots", () => {
          this.map.getCanvas().style.cursor = "";
        });
        // camada de paises (modo mundo): uma bola por pais, clique abre esse pais
        this.map.addSource("countries", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        this.map.addLayer({
          id: "paises-dots",
          type: "circle",
          source: "countries",
          paint: {
            "circle-radius": 6,
            "circle-color": "#ffffff",
            "circle-stroke-color": "#111111",
            "circle-stroke-width": 1,
            "circle-opacity": 0.95,
          },
        });
        this.map.on("click", "paises-dots", (e) => {
          const feature = e.features && e.features[0];
          if (!feature) return;
          const country = this._byCountry.get(feature.properties.country);
          if (country) {
            this.emitCountryClick({ name: country.name, lng: e.lngLat.lng, lat: e.lngLat.lat });
          }
        });
        this.map.on("mouseenter", "paises-dots", () => {
          this.map.getCanvas().style.cursor = "pointer";
        });
        this.map.on("mouseleave", "paises-dots", () => {
          this.map.getCanvas().style.cursor = "";
        });
        this.map.on("click", (e) => {
          const hitRadios = this.map.queryRenderedFeatures(e.point, { layers: ["radios-dots"] });
          if (hitRadios.length) return;
          const feat = this.featureAt(e.lngLat.lng, e.lngLat.lat);
          if (feat) this.emitCountryClick({ name: feat.name, lng: e.lngLat.lng, lat: e.lngLat.lat });
        });
        for (const evt of ["dragstart", "zoomstart"]) {
          this.map.on(evt, () => { this._pauseUntil = performance.now() + 3500; });
        }
        for (const evt of ["dragend", "zoomend"]) {
          this.map.on(evt, () => { this._pauseUntil = performance.now() + 3500; });
        }
        this.loadBorderFeatures();
        this.startRotation();
        } catch { /* setup falhou: resolve na mesma para nao pendurar */ }
        resolveOnce();
      });
      setTimeout(resolveOnce, 8000); // estilo lento/falho nao bloqueia a app
    });
    return this.ready;
  }

  async loadBorderFeatures() {
    if (this.borders) return this.borders;
    try {
      const res = await fetch("data/countries.geo.json");
      if (!res.ok) return null;
      const geo = await res.json();
      const feats = [];
      for (const f of geo.features || []) {
        const name = f?.properties?.name;
        if (!name || name === "Antarctica" || !f.geometry) continue;
        const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates]
          : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];
        let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
        for (const poly of polygons) {
          for (const ring of poly) {
            for (const [lon, lat] of ring) {
              if (lon < minLon) minLon = lon;
              if (lon > maxLon) maxLon = lon;
              if (lat < minLat) minLat = lat;
              if (lat > maxLat) maxLat = lat;
            }
          }
        }
        feats.push({ name, polygons, bbox: { minLon, maxLon, minLat, maxLat }, area: (maxLon - minLon) * (maxLat - minLat) });
      }
      feats.sort((a, b) => a.area - b.area); // pequenos primeiro (enclaves)
      this.borders = feats;
      return feats;
    } catch {
      return null;
    }
  }

  featureAt(lng, lat) {
    if (!this.borders) return null;
    for (const f of this.borders) {
      const b = f.bbox;
      if (lng < b.minLon || lng > b.maxLon || lat < b.minLat || lat > b.maxLat) continue;
      for (const poly of f.polygons) {
        if (ringContains(poly[0], lng, lat)) return f;
      }
    }
    return null;
  }

  startRotation() {
    if (this._raf != null) return;
    const tick = (t) => {
      this._raf = requestAnimationFrame(tick);
      const dt = this._lastT ? t - this._lastT : 16;
      this._lastT = t;
      if (!this.isOpen || !this._autoRotate || this.openCountry || !this.map) return;
      if (performance.now() < this._pauseUntil) return;
      try {
        const c = this.map.getCenter();
        let lng = c.lng + dt * 0.0045; // ~360° em 80s
        lng = ((lng + 540) % 360) - 180;
        this.map.jumpTo({ center: [lng, c.lat] });
      } catch { /* mapa a inicializar */ }
    };
    this._raf = requestAnimationFrame(tick);
  }

  async openWorld(resetView = true) {
    if (typeof window.maplibregl === "undefined") {
      this.onError(t("mapUnavailable"));
      return false;
    }
    this.wrap.hidden = false;
    this.openCountry = null;
    await this.initMap();
    if (this.openCountry !== null) return true; // trocou entretanto
    this.map.resize();
    const source = this.map.getSource("radios");
    if (source) source.setData({ type: "FeatureCollection", features: [] });
    this.byUuid.clear();
    const countrySource = this.map.getSource("countries");
    if (countrySource && this._countryFeatures) countrySource.setData(this._countryFeatures);
    try { this.map.setLayoutProperty("paises-dots", "visibility", "visible"); } catch { /* noop */ }
    this.onModeChange("world");
    if (resetView) {
      try { this.map.jumpTo({ center: WORLD_CENTER, zoom: WORLD_ZOOM }); } catch { /* noop */ }
    }
    this.startRotation();
    return true;
  }

  async open(country, stations, loadLocalities) {
    if (typeof window.maplibregl === "undefined") {
      this.onError(t("mapUnavailable"));
      return false;
    }
    this.wrap.hidden = false;
    this.openCountry = country;
    const opening = this.initMap();
    setTimeout(() => this.map.resize(), 60);
    await opening;
    if (this.openCountry !== country) return true;

    let localities = [];
    try {
      localities = (await loadLocalities((country.iso || "").toUpperCase())) || [];
    } catch { localities = []; }
    if (this.openCountry !== country) return true;
    try { this.map.setLayoutProperty("paises-dots", "visibility", "none"); } catch { /* noop */ }
    this.onModeChange("country");

    const centroid = centroidFor(country);
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    const border = this.borders && this.featureAt(centroid ? centroid.lon : 0, centroid ? centroid.lat : 0);
    for (const loc of localities) {
      minLat = Math.min(minLat, loc.lat); maxLat = Math.max(maxLat, loc.lat);
      minLon = Math.min(minLon, loc.lon); maxLon = Math.max(maxLon, loc.lon);
    }
    if (!localities.length && border) {
      minLat = border.bbox.minLat; maxLat = border.bbox.maxLat;
      minLon = border.bbox.minLon; maxLon = border.bbox.maxLon;
    }
    if (!localities.length && centroid) {
      minLat = centroid.lat - 3; maxLat = centroid.lat + 3;
      minLon = centroid.lon - 3; maxLon = centroid.lon + 3;
    }

    this._ctx = { localities, centroid, minLat, maxLat, minLon, maxLon };
    const features = this.buildFeatures(stations);
    const source = this.map.getSource("radios");
    if (source) source.setData({ type: "FeatureCollection", features });

    if (isFinite(minLat) && maxLon - minLon <= 180) {
      try {
        this.map.fitBounds([[minLon, minLat], [maxLon, maxLat]], { padding: 24 });
      } catch {
        if (centroid) this.map.jumpTo({ center: [centroid.lon, centroid.lat], zoom: 5 });
      }
    } else if (centroid) {
      // span > 180 (cruza a linha de data: Russia/EUA/Fiji): centra no centroide
      const span = isFinite(minLat) ? Math.max(maxLon - minLon, maxLat - minLat) : 8;
      const estZoom = Math.max(2, Math.min(7, Math.round(10 - Math.log2(Math.max(4, span)))));
      this.map.jumpTo({ center: [centroid.lon, centroid.lat], zoom: estZoom });
    }
    return true;
  }

  buildFeatures(stations) {
    const { localities, centroid, minLat, maxLat, minLon, maxLon } = this._ctx || {};
    this.byUuid.clear();
    const perLoc = new Map();
    const locGrid = localities?.length ? buildLocalityGrid(localities) : null;
    const features = [];
    for (const station of stations || []) { // TODAS as radios do pais
      const rand = seededRand(station.stationuuid || station.name);
      let lat = (minLat + maxLat) / 2;
      let lon = (minLon + maxLon) / 2;
      if (localities && localities.length) {
        const matched = matchLocalityForStation(station, localities);
        const hasCoords = Number.isFinite(station.lat) && Number.isFinite(station.lon);
        const slat = matched ? matched.lat : hasCoords ? station.lat : minLat + rand() * (maxLat - minLat);
        const slon = matched ? matched.lon : hasCoords ? station.lon : minLon + rand() * (maxLon - minLon);
        const cosLat = Math.max(0.2, Math.cos((slat * Math.PI) / 180));
        const best = localities[nearestLocalityIndex(locGrid, localities, slat, slon)] || localities[0];
        const key = `${best.lat},${best.lon}`;
        const count = perLoc.get(key) || 0;
        perLoc.set(key, count + 1);
        const angle = count * 2.39996;
        const radius = Math.min(0.08, 0.01 + 0.008 * Math.sqrt(count));
        lat = best.lat + Math.sin(angle) * radius;
        lon = best.lon + (Math.cos(angle) * radius) / cosLat;
      } else if (Number.isFinite(station.lat) && Number.isFinite(station.lon)) {
        lat = station.lat;
        lon = station.lon;
      } else if (centroid) {
        lat = centroid.lat + (rand() - 0.5) * 4;
        lon = centroid.lon + (rand() - 0.5) * 4;
      }
      this.byUuid.set(station.stationuuid, station);
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lon, lat] },
        properties: { uuid: station.stationuuid },
      });
    }
    return features;
  }

  /** Atualiza as bolas sem voltar a enquadrar (carregamento progressivo). */
  updateStations(stations) {
    if (!this.map || !this._ctx || !this.isOpen) return;
    const source = this.map.getSource("radios");
    if (source) source.setData({ type: "FeatureCollection", features: this.buildFeatures(stations) });
  }

  // ---- todas as radios do mundo no mapa principal ----
  poolFor(feature) {
    if (this._poolCache.has(feature.name)) return this._poolCache.get(feature.name);
    const b = feature.bbox;
    let seed = 2166136261;
    for (const ch of feature.name) { seed ^= ch.charCodeAt(0); seed = Math.imul(seed, 16777619); }
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pts = [];
    for (let tries = 0; tries < 4000 && pts.length < 250; tries++) {
      const lon = b.minLon + rand() * (b.maxLon - b.minLon);
      const lat = b.minLat + rand() * (b.maxLat - b.minLat);
      for (const poly of feature.polygons) {
        if (ringContains(poly[0], lon, lat)) { pts.push({ lat, lon }); break; }
      }
    }
    this._poolCache.set(feature.name, pts);
    return pts;
  }

  emitCountryClick(payload) {
    const now = performance.now();
    if (payload.name === this._lastCountryName && now - this._lastCountryClickAt < 900) return;
    this._lastCountryName = payload.name;
    this._lastCountryClickAt = now;
    this.onCountryClick(payload);
  }

  /** Bolas dos paises no modo mundo (uma por pais, no centroide). */
  async showCountryDots(countries) {
    if (!countries?.length) return;
    const features = [];
    const byCountry = new Map();
    for (const c of countries) {
      const cen = centroidFor({ iso: c.iso3166_1 || c.iso, name: c.name });
      if (!cen) continue;
      byCountry.set(c.name, {
        name: c.name,
        iso: (c.iso3166_1 || c.iso || "").toUpperCase(),
        stationcount: c.stationcount,
      });
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [cen.lon, cen.lat] },
        properties: { country: c.name },
      });
    }
    this._countryFeatures = { type: "FeatureCollection", features };
    this._byCountry = byCountry;
    await this.initMap();
    if (!this.isOpen || this.openCountry || !this.map) return;
    const source = this.map.getSource("countries");
    if (source) source.setData(this._countryFeatures);
  }

  async buildAllFeatures(stations) {
    if (this._allFeatures) return this._allFeatures;
    const borders = (await this.loadBorderFeatures()) || [];
    const norm = (s) => String(s || "").toLowerCase().replace(/^the\s+/, "").replace(/\s+/g, " ").trim();
    const ALIASES = {
      "russian federation": "russia",
      "czechia": "czech republic",
      "turkiye": "turkey",
      "cape verde": "cabo verde",
    };
    const byNorm = new Map(borders.map((f) => [norm(f.name), f]));
    const groups = new Map();
    for (const st of stations) {
      const cname = st.country || "";
      if (!cname || cname.startsWith("Mundo")) continue;
      if (!groups.has(cname)) groups.set(cname, []);
      groups.get(cname).push(st);
    }
    const features = [];
    const byUuid = new Map();
    let gi = 0;
    for (const [cname, sts] of groups) {
      if ((gi++ % 20) === 0) await new Promise((r) => setTimeout(r, 0)); // nao bloquear a UI
      const key = norm(cname);
      let feature = byNorm.get(ALIASES[key] || key) || null;
      const cen = centroidFor({ iso: sts[0].countrycode, name: cname });
      if (!feature && cen) {
        let bd = Infinity;
        for (const f of borders) {
          const clon = (f.bbox.minLon + f.bbox.maxLon) / 2;
          const clat = (f.bbox.minLat + f.bbox.maxLat) / 2;
          const dx = (clon - cen.lon) * Math.cos((cen.lat * Math.PI) / 180);
          const dy = clat - cen.lat;
          const d = dx * dx + dy * dy;
          if (d < bd) { bd = d; feature = f; }
        }
        if (bd > 900) feature = null;
      }
      const pool = feature ? this.poolFor(feature) : null;
      for (const st of sts) {
        const rand = seededRand(st.stationuuid || st.name);
        let lat, lon;
        if (pool?.length) {
          const p = pool[(rand() * pool.length) | 0];
          lat = p.lat + (rand() - 0.5) * 0.03;
          lon = p.lon + (rand() - 0.5) * 0.03;
        } else if (cen) {
          lat = cen.lat + (rand() - 0.5) * 3;
          lon = cen.lon + (rand() - 0.5) * 3;
        } else {
          continue;
        }
        byUuid.set(st.stationuuid, st);
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lon, lat] },
          properties: { uuid: st.stationuuid },
        });
      }
    }
    this._allByUuid = byUuid;
    this._allFeatures = { type: "FeatureCollection", features };
    return this._allFeatures;
  }

  async showAllRadios(stations) {
    this._allStations = stations;
    const feats = await this.buildAllFeatures(stations);
    await this.initMap();
    if (!this.isOpen || this.openCountry || !this.map) return;
    const source = this.map.getSource("radios");
    if (source) {
      source.setData(feats);
      this.byUuid = new Map(this._allByUuid);
    }
  }
}
