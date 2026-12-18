// All Radios in the World — ponto de entrada.
// Liga: globo Three.js <-> filtros <-> lista de estacoes <-> player,
// favoritos, historico, link compartilhavel (#estacao=<uuid>) e tema.

import { Globe } from "./globe.js";
import {
  searchStations, getCountries, getLanguages, getTags,
  getStationByUuid, registerClick, getDataSource, PAGE_SIZE,
} from "./radioApi.js";
import { Player } from "./player.js";
import { CountryMap } from "./countryMap.js";
import { t, getLang, setLanguage, countryName } from "./i18n.js";
import { centroidFor } from "./countryCentroids.js";
import {
  getFavorites, getHistory, isFavorite, toggleFavorite, pushHistory,
  getBrokenUuids, addBrokenUuid,
} from "./storage.js";
import {
  createStationCard, showListState, hideListState,
  fillSelect, toast, stationMetaLine,
} from "./ui.js";

const $ = (id) => document.getElementById(id);
const els = {
  canvas: $("globe-canvas"),
  globeWrap: $("globe-wrap"),
  globeLoading: $("globe-loading"),
  countryLabel: $("globe-country-label"),
  countryName: $("globe-country-name"),
  countryCount: $("globe-country-count"),
  globeTooltip: $("globe-tooltip"),
  globeTooltipName: $("globe-tooltip-name"),
  globeTooltipMeta: $("globe-tooltip-meta"),
  bordersToggle: $("borders-toggle"),
  stationLegend: $("station-legend"),
  mapToggle: $("map-toggle"),
  mapClose: $("map-close"),
  mapRotate: $("map-rotate"),
  mapLegend: $("map-legend"),
  langSelect: $("lang-select"),
  visitCountBadge: $("visit-count-badge"),
  visitCount: $("visit-count"),
  countryMapWrap: $("country-map"),
  leafletMap: $("leaflet-map"),
  total: $("stations-total"),
  form: $("filters"),
  name: $("f-name"),
  country: $("f-country"),
  language: $("f-language"),
  tag: $("f-tag"),
  codec: $("f-codec"),
  bitrate: $("f-bitrate"),
  order: $("f-order"),
  clear: $("clear-filters"),
  tabResults: $("tab-results"),
  tabFavorites: $("tab-favorites"),
  tabHistory: $("tab-history"),
  favCount: $("fav-count"),
  histCount: $("hist-count"),
  meta: $("results-meta"),
  list: $("station-list"),
  listState: $("list-state"),
  loadMore: $("load-more"),
  audio: $("audio"),
  playerFavicon: $("player-favicon"),
  playerFaviconFallback: $("player-favicon-fallback"),
  playerTitle: $("player-title"),
  playerMeta: $("player-meta"),
  playerError: $("player-error"),
  playerPlay: $("player-play"),
  playerNext: $("player-next"),
  playerFav: $("player-fav"),
  playerShare: $("player-share"),
  playerVolume: $("player-volume"),
  toast: $("toast"),
};

// ---------------- estado ----------------
const state = {
  view: "results",        // results | favorites | history
  filters: { name: "", country: "", language: "", tag: "", codec: "", bitrateMin: 0, order: "votes" },
  offset: 0,
  stations: [],           // estacoes da lista atual (resultados)
  loading: false,
  countries: [],
  selectedGlobeCountry: null, // {name, iso, stationcount} vindo do globo/select
  searchGen: 0, // guarda contra respostas antigas a escreverem a lista nova
  renderLimit: 120, // cartoes desenhados de cada vez (o resto carrega ao clicar)
  allLoadedFor: null, // pais ja carregado por completo (evita refetch)
};

let currentStation = null; // estacao selecionada no player (snapshot ou API)
let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2600);
}

