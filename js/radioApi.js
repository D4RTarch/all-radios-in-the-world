// Cliente da Radio Browser API — gratuita, sem chave.
// https://www.radio-browser.info/  (banco comunitario de estacoes do mundo todo)
// Estrategia: varios servidores espelho; timeout curto por tentativa; se um
// falhar, o proximo e tentado automaticamente. Cache em memoria por 5 minutos.
// Se a API inteira estiver fora do ar, usa o catalogo reserva embutido
// (fallbackStations.js) com streams HTTPS verificados, em vez de ficar mudo.

import { getFallbackStations } from "./fallbackStations.js";

let dataSource = "api";
/** "api" quando a Radio Browser respondeu; "fallback" no catalogo reserva. */
export function getDataSource() { return dataSource; }

// Espelhos atuais: `all` e um round-robin DNS que aponta para o servidor vivo;
// `de1` e o primario nomeado. A lista e complementada em runtime pela
// descoberta oficial (/json/servers), porque os nomes podem mudar.
const STATIC_SERVERS = [
  "https://all.api.radio-browser.info",
  "https://de1.api.radio-browser.info",
];
let discoveredServers = null;

async function getServers() {
  if (discoveredServers) return discoveredServers;
  const found = new Set(STATIC_SERVERS);
  try {
    // descoberta em paralelo com timeout curto: nunca bloqueia a primeira busca
    const results = await Promise.allSettled(STATIC_SERVERS.map(async (server) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      try {
        const res = await fetch(`${server}/json/servers`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        clearTimeout(timer);
        if (!res.ok) return null;
        return await res.json();
      } catch {
        clearTimeout(timer);
        return null;
      }
    }));
    for (const r of results) {
      if (r.status === "fulfilled" && Array.isArray(r.value)) {
        for (const item of r.value) {
          const name = item && item.name ? String(item.name).trim() : "";
          if (name) found.add(`https://${name}`);
        }
      }
    }
  } catch { /* descoberta e opcional; os estaticos bastam */ }
  discoveredServers = [...found];
  return discoveredServers;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 4500;
const cache = new Map();
let serverOffset = 0;

async function fetchJson(path, params = {}, timeoutMs = TIMEOUT_MS) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== "" && v !== undefined && v !== null)
  );
  const suffix = `${path}?${query.toString()}`;

  const cached = cache.get(suffix);
  if (cached && Date.now() - cached.time < CACHE_TTL_MS) return cached.data;

  const servers = await getServers();
  let lastError = null;
  for (let i = 0; i < servers.length; i++) {
    const server = servers[(serverOffset + i) % servers.length];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${server}/json/${suffix}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      serverOffset = (serverOffset + i) % servers.length; // lembra o que respondeu
      cache.set(suffix, { time: Date.now(), data });
      return data;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }
  }
  throw lastError || new Error("Radio Browser API indisponível no momento.");
}

export const PAGE_SIZE = 60;

/**
 * Estacoes tocaveis: diretas (http/https fora playlists/FLV/segmentos .ts e
 * paginas como YouTube) E tambem HLS (o player toca via hls.js ou nativo Safari).
 * Em pagina HTTPS, streams HTTP ficam fora (mixed content = bugadas).
 */
export function isPlayableStation(s) {
  const url = s.url_resolved || s.url || "";
  if (!url) return false;
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (typeof location !== "undefined" && location.protocol === "https:" && parsed.protocol === "http:") return false;
  const host = parsed.hostname.toLowerCase();
  if (host.includes("youtube.") || host === "youtu.be" || host.includes("twitch.tv")) return false;
  const path = parsed.pathname.toLowerCase();
  if (s.hls === 1 || path.endsWith(".m3u8")) return true; // HLS: player trata (hls.js)
  if (path.includes(".pls") || path.endsWith(".m3u") || path.includes(".flv")) return false;
  if (path.endsWith(".ts") || path.includes("playlist")) return false;
  return true;
}

function playable(stations) {
  return (stations || []).filter(isPlayableStation);
}

function includesCi(haystack, needle) {
  return String(haystack || "").toLowerCase().includes(String(needle || "").toLowerCase());
}

/** Mesma semantica da busca da API, aplicada ao catalogo reserva (carregado lazy). */
async function fallbackSearch({ name = "", country = "", language = "", tag = "", codec = "", bitrateMin = 0, order = "votes", offset = 0 }, limit = PAGE_SIZE) {
  const all = await getFallbackStations();
  let list = all.filter((s) => {
    if (!isPlayableStation(s)) return false;
    if (name && !includesCi(s.name, name)) return false;
    if (country && s.country.toLowerCase() !== country.toLowerCase()) return false;
    if (language && !s.language.split(",").map((x) => x.trim().toLowerCase()).includes(language.toLowerCase())) return false;
    if (tag && !includesCi(s.tags, tag)) return false;
    if (codec && s.codec.toUpperCase() !== codec.toUpperCase()) return false;
    if (bitrateMin && (Number(s.bitrate) || 0) < Number(bitrateMin)) return false;
    return true;
  });
  const by = {
    votes: (a, b) => (b.votes || 0) - (a.votes || 0),
    clickcount: (a, b) => (b.clickcount || 0) - (a.clickcount || 0),
    bitrate: (a, b) => (b.bitrate || 0) - (a.bitrate || 0),
    name: (a, b) => a.name.localeCompare(b.name),
  };
  list = [...list].sort(by[order] || by.votes);
  return list.slice(offset, offset + limit);
}

