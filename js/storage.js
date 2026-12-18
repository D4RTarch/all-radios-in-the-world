// Persistencia local: favoritas e historico de reproducao.
import { t } from "./i18n.js";
// Guarda so os campos necessarios (snapshot leve da estacao).

const FAV_KEY = "allRadiosInTheWorld.favorites.v1";
const HIST_KEY = "allRadiosInTheWorld.history.v1";
const LEGACY_FAV_KEY = "globoSonoro.favorites.v1"; // nome antigo do projeto
const LEGACY_HIST_KEY = "globoSonoro.history.v1";
const HISTORY_LIMIT = 30;

function read(key, fallback, legacyKey) {
  try {
    const raw = localStorage.getItem(key) || (legacyKey ? localStorage.getItem(legacyKey) : null);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* cheio/indisponivel */ }
}

export function snapshotStation(s) {
  if (!s) return null;
  return {
    stationuuid: s.stationuuid,
    name: s.name || t("unnamedRadio"),
    url: s.url || "",
    url_resolved: s.url_resolved || "",
    homepage: s.homepage || "",
    favicon: s.favicon || "",
    tags: s.tags || "",
    country: s.country || "",
    countrycode: s.countrycode || "",
    state: s.state || "",
    language: s.language || "",
    languagecodes: s.languagecodes || "",
    votes: s.votes || 0,
    clickcount: s.clickcount || 0,
    clicktrend: s.clicktrend || 0,
    bitrate: s.bitrate || 0,
    codec: s.codec || "",
    hls: s.hls || 0,
    lastcheckok: s.lastcheckok,
  };
}

/** Favoritas: array de snapshots, mais recentes primeiro. */
export function getFavorites() { return read(FAV_KEY, [], LEGACY_FAV_KEY); }

export function isFavorite(uuid) {
  return getFavorites().some((s) => s.stationuuid === uuid);
}

/** Alterna favorita. Retorna true se agora e favorita. */
export function toggleFavorite(station) {
  const snap = snapshotStation(station);
  if (!snap) return false;
  let favs = getFavorites().filter((s) => s.stationuuid !== snap.stationuuid);
  if (!isFavorite(snap.stationuuid)) {
    favs.unshift(snap);
    write(FAV_KEY, favs);
    return true;
  }
  write(FAV_KEY, favs);
  return false;
}

/** Radios dadas como bugadas (stream morto/pendurado apos nova tentativa):
 *  ficam fora das listas nas proximas visitas ate ao teto de 1000. */
const BROKEN_KEY = "allRadiosInTheWorld.broken.v1";
const BROKEN_LIMIT = 1000;

export function getBrokenUuids() {
  return read(BROKEN_KEY, []).filter((u) => typeof u === "string");
}

export function addBrokenUuid(uuid) {
  if (!uuid) return;
  const list = getBrokenUuids().filter((u) => u !== uuid);
  list.push(uuid);
  write(BROKEN_KEY, list.slice(-BROKEN_LIMIT));
}

/** Historico de tocadas: mais recentes primeiro, sem duplicatas, teto de 30. */
export function getHistory() { return read(HIST_KEY, [], LEGACY_HIST_KEY); }

export function pushHistory(station) {
  const snap = snapshotStation(station);
  if (!snap) return;
  const hist = getHistory().filter((s) => s.stationuuid !== snap.stationuuid);
  hist.unshift(snap);
  write(HIST_KEY, hist.slice(0, HISTORY_LIMIT));
}