// ---------------- player ----------------
const player = new Player(els.audio, {
  initialBroken: getBrokenUuids(),
  onStateChange: ({ station, playing, loading }) => {
    currentStation = station;
    els.playerPlay.textContent = loading ? "⏳" : playing ? "⏸" : "▶";
    els.playerPlay.setAttribute("aria-label", playing ? "Pausar" : "Tocar");
    els.playerPlay.disabled = !station;
    els.playerNext.disabled = !station;
    els.playerShare.disabled = !station;
    els.playerFav.disabled = !station;
    if (station) {
      els.playerFav.textContent = isFavorite(station.stationuuid) ? "♥" : "♡";
      els.playerFav.classList.toggle("fav-on", isFavorite(station.stationuuid));
      renderList(currentListStations(), { keepScroll: true });
    }
  },
  onError: (msg) => {
    els.playerError.textContent = msg;
    els.playerError.hidden = false;
    // Bugada confirmada (apos nova tentativa): grava para ficar fora das listas.
    const brokenUuid = player.current?.stationuuid;
    if (brokenUuid && player.isBroken(brokenUuid)) addBrokenUuid(brokenUuid);
    clearTimeout(autoSkipTimer);
    // Stream morto nao deixa o ouvinte no silencio: pula para a proxima
    // radio tocavel da lista atual (as quebradas sao marcadas no Player).
    autoSkipTimer = setTimeout(() => {
      const broken = player.current?.stationuuid;
      const next = currentListStations().find(
        (s) => s.stationuuid !== broken && !player.isBroken(s.stationuuid)
      );
      if (next && broken) {
        showToast(t("streamSkip", { name: next.name }));
        playStation(next);
      } else {
        els.playerError.hidden = true;
      }
    }, 800);
  },
});
let autoSkipTimer = null;

els.playerVolume.value = String(player.volume);
els.playerVolume.addEventListener("input", () => player.setVolume(Number(els.playerVolume.value)));
els.playerPlay.addEventListener("click", () => {
  els.playerError.hidden = true;
  player.toggle();
});
els.playerNext.addEventListener("click", () => playNextInList());
els.playerFav.addEventListener("click", () => {
  if (!currentStation) return;
  toggleFavorite(currentStation);
  refreshCounts();
  renderList(currentListStations(), { keepScroll: true });
  els.playerFav.textContent = isFavorite(currentStation.stationuuid) ? "♥" : "♡";
  els.playerFav.classList.toggle("fav-on", isFavorite(currentStation.stationuuid));
});
els.playerShare.addEventListener("click", () => {
  if (currentStation) shareStation(currentStation);
});

function setPlayerStationUI(station) {
  if (!station) return;
  els.playerTitle.textContent = station.name || "Rádio sem nome";
  els.playerMeta.textContent = stationMetaLine(station) || "—";
  const fav = station.favicon || "";
  if (fav) {
    els.playerFavicon.src = fav;
    els.playerFavicon.hidden = false;
    els.playerFaviconFallback.hidden = true;
    els.playerFavicon.onerror = () => {
      els.playerFavicon.hidden = true;
      els.playerFaviconFallback.hidden = false;
    };
  } else {
    els.playerFavicon.hidden = true;
    els.playerFaviconFallback.hidden = false;
  }
  els.playerFav.textContent = isFavorite(station.stationuuid) ? "♥" : "♡";
  els.playerFav.classList.toggle("fav-on", isFavorite(station.stationuuid));
  els.playerError.hidden = true;
}

function playStation(station) {
  if (!station) return;
  setPlayerStationUI(station);
  pushHistory(station);
  refreshCounts();
  registerClick(station.stationuuid);
  player.playStation(station);
  location.hash = `estacao=${encodeURIComponent(station.stationuuid)}`;
}

function currentListStations() {
  if (state.view === "favorites") return getFavorites();
  if (state.view === "history") return getHistory();
  return state.stations;
}

function playNextInList() {
  const list = currentListStations().filter((s) => !player.isBroken(s.stationuuid));
  if (!list.length) { showToast(t("nothingToPlay")); return; }
  const idx = currentStation ? list.findIndex((s) => s.stationuuid === currentStation.stationuuid) : -1;
  const next = list[(idx + 1) % list.length];
  playStation(next);
}

