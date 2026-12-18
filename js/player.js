// Player de audio: toca o stream direto da estacao.
// Regras tratadas aqui:
//  - autoplay so apos clique (padrao de todos os navegadores)
//  - stream morta/geobloqueada/HTTP em pagina HTTPS -> erro tratado, com
//    uma nova tentativa e mensagem clara (nunca trava a interface)
//  - watchdog: stream que nao arranca em 10s (ou que trava a meio) e
//    dada como bugada e a lista salta para a proxima — nada fica a
//    "carregar" para sempre em silencio
//  - volume persistido entre sessoes
import { t } from "./i18n.js";

const WATCHDOG_MS = 10000;

const VOLUME_KEY = "allRadiosInTheWorld.volume";
const LEGACY_VOLUME_KEY = "globoSonoro.volume"; // nome antigo do projeto

export class Player {
  constructor(audioEl, callbacks = {}) {
    this.audio = audioEl;
    this.onStateChange = callbacks.onStateChange || (() => {});
    this.onError = callbacks.onError || (() => {});
    this.current = null;      // estacao atual
    this.attempts = 0;        // tentativas na estacao atual
    this.broken = new Set(callbacks.initialBroken || []); // uuids bugadas (persistidas + desta sessao)
    this.loadId = 0;          // guarda: erro de carga antiga nao derruba a nova
    this.expectedSrc = "";    // URL absoluta esperada da carga atual
    this.hls = null;          // instancia hls.js ativa (streams .m3u8 fora do Safari)
    this.hlsLib = null;       // biblioteca hls.js carregada sob demanda
    this.watchdogMs = callbacks.watchdogMs || WATCHDOG_MS; // testes podem encurtar

    const savedVolume = Number(localStorage.getItem(VOLUME_KEY) ?? localStorage.getItem(LEGACY_VOLUME_KEY));
    this.audio.volume = Number.isFinite(savedVolume) && savedVolume > 0 ? savedVolume : 0.8;

    this.watchdog = null;

    this.audio.addEventListener("play", () => this.emit());
    this.audio.addEventListener("pause", () => { this.clearWatchdog(); this.emit(); });
    this.audio.addEventListener("waiting", () => {
      if (!this.watchdog) this.armWatchdog(this.loadId);
      this.emit();
    });
    this.audio.addEventListener("playing", () => {
      this.clearWatchdog();
      this.attempts = 0; // arrancou: zera contagem para a proxima falha
      this.emit();
    });
    this.audio.addEventListener("stalled", () => {
      this.armWatchdog(this.loadId);
      this.emit();
    });
    this.audio.addEventListener("ended", () => { this.clearWatchdog(); this.emit(); });
    this.audio.addEventListener("error", () => this.handleError());
  }

  armWatchdog(myLoad) {
    this.clearWatchdog();
    this.watchdog = setTimeout(() => {
      this.watchdog = null;
      if (myLoad !== this.loadId || !this.current) return;
      // Se ja esta a tocar de verdade, nao e bug: e so um stall resolvido.
      if (this.audio.readyState >= 3 && !this.audio.paused) return;
      this.handleError();
    }, this.watchdogMs);
  }

  clearWatchdog() {
    if (this.watchdog) { clearTimeout(this.watchdog); this.watchdog = null; }
  }

  destroyHls() {
    try { this.hls?.destroy(); } catch { /* noop */ }
    this.hls = null;
  }

  async loadHlsLib() {
    if (this.hlsLib) return this.hlsLib;
    const mod = await import("https://cdn.jsdelivr.net/npm/hls.js@1/+esm");
    this.hlsLib = mod.default || mod.Hls || null;
    return this.hlsLib;
  }

  isHlsStation(station, url) {
    return station?.hls === 1 || /\.m3u8($|\?)/i.test(url || "");
  }

  emit(extra = {}) {
    this.onStateChange({
      station: this.current,
      playing: !this.audio.paused && !this.audio.ended,
      loading: this.audio.readyState < 3 && !this.audio.paused,
      ...extra,
    });
  }

  setVolume(v) {
    this.audio.volume = v;
    try { localStorage.setItem(VOLUME_KEY, String(v)); } catch { /* armazenamento indisponivel */ }
  }

  get volume() { return this.audio.volume; }