function fallbackCounts(field, list) {
  const map = new Map();
  for (const s of list) {
    for (const part of String(s[field] || "").split(",")) {
      const key = part.trim();
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
  }
  return [...map.entries()]
    .map(([name, stationcount]) => ({ name, stationcount }))
    .sort((a, b) => b.stationcount - a.stationcount);
}

/** Busca estacoes com filtros. API primeiro; catalogo reserva se ela cair.
 *  `limit` grande (ex.: 100000) traz TODAS as estacoes que casam num so pedido. */
export async function searchStations(filters = {}, limit = PAGE_SIZE) {
  const { name = "", country = "", language = "", tag = "", codec = "", bitrateMin = 0, order = "votes", offset = 0 } = filters;
  try {
    dataSource = "api";
    const reverse = order === "name" ? "false" : "true";
    const data = await fetchJson("stations/search", {
      name,
      country,
      language,
      tag,
      codec,
      bitrateMin: bitrateMin > 0 ? String(bitrateMin) : "",
      order,
      reverse,
      hidebroken: "true",
      limit: String(limit),
      offset: String(offset),
    }, limit > 1000 ? 30000 : TIMEOUT_MS); // respostas gigantes (todas) demoram mais
    // HLS/playlist nao toca em <audio> (exceto Safari): filtrar na saida.
    return playable(Array.isArray(data) ? data : []);
  } catch {
    dataSource = "fallback";
    return fallbackSearch(filters, limit);
  }
}

/** Todas as estacoes tocaveis de um pais, num so pedido (API ou snapshot). */
export function fetchCountryStations(country) {
  return searchStations({ country, order: "votes", offset: 0 }, 100000);
}

/** Lista de paises com contagem de estacoes (para o select e os marcadores). */
export async function getCountries() {
  try {
    // API atual: /json/countries com campo iso_3166_1 (versoes antigas: stations/countries + iso3166_1)
    const data = await fetchJson("countries", {
      order: "stationcount",
      reverse: "true",
      hidebroken: "true",
    });
    if (Array.isArray(data) && data.length) {
      dataSource = "api";
      return data
        .map((c) => ({
          name: c.name,
          iso3166_1: c.iso3166_1 || c.iso_3166_1 || "",
          stationcount: Number(c.stationcount) || 0,
        }))
        .filter((c) => c.name && String(c.name).trim()); // sem paises vazios "(3)"
    }
    throw new Error("lista vazia");
  } catch {
    dataSource = "fallback";
    const map = new Map();
    for (const s of await getFallbackStations()) {
      if (!isPlayableStation(s) || !s.country) continue;
      const cur = map.get(s.country) || { name: s.country, iso3166_1: s.countrycode, stationcount: 0 };
      cur.stationcount += 1;
      map.set(s.country, cur);
    }
    return [...map.values()].sort((a, b) => b.stationcount - a.stationcount);
  }
}

/** Idiomas disponiveis (top ~120 por contagem). */
export async function getLanguages() {
  try {
    const all = await fetchJson("languages", {
      order: "stationcount",
      reverse: "true",
      hidebroken: "true",
    });
    if (Array.isArray(all) && all.length) { dataSource = "api"; return all.slice(0, 120); }
    throw new Error("lista vazia");
  } catch {
    dataSource = "fallback";
    return fallbackCounts("language", await getFallbackStations()).slice(0, 120);
  }
}

/** Tags populares (para o filtro de estilo). */
export async function getTags() {
  try {
    const all = await fetchJson("tags", {
      order: "stationcount",
      reverse: "true",
      hidebroken: "true",
      limit: "120",
    });
    if (Array.isArray(all) && all.length) { dataSource = "api"; return all; }
    throw new Error("lista vazia");
  } catch {
    dataSource = "fallback";
    return fallbackCounts("tags", await getFallbackStations()).slice(0, 120);
  }
}

/** Uma estacao pelo UUID (usado no link compartilhavel). Retorna a estacao ou null. */
export async function getStationByUuid(uuid) {
  // UUIDs locais (reserva-/mundo-) vivem no snapshot: carrega-o so nesses casos
  if (String(uuid).startsWith("reserva-") || String(uuid).startsWith("mundo-")) {
    try {
      const all = await getFallbackStations();
      return all.find((s) => s.stationuuid === uuid) || null;
    } catch {
      return null;
    }
  }
  try {
    const data = await fetchJson(`stations/byuuid/${encodeURIComponent(uuid)}`);
    return Array.isArray(data) && data.length ? data[0] : null;
  } catch {
    return null;
  }
}

/** Registra o clique (reproducao) no servidor que respondeu por ultimo.
 *  A documentacao pede /json/url/<uuid> a cada clique para contar popularidade. */
export async function registerClick(uuid) {
  if (!uuid || String(uuid).startsWith("reserva-") || String(uuid).startsWith("mundo-")) return;
  const servers = await getServers();
  const server = servers[serverOffset % servers.length];
  try {
    await fetch(`${server}/json/url/${encodeURIComponent(uuid)}`, {
      headers: { Accept: "application/json" },
    });
  } catch { /* telemetria e best-effort; nunca bloquear o play */ }
}

/** Total de estacoes no catalogo (endpoint stats/countries nao; usamos topvote 1) */
export async function getTotalStations() {
  // Nao existe um "total" direto estavel; contamos via countries somando stationcount.
  const countries = await getCountries();
  return countries.reduce((sum, c) => sum + (Number(c.stationcount) || 0), 0);
}
