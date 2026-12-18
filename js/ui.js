// Interface: renderizacao da lista de estacoes, estados (carregando/vazio/erro)
// e utilidades de formatacao. A logica de busca fica no main.js.
import { t, countryName } from "./i18n.js";

export function formatCount(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(".", ",")} mi`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(".", ",")} mil`;
  return String(num);
}

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function stationMetaLine(s) {
  const parts = [];
  if (s.country) parts.push(countryName(s.countrycode, s.country) + (s.state ? ` · ${s.state}` : ""));
  if (s.language) parts.push(titleCaseList(s.language));
  if (s.codec) parts.push(s.codec.toUpperCase());
  if (s.bitrate) parts.push(`${s.bitrate} kbps`);
  return parts.join(" · ");
}

export function stationTagsLine(s) {
  if (!s.tags) return "";
  return s.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5).join(" · ");
}

function titleCaseList(csv) {
  return csv.split(",").map((p) => {
    const t = p.trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  }).join(", ");
}

/**
 * Cria um card de estacao.
 * @param {object} station
 * @param {{isFavorite:boolean, isPlaying:boolean, onPlay:(s:object)=>void,
 *          onToggleFavorite:(s:object)=>void, onShare:(s:object)=>void}} handlers
 */
export function createStationCard(station, { isFavorite, isPlaying, onPlay, onToggleFavorite, onShare, index = 0 }) {
  const card = document.createElement("article");
  card.className = "station-card" + (isPlaying ? " playing" : "");
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", t("playAria", { name: station.name }));

  const favicon = station.favicon || "";
  const favHtml = favicon
    ? `<img class="station-favicon" src="${escapeHtml(favicon)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<div class=&quot;station-favicon-fallback&quot;><img src=&quot;logo-pin.svg&quot; alt=&quot;&quot;></div>'" />`
    : `<div class="station-favicon-fallback"><img src="logo-pin.svg" alt=""></div>`;

  card.innerHTML = `
    <span class="station-index">${String(index + 1).padStart(2, "0")}</span>
    ${favHtml}
    <div class="station-main">
      <p class="station-name" title="${escapeHtml(station.name)}">${escapeHtml(station.name || t("unnamedRadio"))}</p>
      <p class="station-meta">${escapeHtml(stationMetaLine(station))}</p>
      ${stationTagsLine(station) ? `<p class="station-tags">${escapeHtml(stationTagsLine(station))}</p>` : ""}
    </div>
    <div class="station-side">
      <span class="station-stats" title="Votos / ouvintes recentes">▲ ${formatCount(station.votes)} · ▶ ${formatCount(station.clickcount)}</span>
      <div class="station-actions">
        <button class="icon-btn fav-btn${isFavorite ? " fav-on" : ""}" type="button" aria-label="${escapeHtml(isFavorite ? t("favRemove", { name: station.name }) : t("favAdd", { name: station.name }))}" title="${isFavorite ? t("favRemove", { name: station.name }) : t("favAdd", { name: station.name })}">${isFavorite ? "♥" : "♡"}</button>
        <button class="icon-btn share-btn" type="button" aria-label="${escapeHtml(t("copyLinkAria", { name: station.name }))}" title="${t("copyLinkTitle")}">↗</button>
        <button class="icon-btn play-btn-card" type="button" aria-label="${escapeHtml(isPlaying ? t("pauseAria", { name: station.name }) : t("playAria", { name: station.name }))}" title="${isPlaying ? t("pauseAria", { name: station.name }) : t("playAria", { name: station.name })}">${isPlaying ? "⏸" : "▶"}</button>
      </div>
    </div>
  `;

  const play = () => onPlay(station);
  card.addEventListener("click", (e) => {
    if (e.target.closest("button")) return;
    play();
  });
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target === card) { e.preventDefault(); play(); }
  });
  card.querySelector(".play-btn-card").addEventListener("click", play);
  card.querySelector(".fav-btn").addEventListener("click", () => onToggleFavorite(station));
  card.querySelector(".share-btn").addEventListener("click", () => onShare(station));
  return card;
}

export function showListState(container, { title, message, actionLabel, onAction }) {
  container.hidden = false;
  container.innerHTML = "";
  const p1 = document.createElement("p");
  p1.innerHTML = `<strong>${escapeHtml(title)}</strong>`;
  const p2 = document.createElement("p");
  p2.textContent = message;
  container.append(p1, p2);
  if (actionLabel && onAction) {
    const btn = document.createElement("button");
    btn.className = "btn";
    btn.type = "button";
    btn.textContent = actionLabel;
    btn.addEventListener("click", onAction);
    container.appendChild(btn);
  }
}

export function hideListState(container) {
  container.hidden = true;
  container.innerHTML = "";
}

export function fillSelect(selectEl, items, { value = "value", label = "label" } = {}) {
  const current = selectEl.value;
  const keepFirst = selectEl.querySelector("option[value='']");
  selectEl.innerHTML = "";
  if (keepFirst) selectEl.appendChild(keepFirst);
  else {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Todos";
    selectEl.appendChild(opt);
  }
  for (const item of items) {
    const opt = document.createElement("option");
    opt.value = String(item[value] ?? "");
    opt.textContent = String(item[label] ?? "");
    selectEl.appendChild(opt);
  }
  if (current) selectEl.value = current;
}

let toastTimer = null;
export function toast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}