  /** Toca uma estacao (objeto da Radio Browser). */
  async playStation(station) {
    if (!station) return;
    const url = station.url_resolved || station.url;
    if (!url) {
      this.onError(t("noStreamUrl"));
      return;
    }
    if (this.current && this.current.stationuuid === station.stationuuid && (this.audio.src === url || this.hls)) {
      if (this.audio.paused) {
        const myLoad = this.loadId;
        this.armWatchdog(myLoad);
        this.audio.play().catch((err) => {
          if (myLoad === this.loadId && err?.name !== "AbortError") this.handleError();
        });
      } else {
        this.audio.pause();
      }
      this.emit();
      return;
    }
    this.current = station;
    this.attempts = 0;
    const myLoad = ++this.loadId;
    this.expectedSrc = absoluteUrl(url);
    this.destroyHls();
    // HLS fora do Safari: toca via hls.js (MSE); Safari tem HLS nativo
    if (this.isHlsStation(station, url) && !this.audio.canPlayType("application/vnd.apple.mpegurl")) {
      this.expectedSrc = "";
      this.armWatchdog(myLoad);
      try {
        const Hls = await this.loadHlsLib();
        if (myLoad !== this.loadId) return;
        if (!Hls?.isSupported()) throw new Error("hls nao suportado");
        const hls = new Hls({ enableWorker: true });
        this.hls = hls;
        hls.loadSource(url);
        hls.attachMedia(this.audio);
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data?.fatal && myLoad === this.loadId) this.handleError();
        });
        await this.audio.play().catch(() => {});
      } catch {
        if (myLoad === this.loadId) this.handleError();
        return;
      }
      if (myLoad === this.loadId) this.emit();
      return;
    }
    this.audio.src = url;
    this.audio.load();
    this.armWatchdog(myLoad);
    try {
      await this.audio.play();
    } catch {
      // play() rejeita quando interrompido por uma troca de estacao
      // (AbortError) ou sem gesto; so o tratamos se ainda for esta carga.
      if (myLoad === this.loadId) this.emit();
      return;
    }
    if (myLoad === this.loadId) this.emit();
  }

  toggle() {
    if (!this.current) return;
    if (this.audio.paused) {
      const myLoad = this.loadId;
      this.armWatchdog(myLoad);
      this.audio.play().catch((err) => {
        if (myLoad === this.loadId && err?.name !== "AbortError") this.handleError();
      });
    } else {
      this.audio.pause();
    }
    this.emit();
  }

  stop() {
    this.loadId += 1;
    this.destroyHls();
    this.clearWatchdog();
    this.expectedSrc = "";
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    this.current = null;
    this.emit();
  }

  handleError() {
    if (!this.current) return;
    // Ignora erros de cargas antigas (src trocado) e de elemento sem src.
    // Com hls.js o src e um blob: MSE temporario, a igualdade nao se aplica.
    const src = this.audio.src || "";
    if (!this.hls) {
      if (this.expectedSrc && src && src !== this.expectedSrc) return;
      if (!src) return;
    }
    this.attempts += 1;
    if (this.attempts < 2) {
      if (this.hls) {
        // retry HLS: destroi e volta a ligar preservando a contagem de tentativas
        const st = this.current;
        const att = this.attempts;
        this.destroyHls();
        this.playStation(st)
          .then(() => { this.attempts = att; })
          .catch(() => {});
        this.emit();
        return;
      }
      // uma segunda chance: recarrega o stream uma vez
      const myLoad = this.loadId;
      this.audio.load();
      this.armWatchdog(myLoad);
      this.audio.play().catch((err) => {
        if (myLoad === this.loadId && err?.name !== "AbortError") this.markBroken();
      });
      this.emit();
      return;
    }
    this.markBroken();
  }

  markBroken() {
    this.destroyHls();
    this.clearWatchdog();
    if (this.current) this.broken.add(this.current.stationuuid);
    this.onError(
      t("playerErrorMsg")
    );
    this.emit();
  }

  isBroken(uuid) { return this.broken.has(uuid); }
}

function absoluteUrl(url) {
  try { return new URL(url, location.href).href; } catch { return url; }
}

export function streamUrl(station) {
  return station ? station.url_resolved || station.url || "" : "";
}