// ---------------- globo ----------------

function showGlobeTooltip(title, meta, clientX, clientY) {
  const rect = els.globeWrap.getBoundingClientRect();
  els.globeTooltipName.textContent = title;
  els.globeTooltipMeta.textContent = meta;
  els.globeTooltip.style.left = `${clientX - rect.left}px`;
  els.globeTooltip.style.top = `${clientY - rect.top}px`;
  els.globeTooltip.hidden = false;
}

/** Bolas das radios do pais selecionado (posicoes aproximadas dentro do pais). */
function refreshStationMarkers() {
  const stations = state.stations.filter((s) => !player.isBroken(s.stationuuid));
  if (state.view === "results" && state.selectedGlobeCountry && stations.length) {
    globe.showStationMarkers(state.selectedGlobeCountry, stations);
    els.stationLegend.hidden = false;
  } else {
    globe.clearStationMarkers();
    els.stationLegend.hidden = true;
  }
}

let countryMap = null;

/** Clique no globo ou zoom para um pais: seleciona, roda e mostra as radios dele. */
function selectCountryOnGlobe(country) {
  if (countryMap?.isOpen) closeMainMap(); // pais novo no globo: volta ao globo
  els.globeTooltip.hidden = true;
  state.selectedGlobeCountry = country;
  globe.selectCountry(country);
  globe.rotateToCountry(country);
  globe.clearStationMarkers();
  els.stationLegend.hidden = true;
  els.country.value = country.name;
  state.filters.country = country.name;
  state.view = "results";
  setActiveTab();
  els.countryLabel.hidden = false;
  els.countryName.textContent = countryName(country.iso, country.name);
  els.countryCount.textContent = t("countryRadios", { count: country.stationcount });
  runSearch({ reset: true });
  document.querySelector(".panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

const globe = new Globe(els.canvas, {
  onReady: () => { els.globeLoading.hidden = true; },
  onError: (msg) => { els.globeLoading.textContent = msg; },
  onCountryHover: (country, clientX, clientY) => {
    if (!country) { els.globeTooltip.hidden = true; return; }
    showGlobeTooltip(countryName(country.iso, country.name), t("countryTooltipMeta", { count: country.stationcount }), clientX, clientY);
  },
  onCountryClick: (country) => selectCountryOnGlobe(country),
  onZoomCountry: (country) => {
    if (state.selectedGlobeCountry?.name !== country.name) selectCountryOnGlobe(country);
  },
  onDeepZoom: () => { openMapForCurrentCountry(); },
  onStationHover: (station, clientX, clientY) => {
    if (!station) { els.globeTooltip.hidden = true; return; }
    showGlobeTooltip(station.name, t("stationTooltipMeta", { country: countryName(station.countrycode, station.country || "") }), clientX, clientY);
  },
  onStationClick: (station) => playStation(station),
});

// ---------------- lista ----------------
function setActiveTab() {
  const map = { results: els.tabResults, favorites: els.tabFavorites, history: els.tabHistory };
  for (const [view, btn] of Object.entries(map)) {
    btn.classList.toggle("active", state.view === view);
    btn.setAttribute("aria-selected", String(state.view === view));
  }
}

function refreshCounts() {
  els.favCount.textContent = String(getFavorites().length);
  els.histCount.textContent = String(getHistory().length);
}

function renderList(stations, { keepScroll = false } = {}) {
  const scrollEl = els.list;
  const prevScroll = scrollEl.scrollTop;
  scrollEl.innerHTML = "";

  const playingUuid = currentStation?.stationuuid;
  const all = Array.isArray(stations) ? stations : [];
  // em Resultados desenha so a janela atual (pode haver milhares carregadas)
  const list = state.view === "results" ? all.slice(0, state.renderLimit) : all;
  let visibleIndex = 0;
  for (const station of list) {
    if (player.isBroken(station.stationuuid)) continue; // bugadas fora das listas
    const card = createStationCard(station, {
      index: visibleIndex++,
      isFavorite: isFavorite(station.stationuuid),
      isPlaying: playingUuid === station.stationuuid && !els.audio.paused,
      onPlay: (s) => {
        if (currentStation?.stationuuid === s.stationuuid) {
          player.toggle();
        } else {
          playStation(s);
        }
      },
      onToggleFavorite: (s) => {
        const nowFav = toggleFavorite(s);
        refreshCounts();
        showToast(nowFav ? t("favAdded", { name: s.name }) : t("favRemoved", { name: s.name }));
        renderList(currentListStations(), { keepScroll: true });
        if (currentStation?.stationuuid === s.stationuuid) {
          els.playerFav.textContent = nowFav ? "♥" : "♡";
          els.playerFav.classList.toggle("fav-on", nowFav);
        }
      },
      onShare: (s) => shareStation(s),
    });
    scrollEl.appendChild(card);
  }

  if (keepScroll) scrollEl.scrollTop = prevScroll;
}

async function shareStation(station) {
  const url = `${location.origin}${location.pathname}#estacao=${encodeURIComponent(station.stationuuid)}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast(t("linkCopied"));
  } catch {
    prompt("Copie o link desta rádio:", url);
  }
}

function setMeta(text) { els.meta.textContent = text; }

function sourceSuffix() {
  return getDataSource() === "fallback" ? t("sourceFallback") : "";
}

async function runSearch({ reset = true } = {}) {
  const gen = ++state.searchGen;
  state.allLoadedFor = null;
  if (state.view !== "results") state.view = "results";
  setActiveTab();
  if (reset) { state.offset = 0; state.renderLimit = 120; }
  state.loading = true;
  hideListState(els.listState);
  els.list.innerHTML = "";
  setMeta(t("searching"));
  els.loadMore.hidden = true;

  try {
    const results = await searchStations({ ...state.filters, offset: state.offset });
    if (gen !== state.searchGen) return; // resposta de pesquisa antiga: ignorar
    const fresh = (results || []).filter((s) => !player.isBroken(s.stationuuid));
    if (state.offset === 0) state.stations = fresh;
    else state.stations = [...state.stations, ...fresh];
    if (state.view !== "results") return; // utilizador mudou de aba entretanto

    renderList(state.stations);
    refreshStationMarkers();
    if (state.filters.country) loadAllCountryStations(gen); // pais completo em fundo; sem pais volta ao normal (paginas)
    const countryLabel = state.filters.country
      ? countryName(state.selectedGlobeCountry?.iso, state.filters.country)
      : "";
    setMeta(
      state.stations.length
        ? (state.filters.country
            ? t("foundCountry", { count: state.stations.length, country: countryLabel, suffix: sourceSuffix() })
            : t("foundPlain", { count: state.stations.length, suffix: sourceSuffix() }))
        : (state.filters.country
            ? t("noneFoundCountry", { country: countryLabel, suffix: sourceSuffix() })
            : t("noneFoundPlain", { suffix: sourceSuffix() }))
    );
    if (!state.stations.length) {
      showListState(els.listState, {
        title: t("emptyTitle"),
        message: t("emptyMsg"),
        actionLabel: t("emptyAction"),
        onAction: clearFilters,
      });
    }
    els.loadMore.hidden = !(results && results.length === PAGE_SIZE);
  } catch {
    if (gen !== state.searchGen) return;
    setMeta("");
    globe.clearStationMarkers();
    els.stationLegend.hidden = true;
    showListState(els.listState, {
      title: t("errorTitle"),
      message: t("errorMsg"),
      actionLabel: t("retry"),
      onAction: () => runSearch({ reset: true }),
    });
  } finally {
    if (gen === state.searchGen) state.loading = false;
  }
}

els.loadMore.addEventListener("click", async () => {
  // ja carregado tudo (ex.: pais completo): so alarga a janela desenhada
  if (state.renderLimit < state.stations.length) {
    state.renderLimit += 120;
    renderList(state.stations);
    els.loadMore.hidden = state.renderLimit >= state.stations.length;
    return;
  }
  const gen = state.searchGen;
  state.offset += PAGE_SIZE;
  setMeta(t("loadingMore"));
  try {
    const results = await searchStations({ ...state.filters, offset: state.offset });
    if (gen !== state.searchGen) { state.offset -= PAGE_SIZE; return; }
    if (state.view !== "results") return;
    const fresh = (results || []).filter((s) => !player.isBroken(s.stationuuid));
    state.stations = [...state.stations, ...fresh];
    state.renderLimit = state.stations.length;
    renderList(state.stations);
    refreshStationMarkers();
    setMeta(t("foundPlain", { count: state.stations.length, suffix: sourceSuffix() }));
    els.loadMore.hidden = !(results && results.length === PAGE_SIZE);
  } catch {
    els.loadMore.hidden = false;
    showToast(t("loadMoreFail"));
  }
});

function showLocalView() {
  setActiveTab();
  refreshStationMarkers();
  els.loadMore.hidden = true;
  hideListState(els.listState);
  const stations = currentListStations();
  renderList(stations);
  if (state.view === "favorites") {
    setMeta(stations.length ? t("favoritesCount", { count: stations.length }) : "");
    if (!stations.length) {
      showListState(els.listState, {
        title: t("noFavTitle"),
        message: t("noFavMsg"),
        actionLabel: t("exploreAction"),
        onAction: () => { state.view = "results"; runSearch({ reset: true }); },
      });
    }
  } else if (state.view === "history") {
    setMeta(stations.length ? t("historyMeta") : "");
    if (!stations.length) {
      showListState(els.listState, {
        title: t("noHistTitle"),
        message: t("noHistMsg"),
        actionLabel: t("startAction"),
        onAction: () => { state.view = "results"; runSearch({ reset: true }); },
      });
    }
  }
}

els.tabResults.addEventListener("click", () => { state.view = "results"; runSearch({ reset: true }); });
els.tabFavorites.addEventListener("click", () => { state.view = "favorites"; showLocalView(); });
els.tabHistory.addEventListener("click", () => { state.view = "history"; showLocalView(); });

// ---------------- filtros ----------------
function readFiltersFromForm() {
  state.filters = {
    name: els.name.value.trim(),
    country: els.country.value,
    language: els.language.value,
    tag: els.tag.value,
    codec: els.codec.value,
    bitrateMin: Number(els.bitrate.value) || 0,
    order: els.order.value,
  };
}

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  readFiltersFromForm();
  if (state.filters.country) {
    const c = state.countries.find((x) => x.name === state.filters.country);
    if (c) {
      state.selectedGlobeCountry = { name: c.name, iso: (c.iso3166_1 || "").toUpperCase(), stationcount: c.stationcount };
      globe.selectCountry(state.selectedGlobeCountry);
      globe.rotateToCountry({ iso: (c.iso3166_1 || "").toUpperCase(), name: c.name });
      els.countryLabel.hidden = false;
      els.countryName.textContent = countryName(c.iso3166_1 || c.iso, c.name);
      els.countryCount.textContent = t("countryRadios", { count: c.stationcount });
    }
  } else {
    state.selectedGlobeCountry = null;
    globe.selectCountry(null);
    els.countryLabel.hidden = true;
  }
  runSearch({ reset: true });
});

function clearFilters() {
  els.name.value = "";
  els.country.value = "";
  els.language.value = "";
  els.tag.value = "";
  els.codec.value = "";
  els.bitrate.value = "0";
  els.order.value = "votes";
  state.filters = { name: "", country: "", language: "", tag: "", codec: "", bitrateMin: 0, order: "votes" };
  state.selectedGlobeCountry = null;
  globe.selectCountry(null);
  els.countryLabel.hidden = true;
  runSearch({ reset: true });
}
els.clear.addEventListener("click", clearFilters);

// ---------------- mapa 2D do pais (estilo Google Maps) ----------------
/**
 * TODAS as radios que casam com os filtros atuais (mundo sem filtro, um pais,
 * ou uma pesquisa), num so pedido grande (API ate 100000) ou do snapshot
 * completo (reserva). A primeira pagina ja foi desenhada pelo runSearch;
 * isto substitui a lista pelo conjunto completo e atualiza globo/mapa.
 * Se `gen` for passado, aborta se a pesquisa entretanto for outra.
 */
async function loadAllCountryStations(gen = state.searchGen) {
  const filtersKey = JSON.stringify(state.filters);
  const country = state.filters.country;
  if (state.view !== "results") return;
  if (state.allLoadedFor === filtersKey && state.stations.length) return; // ja completo
  let all;
  try {
    all = await searchStations({ ...state.filters, offset: 0 }, 100000);
  } catch {
    return;
  }
  if (gen !== state.searchGen || JSON.stringify(state.filters) !== filtersKey) return; // resposta antiga
  const fresh = (all || []).filter((s) => !player.isBroken(s.stationuuid));
  if (!fresh.length) return;
  state.allLoadedFor = filtersKey;
  state.stations = fresh;
  state.offset = fresh.length;
  if (state.view === "results") {
    renderList(state.stations);
    refreshStationMarkers();
    setMeta(country
      ? t("allLoadedCountry", { count: fresh.length, country: countryName(state.selectedGlobeCountry?.iso, country), suffix: sourceSuffix() })
      : t("allLoadedWorld", { count: fresh.length, suffix: sourceSuffix() }));
    els.loadMore.hidden = state.renderLimit >= fresh.length;
  }
  if (country && countryMap?.isOpen && state.selectedGlobeCountry?.name === country) {
    countryMap.updateStations(fresh);
  }
}

function ensureCountryMap() {
  if (!countryMap) {
    countryMap = new CountryMap(els.countryMapWrap, els.leafletMap, {
      onPlayStation: (station) => playStation(station),
      onError: (msg) => showToast(msg),
      onCountryClick: (feat) => handleMapCountryClick(feat),
      onModeChange: (mode) => {
        els.mapLegend.textContent = mode === "country" ? t("mapLegendCountry") : t("mapLegendWorld");
      },
    });
  }
  return countryMap;
}

function syncMapToggle() {
  const open = countryMap?.isOpen;
  els.mapToggle.textContent = open ? t("toggleGlobe") : t("toggleMap");
  els.mapToggle.title = open
    ? "Voltar ao globo 3D"
    : "Abrir o mapa principal (escuro, a girar como um globo)";
  syncRotateButton();
}

/** Mapa principal a girar (modo mundo, sem pais fechado). */
async function openMainMap() {
  await ensureCountryMap().openWorld(true);
  globe.setRenderingActive(false); // mapa aberto: globo 3D nao renderiza por tras
  syncMapToggle();
}

function closeMainMap() {
  countryMap?.close();
  globe.setRenderingActive(true);
  globe.zoomTo(2.2); // regressa ao globo numa vista intermedia
  syncMapToggle();
}

async function openMapForCurrentCountry() {
  if (!state.selectedGlobeCountry) {
    showToast(t("selectCountryFirst"));
    return;
  }
  // abre ja com a pagina atual; as restantes (ate 300) entram em fundo
  while (state.loading) await new Promise((r) => setTimeout(r, 120));
  const country = state.selectedGlobeCountry;
  const firstPage = state.stations.filter((s) => !player.isBroken(s.stationuuid));
  await ensureCountryMap().open(country, firstPage, (iso) => globe.loadLocalities(iso));
  globe.setRenderingActive(false);
  syncMapToggle();
  loadAllCountryStations(); // completa em fundo (o mapa atualiza sozinho)
}

function resolveMapCountry(feat) {
  const norm = (s) => String(s || "").toLowerCase().replace(/^the\s+/, "").replace(/\s+/g, " ").trim();
  const target = norm(feat.name);
  let entry = state.countries.find((c) => norm(c.name) === target)
    || state.countries.find((c) => {
      const n = norm(c.name);
      return n.includes(target) || target.includes(n);
    });
  if (!entry) {
    let bestDist = Infinity;
    for (const c of state.countries) {
      const cen = centroidFor({ iso: c.iso3166_1, name: c.name });
      if (!cen) continue;
      const dx = (cen.lon - feat.lng) * Math.cos((feat.lat * Math.PI) / 180);
      const dy = cen.lat - feat.lat;
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; entry = c; }
    }
  }
  return entry
    ? { name: entry.name, iso: (entry.iso3166_1 || "").toUpperCase(), stationcount: entry.stationcount }
    : null;
}

async function selectCountryFromMap(country) {
  state.selectedGlobeCountry = country;
  globe.selectCountry(country);
  els.country.value = country.name;
  state.filters.country = country.name;
  state.view = "results";
  setActiveTab();
  els.countryLabel.hidden = false;
  els.countryName.textContent = countryName(country.iso, country.name);
  els.countryCount.textContent = t("countryRadios", { count: country.stationcount });
  await runSearch({ reset: true });
  const firstPage = state.stations.filter((s) => !player.isBroken(s.stationuuid));
  await ensureCountryMap().open(country, firstPage, (iso) => globe.loadLocalities(iso));
  globe.setRenderingActive(false);
  syncMapToggle();
  // o runSearch acima ja disparou o carregamento completo do pais
}

async function handleMapCountryClick(feat) {
  const country = resolveMapCountry(feat);
  if (country) await selectCountryFromMap(country);
}

els.mapToggle.addEventListener("click", async () => {
  if (countryMap?.isOpen) { closeMainMap(); return; }
  if (state.selectedGlobeCountry) { await openMapForCurrentCountry(); syncMapToggle(); }
  else { await openMainMap(); }
});
els.mapClose.addEventListener("click", () => closeMainMap());
function syncRotateButton() {
  const on = countryMap?.isAutoRotate ?? !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  els.mapRotate.classList.toggle("active", on);
  els.mapRotate.setAttribute("aria-pressed", String(on));
  els.mapRotate.textContent = on ? t("rotating") : t("stopped");
}
els.mapRotate.addEventListener("click", () => {
  if (!countryMap) return;
  countryMap.setAutoRotate(!countryMap.isAutoRotate);
  syncRotateButton();
});

// ---------------- fronteiras/nomes no globo ----------------
els.bordersToggle.addEventListener("click", () => {
  const on = !els.bordersToggle.classList.contains("active");
  els.bordersToggle.classList.toggle("active", on);
  els.bordersToggle.setAttribute("aria-pressed", String(on));
  globe.setBordersVisible(on);
});

// ---------------- tema unico: dark ----------------
// Sem modo claro: apaga qualquer resto de sessao anterior; app, globo e mapa ficam dark.
document.body.classList.remove("light");
try {
  localStorage.removeItem("allRadiosInTheWorld.theme");
  localStorage.removeItem("globoSonoro.theme");
} catch { /* noop */ }

// ---------------- boot ----------------
/**
 * Contador real de visitas (servico gratis Abacus, sem conta):
 * uma contagem por sessao de browser; recarregar a mesma aba so le o total.
 * Se o servico estiver em baixo/bloqueado, o badge fica visivel com "—"
 * depois de varias tentativas (nunca um numero inventado, nunca escondido).
 */
async function initVisitCounter() {
  let counted = false;
  try { counted = sessionStorage.getItem("arw-counted") === "1"; } catch { /* sem sessao */ }
  const url = counted
    ? "https://abacus.jasoncameron.dev/get/allradiosintheworld/visits"
    : "https://abacus.jasoncameron.dev/hit/allradiosintheworld/visits";
  // O badge fica sempre visivel: se o servico falhar, tenta de novo ate 4x
  // e so entao mostra "—" (sem esconder o contador).
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const value = Number(data.value);
      if (!Number.isFinite(value)) throw new Error("valor invalido");
      els.visitCount.textContent = value.toLocaleString("pt-PT");
      if (!counted) {
        try { sessionStorage.setItem("arw-counted", "1"); } catch { /* noop */ }
      }
      return;
    } catch {
      if (attempt < 3) await new Promise((r) => setTimeout(r, 5000));
    }
  }
  els.visitCount.textContent = "—";
}

function fillCountrySelect() {
  fillSelect(
    els.country,
    state.countries.map((c) => ({
      value: c.name,
      label: `${countryName(c.iso3166_1 || c.iso, c.name)} (${c.stationcount})`,
    }))
  );
}

els.langSelect.addEventListener("change", async () => {
  setLanguage(els.langSelect.value);
  fillCountrySelect();
  if (state.selectedGlobeCountry) {
    els.countryName.textContent = countryName(state.selectedGlobeCountry.iso, state.selectedGlobeCountry.name);
  }
  syncMapToggle();
  if (countryMap?.isOpen) countryMap.onModeChange(countryMap.openCountry ? "country" : "world");
  runSearch({ reset: true });
});

async function boot() {
  refreshCounts();
  setLanguage(getLang());
  els.langSelect.value = getLang();
  initVisitCounter();
  openMainMap(); // mapa principal (2D escuro a girar) logo ao abrir
  setMeta(t("connecting"));

  // 1) paises -> marcadores do globo + select + total
  // idiomas/tags em segundo plano: a lista nao espera por eles
  getLanguages().then((langs) => {
    fillSelect(els.language, langs.map((l) => ({ value: l.name, label: `${title(l.name)} (${l.stationcount})` })));
  }).catch(() => {});
  getTags().then((tags) => {
    fillSelect(els.tag, tags.map((t) => ({ value: t.name, label: `${t.name} (${t.stationcount})` })));
  }).catch(() => {});
  try {
    const countries = await getCountries();
    state.countries = countries || [];
    globe.setCountries(state.countries);
    fillCountrySelect();
    const total = state.countries.reduce((sum, c) => sum + (Number(c.stationcount) || 0), 0);
    if (total > 0) {
      els.total.textContent = getDataSource() === "fallback"
        ? t("stationsReserva", { count: total })
        : t("stationsCount", { count: total.toLocaleString(getLang()) });
    }
    // modo mundo do mapa principal: so bolas dos paises (cidades ao clicar)
    countryMap?.showCountryDots(state.countries);
  } catch {
    els.globeLoading.textContent = "Sem conexão com o catálogo de rádios. Verifique a internet e recarregue.";
    els.total.textContent = "catálogo indisponível";
    showListState(els.listState, {
      title: t("catalogUnavailableTitle"),
      message: t("catalogUnavailableMsg"),
      actionLabel: t("retryReload"),
      onAction: () => location.reload(),
    });
    return;
  }

  // 2) link compartilhado #estacao=<uuid>
  const hashMatch = location.hash.match(/estacao=([^&]+)/);
  if (hashMatch) {
    const station = await getStationByUuid(decodeURIComponent(hashMatch[1]));
    if (station) {
      setPlayerStationUI(station);
      currentStation = station;
      els.playerPlay.disabled = false;
      els.playerNext.disabled = false;
      els.playerShare.disabled = false;
      els.playerFav.disabled = false;
      runSearch({ reset: true });
      return;
    }
    showToast("Essa rádio não foi encontrada (pode ter saído do catálogo).");
  }

  // 3) busca inicial: top votadas no mundo
  runSearch({ reset: true });
}

function title(s) {
  const t = String(s || "");
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

boot().catch((err) => {
  console.error("Erro fatal no boot:", err);
  els.globeLoading.textContent = "Algo deu errado ao carregar. Recarregue a página.";
});
