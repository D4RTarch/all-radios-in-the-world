// Globo 3D (Three.js): esfera texturizada, marcadores por pais,
// rotacao por arrastar com inercia, zoom por rolagem e clique via raycasting.
// Lat/lon -> vetor segue a convencao das texturas equiretangulares do Three.js.

import * as THREE from "three";
import { centroidFor, matchLocalityForStation } from "./countryCentroids.js";

// Fronteiras embutidas no projeto (mesma origem, sempre disponivel);
// o GitHub raw entra so como reserva se o ficheiro local faltar.
const BORDERS_GEOJSON_URLS = [
  "data/countries.geo.json",
  "https://raw.githubusercontent.com/johan/world.geo.json/master/countries.geo.json",
];

const EARTH_TEXTURE_URL =
  "https://cdn.jsdelivr.net/npm/three-globe@2.31.0/example/img/earth-blue-marble.jpg";
const EARTH_DARK_TEXTURE_URL =
  "https://cdn.jsdelivr.net/npm/three-globe@2.31.0/example/img/earth-dark.jpg";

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
        // longitude wrap: celulas alem de ±180 nao existem na grelha;
        // a celula espelhada cobre a data line em coordenadas separadas.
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

function latLonToVec3(lat, lon, radius) {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

export class Globe {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{onCountryClick?: (country:{name:string, iso:string, stationcount:number})=>void,
   *          onReady?: ()=>void, onError?: (msg:string)=>void}} callbacks
   */
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.onCountryClick = callbacks.onCountryClick || (() => {});
    this.onCountryHover = callbacks.onCountryHover || (() => {});
    this.onStationHover = callbacks.onStationHover || (() => {});
    this.onStationClick = callbacks.onStationClick || (() => {});
    this.onZoomCountry = callbacks.onZoomCountry || (() => {});
    this.onDeepZoom = callbacks.onDeepZoom || (() => {});
    this.onReady = callbacks.onReady || (() => {});
    this.onError = callbacks.onError || (() => {});
    this.lastHoverCheck = 0;

    this.selected = null; // {name, iso, stationcount}
    this.hitMeshes = [];  // esferas invisiveis clicaveis (uma por pais)
    this.markerMeshes = [];
    this.dragging = false;
    this.velocity = { x: 0, y: 0 };
    this.lastX = 0;
    this.lastY = 0;
    this.moved = 0;
    this.hasInteracted = false;

    this.bordersVisible = true;
    this.bordersGroup = null;
    this.labelSprites = [];
    this.countryFeatures = [];
    this.stationVisual = null;
    this.stationHit = null;
    this.stationHitData = [];
    this.markersCountry = null;
    this.markersStations = [];
    this.localityCache = new Map(); // ISO -> Promise<localidades[]|null>
    this.localityGroup = null;
    this.localitySprites = [];
    this.targetZoomZ = null; // zoom animado (clique em pais / duplo clique)
    this.reducedMotion = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    this._tmpV = new THREE.Vector3();

    this.initScene();
    this.bindEvents();
    this.animate();
    this.loadTexture(false);
    setTimeout(() => this.onReady(), 4000); // o overlay de carga nunca fica preso
    this.loadBorders();
  }

  initScene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.camera.position.set(0, 0, 2.8);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    const dir = new THREE.DirectionalLight(0xffffff, 1.6);
    dir.position.set(5, 3, 5);
    this.scene.add(dir);

    this.group = new THREE.Group();
    this.scene.add(this.group);

    // Cor de reserva: usada enquanto (e se) a textura externa falhar.
    this.earthMat = new THREE.MeshPhongMaterial({ color: 0x232323, shininess: 12 });
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), this.earthMat);
    this.group.add(this.earth);

    // leve inclinacao inicial para enquadrar melhor as Americas/Atlantico
    this.group.rotation.x = 0.25;
    this.group.rotation.y = -0.8;

    this.resize();
  }

  loadTexture(dark) {
    const url = dark ? EARTH_DARK_TEXTURE_URL : EARTH_TEXTURE_URL;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        this.earthMat.map = texture;
        this.earthMat.color.set(0x8f959e); // textura dessaturada/escura a combinar com o mapa
        this.earthMat.needsUpdate = true;
        this.onReady();
      },
      undefined,
      () => {
        // Textura falhou (rede/CORS): mantem a cor solida — o globo segue usable.
        this.onReady();
      }
    );
  }

  /** dark=true usa a textura noturna (modo claro da pagina) e vice-versa. */
  setTheme(dark) {
    this.loadTexture(dark);
  }

  /**
   * Fronteiras dos paises + nome de cada pais sobre o globo.
   * GeoJSON mundial (johan/world.geo.json, 180 paises): linhas brancas
   * subtis e um sprite de texto por pais, so visivel na face virada
   * para a camera. Se o fetch falhar, o globo segue sem fronteiras.
   */
  async loadBorders() {
    try {
      let geo = null;
      for (const url of BORDERS_GEOJSON_URLS) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          geo = await res.json();
          break;
        } catch { /* tenta a proxima fonte */ }
      }
      if (!geo) return;
      const features = Array.isArray(geo.features) ? geo.features : [];
      const positions = [];
      const labels = [];
      const featureInfos = [];

      for (const feature of features) {
        const name = feature?.properties?.name;
        if (!name || name === "Antarctica") continue;
        const geom = feature.geometry;
        if (!geom) continue;
        const polygons = geom.type === "Polygon" ? [geom.coordinates]
          : geom.type === "MultiPolygon" ? geom.coordinates : [];

        let bestRing = null;
        const bbox = { minLon: Infinity, maxLon: -Infinity, minLat: Infinity, maxLat: -Infinity };
        for (const poly of polygons) {
          for (const ring of poly) {
            for (const [lon, lat] of ring) {
              if (lon < bbox.minLon) bbox.minLon = lon;
              if (lon > bbox.maxLon) bbox.maxLon = lon;
              if (lat < bbox.minLat) bbox.minLat = lat;
              if (lat > bbox.maxLat) bbox.maxLat = lat;
            }
          }
          for (const ring of poly) {
            for (let i = 0; i < ring.length - 1; i++) {
              const [lon1, lat1] = ring[i];
              const [lon2, lat2] = ring[i + 1];
              const a = latLonToVec3(lat1, lon1, 1.004);
              const b = latLonToVec3(lat2, lon2, 1.004);
              positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
            }
          }
          const outer = poly[0];
          if (outer && (!bestRing || outer.length > bestRing.length)) bestRing = outer;
        }
        if (bestRing) {
          // centroide esferico do maior anel (trata cruzamento da linha de data)
          const sum = new THREE.Vector3();
          for (const [lon, lat] of bestRing) sum.add(latLonToVec3(lat, lon, 1));
          if (sum.lengthSq() > 0) {
            const pos = sum.normalize().multiplyScalar(1.015);
            labels.push({ name, pos });
            featureInfos.push({ name, polygons, bbox, centerPos: pos.clone() });
          }
        }
      }
      if (!positions.length) return;

      const group = new THREE.Group();
      const lineGeom = new THREE.BufferGeometry();
      lineGeom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      const lines = new THREE.LineSegments(
        lineGeom,
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38 })
      );
      group.add(lines);

      this.labelSprites = labels.map((l) => {
        const sprite = this.makeTextSprite(l.name);
        sprite.position.copy(l.pos);
        group.add(sprite);
        return sprite;
      });

      group.visible = this.bordersVisible;
      this.group.add(group);
      this.bordersGroup = group;
      this.countryFeatures = featureInfos;
    } catch {
      /* fronteiras sao enfeite: falha silenciosa, globo continua */
    }
  }

  makeTextSprite(text, opts = {}) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    let size = opts.size || 30;
    ctx.font = `600 ${size}px system-ui, "Segoe UI", sans-serif`;
    while (ctx.measureText(text).width > 238 && size > 13) {
      size -= 2;
      ctx.font = `600 ${size}px system-ui, "Segoe UI", sans-serif`;
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(4, 18, 44, 0.9)";
    ctx.strokeText(text, 128, 34);
    ctx.fillStyle = opts.fill || "#ffffff";
    ctx.fillText(text, 128, 34);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new THREE.SpriteMaterial({
      map: texture, transparent: true, opacity: 0, depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    const scaleW = opts.scaleW || 0.25;
    sprite.scale.set(scaleW, scaleW / 4, 1);
    sprite.userData.baseScaleW = scaleW;
    sprite.renderOrder = 3;
    return sprite;
  }

  makeDotTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.75, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  zoomTo(z) {
    this.targetZoomZ = z;
  }

  setBordersVisible(visible) {
    this.bordersVisible = visible;
    if (this.bordersGroup) this.bordersGroup.visible = visible;
  }

  // ---- bolas das radios do pais selecionado ----
  // A fonte nao publica lat/lon por radio: as posicoes sao aproximadas,
  // espalhadas dentro do poligono real do pais (semente estavel por estacao).

  findFeatureForCountry(country) {
    if (!this.countryFeatures.length || !country) return null;
    const byName = this.countryFeatures.find(
      (f) => f.name.toLowerCase() === String(country.name || "").toLowerCase()
    );
    if (byName) return byName;
    const c = centroidFor(country);
    if (!c) return null;
    const target = latLonToVec3(c.lat, c.lon, 1);
    let best = null;
    let bestDot = 0.9;
    for (const f of this.countryFeatures) {
      const d = f.centerPos.clone().normalize().dot(target);
      if (d > bestDot) { bestDot = d; best = f; }
    }
    return best;
  }

  pointInPolygons(lon, lat, polygons) {
    const ringContains = (ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    for (const poly of polygons) {
      if (!ringContains(poly[0])) continue;
      let inHole = false;
      for (let h = 1; h < poly.length; h++) if (ringContains(poly[h])) { inHole = true; break; }
      if (!inHole) return true;
    }
    return false;
  }

  seededRand(station) {
    let seed = 2166136261;
    const s = String(station.stationuuid || station.name || "");
    for (let i = 0; i < s.length; i++) { seed ^= s.charCodeAt(i); seed = Math.imul(seed, 16777619); }
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** lat/lon aproximado da radio: ponto dentro do poligono (ou jitter no centroide). */
  stationLatLon(station, feature, centroid) {
    // coordenadas reais casadas na geracao do snapshot (nome/estado -> cidade)
    if (Number.isFinite(station.lat) && Number.isFinite(station.lon)) {
      return { lat: station.lat, lon: station.lon };
    }
    const rand = this.seededRand(station);
    if (feature) {
      const b = feature.bbox;
      for (let tries = 0; tries < 60; tries++) {
        const lon = b.minLon + rand() * (b.maxLon - b.minLon);
        const lat = b.minLat + rand() * (b.maxLat - b.minLat);
        if (this.pointInPolygons(lon, lat, feature.polygons)) return { lat, lon };
      }
    }
    const spread = feature
      ? Math.max(1.5, Math.min(10, (feature.bbox.maxLon - feature.bbox.minLon) / 6))
      : 3;
    const jitter = () => ((rand() + rand() + rand()) / 3 - 0.5) * 2 * spread;
    return { lat: centroid.lat + jitter(), lon: centroid.lon + jitter() };
  }

  stationPosition(station, feature, centroid) {
    const { lat, lon } = this.stationLatLon(station, feature, centroid);
    return latLonToVec3(lat, lon, 1.008);
  }

  /**
   * Localidades reais do pais (GeoNames cities1000, CC BY 4.0), geradas
   * por pais em data/cities/<ISO2>.json: [[nome,lat,lon,populacao],...]
   * por ordem de populacao. Carrega so quando um pais e selecionado.
   */
  loadLocalities(iso) {
    if (this.localityCache.has(iso)) return this.localityCache.get(iso);
    const promise = (async () => {
      try {
        let rows = null;
        const res = await fetch(`data/cities/${iso}.json`);
        if (res.ok) {
          rows = await res.json();
        } else {
          // deploy empacotado (zip): todas as cidades num ficheiro so
          if (!this._citiesAllPromise) {
            this._citiesAllPromise = fetch("data/cities-all.json")
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null);
          }
          const all = await this._citiesAllPromise;
          rows = all?.[iso] || null;
        }
        if (!rows) return null;
        return rows.map(([name, lat, lon, pop]) => ({ name, lat, lon, pop: pop || 0 }));
      } catch {
        return null;
      }
    })();
    this.localityCache.set(iso, promise);
    return promise;
  }

  showStationMarkers(country, stations) {
    this.clearStationMarkers(false);
    const list = (stations || []).slice(0, 20000); // todas as radios do pais
    this.markersCountry = country;
    this.markersStations = list;
    if (!country || !list.length) return;
    // 1) imediato: bolas dentro do poligono do pais
    this.renderStationMarkers(country, list, null);
    // 2) quando as localidades do pais chegarem, as bolas assentam nelas
    //    e os nomes das localidades aparecem no mapa (como na referencia)
    const iso = (country.iso || "").toUpperCase();
    if (iso) {
      this.loadLocalities(iso).then((localities) => {
        if (this.markersCountry !== country) return; // trocou de pais entretanto
        if (localities && localities.length) this.renderStationMarkers(country, list, localities);
      });
    }
  }

  renderStationMarkers(country, list, localities) {
    this.removeStationMeshes();
    const feature = this.findFeatureForCountry(country);
    let centroid = centroidFor(country);
    if (!centroid && feature) {
      const v = feature.centerPos.clone().normalize();
      const phi = Math.atan2(Math.hypot(v.x, v.z), v.y);
      centroid = {
        lat: 90 - (phi * 180) / Math.PI,
        lon: (Math.atan2(v.z, -v.x) * 180) / Math.PI - 180,
      };
    }
    if (!centroid) return;

    // pontos de tamanho constante em ecra (nunca blobs gigantes no zoom fundo)
    const visualPositions = new Float32Array(list.length * 3);
    const hit = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.02, 8, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      list.length
    );
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const perLocality = new Map();
    const locGrid = localities?.length ? buildLocalityGrid(localities) : null;

    list.forEach((station, i) => {
      const base = this.stationLatLon(station, feature, centroid);
      let { lat, lon } = base;
      if (localities && localities.length) {
        // assenta na localidade real mais proxima; repetidas fazem espiral a volta dela
        const cosLat = Math.max(0.2, Math.cos((base.lat * Math.PI) / 180));
        const matched = matchLocalityForStation(station, localities);
        const bestIdx = matched ? localities.indexOf(matched) : nearestLocalityIndex(locGrid, localities, base.lat, base.lon);
        const loc = localities[bestIdx];
        const count = perLocality.get(bestIdx) || 0;
        perLocality.set(bestIdx, count + 1);
        const angle = count * 2.39996; // espiral de angulo aureo
        const radius = Math.min(0.35, 0.03 + 0.02 * Math.sqrt(count));
        lat = loc.lat + Math.sin(angle) * radius;
        lon = loc.lon + (Math.cos(angle) * radius) / cosLat;
      }
      const pos = latLonToVec3(lat, lon, 1.008);
      visualPositions[i * 3] = pos.x;
      visualPositions[i * 3 + 1] = pos.y;
      visualPositions[i * 3 + 2] = pos.z;
      m.compose(pos, q, one);
      hit.setMatrixAt(i, m);
    });
    hit.instanceMatrix.needsUpdate = true;
    const visualGeom = new THREE.BufferGeometry();
    visualGeom.setAttribute("position", new THREE.BufferAttribute(visualPositions, 3));
    const visual = new THREE.Points(visualGeom, new THREE.PointsMaterial({
      size: 9, sizeAttenuation: false, map: this.makeDotTexture(),
      transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.95, alphaTest: 0.01,
    }));
    visual.renderOrder = 4;
    hit.renderOrder = 5;
    this.group.add(visual, hit);
    this.stationVisual = visual;
    this.stationHit = hit;
    this.stationHitData = list;

    if (localities && localities.length) {
      // nomes das localidades com radios (estilo referencia: cinzento, maiusculas)
      const ranked = [...perLocality.entries()]
        .map(([idx, count]) => ({ loc: localities[idx], count }))
        .sort((a, b) => b.count - a.count || b.loc.pop - a.loc.pop)
        .slice(0, 150);
      const labelItems = ranked.map((r) => ({ loc: r.loc, assigned: true }));
      const seenLoc = new Set(labelItems.map(({ loc }) => `${loc.name}@${loc.lat},${loc.lon}`));
      // completar ate 350 com as maiores localidades do pais (contexto tipo mapa;
      // a visibilidade por zoom/populaçao trata-se no loop de animacao)
      for (const loc of localities) {
        if (labelItems.length >= 350) break;
        const key = `${loc.name}@${loc.lat},${loc.lon}`;
        if (seenLoc.has(key)) continue;
        seenLoc.add(key);
        labelItems.push({ loc, assigned: false });
      }
      // tamanho do rotulo proporcional ao pais (Portugal pequeno, EUA grande)
      const diagDeg = feature
        ? Math.hypot(feature.bbox.maxLon - feature.bbox.minLon, feature.bbox.maxLat - feature.bbox.minLat)
        : 25;
      const labelScaleW = THREE.MathUtils.clamp(diagDeg * 0.0045, 0.03, 0.18);
      const group = new THREE.Group();
      this.localitySprites = labelItems.map(({ loc, assigned }) => {
        const sprite = this.makeTextSprite(loc.name.toUpperCase(), {
          size: 24, fill: "#c6cedb", scaleW: labelScaleW,
        });
        sprite.position.copy(latLonToVec3(loc.lat, loc.lon, 1.006));
        sprite.renderOrder = 3;
        sprite.userData.pop = loc.pop || 0;
        sprite.userData.assigned = assigned;
        group.add(sprite);
        return sprite;
      });
      this.group.add(group);
      this.localityGroup = group;
    }
  }

  removeStationMeshes() {
    for (const mesh of [this.stationVisual, this.stationHit]) {
      if (!mesh) continue;
      this.group.remove(mesh);
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach((x) => x.dispose());
      else mesh.material?.dispose();
    }
    this.stationVisual = null;
    this.stationHit = null;
    this.stationHitData = [];
    if (this.localityGroup) {
      for (const sprite of this.localitySprites) {
        sprite.material.map?.dispose();
        sprite.material.dispose();
      }
      this.group.remove(this.localityGroup);
      this.localityGroup = null;
      this.localitySprites = [];
    }
  }

  clearStationMarkers(notify = true) {
    this.removeStationMeshes();
    this.markersCountry = null;
    this.markersStations = [];
    if (notify) this.onStationHover(null, 0, 0);
  }

  stationAt(e) {
    if (!this.stationHit) return null;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    const hits = raycaster.intersectObject(this.stationHit, false);
    if (!hits.length || hits[0].instanceId === undefined) return null;
    return this.stationHitData[hits[0].instanceId] || null;
  }

  centerCountry() {
    const inv = this.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(inv).normalize();
    let best = null;
    let bestDot = 0.94;
    for (const m of this.markerMeshes) {
      const d = m.position.clone().normalize().dot(dir);
      if (d > bestDot) { bestDot = d; best = m.userData.country; }
    }
    return best;
  }

  /**
   * Adiciona marcadores a partir da lista de paises da API:
   * [{name, iso3166_1, stationcount}, ...]
   */
  setCountries(countries) {
    // limpa marcadores anteriores
    for (const m of [...this.markerMeshes, ...this.hitMeshes]) {
      this.group.remove(m);
      m.geometry?.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
        else m.material.dispose();
      }
    }
    this.markerMeshes = [];
    this.hitMeshes = [];

    const withCount = countries.filter((c) => (Number(c.stationcount) || 0) > 0);
    const maxCount = Math.max(1, ...withCount.map((c) => Number(c.stationcount) || 0));

    for (const country of withCount) {
      const iso = (country.iso3166_1 || "").toUpperCase();
      const centroid = centroidFor({ iso, name: country.name });
      if (!centroid) continue;

      const count = Number(country.stationcount) || 0;
      const t = Math.log10(count + 1) / Math.log10(maxCount + 1); // 0..1
      // Bolas brancas bem pequenas em todos os paises (variacao discreta por volume).
      const radius = 0.007 + t * 0.003;
      const pos = latLonToVec3(centroid.lat, centroid.lon, 1.005);

      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      marker.position.copy(pos);
      marker.userData.country = { name: country.name, iso, stationcount: count };
      this.group.add(marker);
      this.markerMeshes.push(marker);

      // esfera de acerto maior e invisivel, para o clique ser facil
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.05, radius * 2.2), 8, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      hit.position.copy(pos);
      hit.userData.country = marker.userData.country;
      this.group.add(hit);
      this.hitMeshes.push(hit);
    }
    this.updateSelectionVisual();
  }

  selectCountry(country) {
    this.selected = country;
    this.updateSelectionVisual();
  }

  updateSelectionVisual() {
    // A escala e tratada por-frame no animate (encolhe com a distancia,
    // para nunca virar blob branco no zoom fundo); aqui so a cor.
    for (const m of this.markerMeshes) {
      m.material.color.set(0xffffff);
    }
  }

  /** Rotaciona suavemente o globo ate um pais ficar voltado para a camera. */
  rotateToCountry(country) {
    const centroid = centroidFor(country);
    if (!centroid) return;
    const targetY = THREE.MathUtils.degToRad(-centroid.lon - 90) + Math.PI / 2 - Math.PI / 2; // ver animate ideal
    // Calculo direto: queremos o ponto (lat,lon) de frente (+Z da camera).
    // Com latLonToVec3: x=-sin(phi)cos(theta), z=sin(phi)sin(theta).
    // Frente quando x=0,z>0 => theta=90deg => lon+180=90 => rotY = -lon-90 (rad).
    this.targetRotationY = THREE.MathUtils.degToRad(-centroid.lon - 90);
    this.targetRotationX = THREE.MathUtils.degToRad(centroid.lat) * 0.6;
    void targetY;
    this.targetZoomZ = 1.55; // zoom animado ate ao pais, ao clicar/selecionar
    this.hasInteracted = true;
  }

  bindEvents() {
    const canvas = this.canvas;

    canvas.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.hasInteracted = true;
      this.moved = 0;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.velocity = { x: 0, y: 0 };
      this.targetRotationY = null;
      this.targetRotationX = null;
      this.targetZoomZ = null; // arrastar cancela o voo automatico
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add("dragging");
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!this.dragging) {
        // hover: primeiro as bolas das radios, depois o pais (throttle leve)
        const now = performance.now();
        if (now - this.lastHoverCheck > 50) {
          this.lastHoverCheck = now;
          const station = this.stationAt(e);
          if (station) {
            canvas.style.cursor = "pointer";
            this.onStationHover(station, e.clientX, e.clientY);
          } else {
            this.onStationHover(null, e.clientX, e.clientY);
            const country = this.countryAt(e);
            canvas.style.cursor = country ? "pointer" : "grab";
            this.onCountryHover(country, e.clientX, e.clientY);
          }
        }
        return;
      }
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.group.rotation.y += dx * 0.005;
      this.group.rotation.x = THREE.MathUtils.clamp(
        this.group.rotation.x + dy * 0.005, -1.2, 1.2
      );
      this.velocity = { x: dy * 0.005, y: dx * 0.005 };
    });

    const endDrag = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      canvas.classList.remove("dragging");
      // clique (quase nao moveu) -> raycast no pais
      if (this.moved < 6) this.pickAt(e);
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("pointerleave", () => {
      canvas.style.cursor = "grab";
      this.onCountryHover(null, 0, 0);
    });

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.hasInteracted = true;
        this.targetZoomZ = null; // zoom manual sobrepoe o automatico
        const prevZ = this.camera.position.z;
        const next = THREE.MathUtils.clamp(this.camera.position.z + e.deltaY * 0.0035, 1.15, 6.0);
        this.camera.position.z = next;
        // ao aproximar para dentro do limiar, o pais ao centro ganha as suas radios
        if (prevZ >= 2.15 && next < 2.15) {
          const country = this.centerCountry();
          if (country) this.onZoomCountry(country);
        }
        // zoom fundo: abre o mapa 2D tipo Google Maps desse pais
        if (prevZ >= 1.45 && next < 1.45) {
          this.onDeepZoom(this.centerCountry());
        }
      },
      { passive: false }
    );

    // duplo clique: alterna entre perto (pais) e vista geral
    canvas.addEventListener("dblclick", () => {
      this.hasInteracted = true;
      if (this.camera.position.z > 2) {
        this.targetZoomZ = 1.55;
        const country = this.centerCountry();
        if (country) this.onZoomCountry(country);
      } else {
        this.targetZoomZ = 2.8;
      }
    });

    window.addEventListener("resize", () => this.resize());
  }

  countryAt(e) {
    // So considera marcadores voltados para a camera (frente do globo):
    // sem isto, um pais do outro lado apareceria sob o cursor.
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    const hits = raycaster.intersectObjects(this.hitMeshes, false);
    for (const hit of hits) {
      const worldPos = new THREE.Vector3();
      hit.object.getWorldPosition(worldPos);
      const facing = worldPos.clone().normalize().dot(this.camera.position.clone().normalize());
      if (facing > 0.25) return hit.object.userData.country || null;
    }
    return null;
  }

  pickAt(e) {
    const station = this.stationAt(e);
    if (station) {
      this.onStationClick(station);
      return;
    }
    const country = this.countryAt(e);
    if (country) {
      this.selectCountry(country);
      this.rotateToCountry(country);
      this.onCountryClick(country);
    }
  }

  resize() {
    const wrap = this.canvas.parentElement;
    if (!wrap) return;
    const w = wrap.clientWidth || 600;
    const h = wrap.clientHeight || 420;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Declutter tipo Google Maps: entre os rotulos de localidades visiveis,
   * so ficam os que nao se sobrepoem em ecra (prioridade: locais com radios,
   * depois populacao). Corre a cada 6 frames.
   */
  declutterLocalities() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    const camDir = this.camera.position.clone().normalize();
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const candidates = [];
    const wp = new THREE.Vector3();
    for (const sprite of this.localitySprites) {
      sprite.getWorldPosition(wp);
      const facing = wp.clone().normalize().dot(camDir);
      if (facing < 0.35) { sprite.userData.declutterHidden = true; continue; }
      const dist = this.camera.position.distanceTo(wp);
      const proj = wp.clone().project(this.camera);
      if (proj.z > 1 || proj.x < -1.05 || proj.x > 1.05 || proj.y < -1.05 || proj.y > 1.05) {
        sprite.userData.declutterHidden = true;
        continue;
      }
      const x = (proj.x * 0.5 + 0.5) * w;
      const y = (-proj.y * 0.5 + 0.5) * h;
      const wPx = sprite.scale.x * (h / (2 * Math.max(dist, 0.05) * tanHalf));
      candidates.push({
        sprite, x, y, w: wPx, h: wPx / 4,
        prio: (sprite.userData.assigned ? 1e9 : 0) + (sprite.userData.pop || 0),
      });
    }
    candidates.sort((a, b) => b.prio - a.prio);
    const rects = [];
    for (const c of candidates) {
      const r = { x1: c.x - c.w / 2 - 2, y1: c.y - c.h / 2 - 2, x2: c.x + c.w / 2 + 2, y2: c.y + c.h / 2 + 2 };
      const overlap = rects.some((o) => !(r.x2 < o.x1 || r.x1 > o.x2 || r.y2 < o.y1 || r.y1 > o.y2));
      c.sprite.userData.declutterHidden = overlap;
      if (!overlap) rects.push(r);
    }
  }

  setRenderingActive(active) {
    this.renderingActive = active;
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    if (this.renderingActive === false) return; // mapa 2D aberto: nao gastar GPU por tras dele
    this.frameCount = (this.frameCount || 0) + 1;
    if (!this.dragging) {
      if (this.targetRotationY !== null && this.targetRotationY !== undefined) {
        // aproxima suavemente do alvo (menor caminho angular)
        const dy = shortestAngle(this.targetRotationY - this.group.rotation.y);
        const dx = shortestAngle((this.targetRotationX || 0) - this.group.rotation.x);
        this.group.rotation.y += dy * 0.08;
        this.group.rotation.x += dx * 0.08;
        if (Math.abs(dy) < 0.002 && Math.abs(dx) < 0.002) {
          this.targetRotationY = null;
          this.targetRotationX = null;
        }
      } else if (Math.abs(this.velocity.y) > 0.0004 || Math.abs(this.velocity.x) > 0.0004) {
        this.group.rotation.y += this.velocity.y * 0.92;
        this.group.rotation.x = THREE.MathUtils.clamp(
          this.group.rotation.x + this.velocity.x * 0.92, -1.2, 1.2
        );
        this.velocity.y *= 0.92;
        this.velocity.x *= 0.92;
      } else if (!this.hasInteracted && !this.reducedMotion) {
        this.group.rotation.y += 0.0016; // giro automatico inicial
      }
      // zoom animado (clique num pais / duplo clique)
      if (this.targetZoomZ !== null && this.targetZoomZ !== undefined) {
        const dz = this.targetZoomZ - this.camera.position.z;
        this.camera.position.z += dz * 0.07;
        if (Math.abs(dz) < 0.01) {
          this.camera.position.z = this.targetZoomZ;
          this.targetZoomZ = null;
        }
      }
    }
    // bolas dos paises: encolhem com a distancia (nunca blobs brancos gigantes)
    for (const mk of this.markerMeshes) {
      mk.getWorldPosition(this._tmpV);
      const d = this.camera.position.distanceTo(this._tmpV);
      const sel = this.selected && mk.userData.country.name === this.selected.name;
      const s = THREE.MathUtils.clamp(d / 2.8, 0.18, 1.15) * (sel ? 1.8 : 1);
      mk.scale.set(s, s, s);
    }
    // nomes das localidades: tamanho fixo no mundo, declutter em ecra a cada 6 frames
    if (this.localitySprites.length) {
      if (this.frameCount % 6 === 0) this.declutterLocalities();
      const camDirL = this.camera.position.clone().normalize();
      for (const sprite of this.localitySprites) {
        sprite.getWorldPosition(this._tmpV);
        const distL = this._tmpV.length();
        const facingL = this._tmpV.normalize().dot(camDirL);
        // tamanho angular pequeno e estavel (tipo rotulos do Google Maps:
        // ~constante em ecra, nunca gigantes no zoom fundo), com teto por pais
        const sL = Math.min(0.11 * distL, sprite.userData.baseScaleW || 0.15);
        sprite.scale.set(sL, sL / 4, 1);
        // tipo Google Maps: cidades grandes primeiro, aldeias so no zoom fundo
        const pop = sprite.userData.pop || 0;
        const reqZ = pop >= 100000 ? 99 : pop >= 20000 ? 2.3 : pop >= 5000 ? 1.85 : 1.5;
        const zoomF = THREE.MathUtils.clamp((reqZ + 0.25 - this.camera.position.z) / 0.4, 0, 1);
        const shown = sprite.userData.declutterHidden ? 0 : 1;
        const opacityL = THREE.MathUtils.clamp((facingL - 0.05) / 0.35, 0, 1) * 0.92 * zoomF * shown;
        sprite.material.opacity = opacityL;
        sprite.visible = opacityL > 0.02;
      }
    }
    // nomes dos paises: opacos so na face virada para a camera
    if (this.bordersVisible && this.labelSprites.length) {
      const camDir = this.camera.position.clone().normalize();
      for (const sprite of this.labelSprites) {
        sprite.getWorldPosition(this._tmpV);
        const dist = this._tmpV.length();
        const facing = this._tmpV.normalize().dot(camDir);
        const sW = (sprite.userData.baseScaleW || 0.25) * (dist / 2.8);
        sprite.scale.set(sW, sW / 4, 1);
        // no zoom fundo o nome do pais sai e dao lugar as localidades
        const countryZoomF = THREE.MathUtils.clamp((this.camera.position.z - 1.55) / 0.5, 0, 1);
        const opacity = THREE.MathUtils.clamp((facing - 0.08) / 0.38, 0, 1) * 0.96 * countryZoomF;
        sprite.material.opacity = opacity;
        sprite.visible = opacity > 0.02;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.dispose();
  }
}

function shortestAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
