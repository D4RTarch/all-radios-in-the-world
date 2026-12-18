// Catalogo reserva: estacoes com streams HTTPS verificados manualmente
// (pedido de audio real, nao apenas status 200). Usado automaticamente
// quando a Radio Browser API esta fora do ar, para o globo e o player
// nunca ficarem mudos. Quando a API volta, ela assume normalmente.
//
// Formato igual ao da Radio Browser (stationuuid prefixado "reserva-"),
// para UI/player/favoritos funcionarem sem nenhum caminho especial.
// Depois das curadas entra o catalogo mundial (worldStations.js) deduplicado.
// O snapshot mundial (~9 MB) carrega LAZY, so quando a API falha de verdade:
// com a API no ar o arranque nao paga o parse dele.

function st(id, name, url, country, iso, language, tags, codec, bitrate, homepage, votes, clicks) {
  return {
    stationuuid: `reserva-${id}`,
    name,
    url,
    url_resolved: url,
    homepage: homepage || "",
    favicon: "",
    tags,
    country,
    countrycode: iso,
    state: "",
    language,
    languagecodes: language,
    votes,
    clickcount: clicks,
    clicktrend: 0,
    bitrate,
    codec,
    hls: 0,
    lastcheckok: 1,
  };
}

const STW = "https://playerservices.streamtheworld.com/api/livestream-redirect/";

const CURATED_STATIONS = [
  // ---- Brasil ----
  st("cbn-sp", "CBN São Paulo", `${STW}CBN_SPAAC.aac`, "Brazil", "BR", "portuguese", "news,talk,journalism", "AAC", 128, "https://cbn.globoradio.globo.com", 9200, 48000),
  st("antena1-br", "Antena 1 FM São Paulo", "https://www.antena1.com.br/stream/stream/1", "Brazil", "BR", "portuguese", "adult contemporary,pop", "AAC", 128, "https://www.antena1.com.br", 8100, 39000),
  st("89fm-br", "89 FM A Rádio Rock", `${STW}RADIO_89FM_ADP.aac`, "Brazil", "BR", "portuguese", "rock", "AAC", 128, "https://www.radiorock.com.br", 7600, 34000),
  st("alpha-br", "Alpha FM", `${STW}RADIO_ALPHAFM_ADP.aac`, "Brazil", "BR", "portuguese", "adult contemporary,mpb", "AAC", 128, "https://alphafm.com.br", 6900, 28000),
  st("bhfm-br", "BH FM Belo Horizonte", `${STW}BHFMAAC.aac`, "Brazil", "BR", "portuguese", "pop", "AAC", 128, "https://bhfm.com.br", 6100, 24000),
  st("disney-br", "Rádio Disney Brasil 91.3", `${STW}DISNEY_BRA_SP.mp3`, "Brazil", "BR", "portuguese", "pop", "MP3", 96, "https://disney.com.br", 5800, 22000),
  st("itapema-br", "Itapema FM Florianópolis", "https://24383.live.streamtheworld.com/ITA_FLO.mp3", "Brazil", "BR", "portuguese", "pop,adult contemporary", "MP3", 96, "https://itapemafm.com.br", 4300, 15000),
  st("kissfm-br", "Kiss FM São Paulo", `${STW}RADIO_KISSFMAAC.aac`, "Brazil", "BR", "portuguese", "rock", "AAC", 64, "https://kissfm.com.br", 5400, 19000),
  st("eldorado-br", "Rádio Eldorado FM", `${STW}RADIO_ELDORADOAAC.aac`, "Brazil", "BR", "portuguese", "news,music,journalism", "AAC", 64, "https://radioeldorado.com.br", 4700, 13000),
  st("mixfm-br", "Mix FM São Paulo", `${STW}MIXFM_SAOPAULOAAC.aac`, "Brazil", "BR", "portuguese", "pop,dance", "AAC", 64, "https://mixfm.com.br", 5100, 21000),
  st("alvorada-br", "Rádio Alvorada FM Brasília", `${STW}RADIO_ALVORADA.mp3`, "Brazil", "BR", "portuguese", "adult contemporary", "MP3", 64, "https://www.alvoradafm.com.br", 3900, 9800),
  st("jbfm-br", "JB FM Rio de Janeiro", `${STW}JBFMAAC1.aac`, "Brazil", "BR", "portuguese", "adult contemporary,romantic", "AAC", 48, "https://jb.fm", 3600, 8700),
  st("transamerica-br", "Transamérica FM São Paulo", `${STW}RT_SPAAC.aac`, "Brazil", "BR", "portuguese", "pop,rock", "AAC", 64, "https://transamericafm.com.br", 3300, 7600),

  // ---- Portugal ----
  st("antena1-pt", "Antena 1 (RTP)", "https://radiocast.rtp.pt/antena180a.mp3", "Portugal", "PT", "portuguese", "news,generalist,sports", "MP3", 0, "https://www.rtp.pt/play/direto/antena1", 8800, 41000),
  st("comercial-pt", "Rádio Comercial", "https://stream-icy.bauermedia.pt/comercial.mp3", "Portugal", "PT", "portuguese", "pop,hits,morning", "MP3", 128, "https://radiocomercial.sapo.pt", 9400, 52000),
  st("rfm-pt", "RFM", "https://23603.live.streamtheworld.com/RFMAAC.aac", "Portugal", "PT", "portuguese", "dance,pop,rock", "AAC", 64, "https://rfm.sapo.pt", 8700, 44000),
  st("m80-pt", "M80 Rádio", "https://stream-icy.bauermedia.pt/m80.aac", "Portugal", "PT", "portuguese", "80s,90s,retro,hits", "AAC", 128, "https://m80.sapo.pt", 7800, 35000),
  st("antena3-pt", "Antena 3 (RTP)", "https://radiocast.rtp.pt/antena380a.mp3", "Portugal", "PT", "portuguese", "alternative,youth,music", "MP3", 0, "https://antena3.rtp.pt", 7200, 31000),
  st("tsf-pt", "TSF Rádio Notícias", "https://directo.tsf.pt/tsfdirecto.mp3", "Portugal", "PT", "portuguese", "news,talk,sports", "MP3", 128, "https://www.tsf.pt", 6600, 27000),
  st("renascenca-pt", "Rádio Renascença", "https://27793.live.streamtheworld.com/RADIO_RENASCENCA_SC", "Portugal", "PT", "portuguese", "news,generalist", "MP3", 64, "https://rr.sapo.pt", 6400, 25000),
  st("antena2-pt", "Antena 2 (RTP)", "https://radiocast.rtp.pt/antena280a.mp3", "Portugal", "PT", "portuguese", "classical,jazz,culture", "MP3", 0, "https://www.rtp.pt/play/direto/antena2", 5900, 18000),
  st("cidade-pt", "Cidade FM", "https://stream-icy.bauermedia.pt/cidade.mp3", "Portugal", "PT", "portuguese", "pop,hits", "MP3", 128, "https://cidadefm.sapo.pt", 5200, 16000),
  st("observador-pt", "Rádio Observador", `${STW}OBSERVADORAAC.aac`, "Portugal", "PT", "portuguese", "news,talk,journalism", "AAC", 128, "https://observador.pt", 4800, 14000),
  st("megahits-pt", "Mega Hits", `${STW}MEGA_HITS_SC.mp3`, "Portugal", "PT", "portuguese", "pop,youth", "MP3", 0, "https://megahits.sapo.pt", 4500, 12500),

  // ---- Franca ----
  st("fip-fr", "FIP Paris", "https://icecast.radiofrance.fr/fip-midfi.mp3", "France", "FR", "french", "jazz,world,eclectic", "MP3", 128, "https://www.radiofrance.fr/fip", 8300, 36000),
  st("franceinter-fr", "France Inter", "https://icecast.radiofrance.fr/franceinter-midfi.mp3", "France", "FR", "french", "news,talk,culture", "MP3", 128, "https://www.radiofrance.fr/franceinter", 7900, 33000),
  st("francemusique-fr", "France Musique", "https://icecast.radiofrance.fr/francemusique-midfi.mp3", "France", "FR", "french", "classical,jazz", "MP3", 128, "https://www.radiofrance.fr/francemusique", 5600, 17000),
  st("franceculture-fr", "France Culture", "https://icecast.radiofrance.fr/franceculture-midfi.mp3", "France", "FR", "french", "culture,talk,ideas", "MP3", 128, "https://www.radiofrance.fr/franceculture", 5400, 15000),
  st("franceinfo-fr", "Franceinfo", "https://icecast.radiofrance.fr/franceinfo-midfi.mp3", "France", "FR", "french", "news,information", "MP3", 128, "https://www.radiofrance.fr/franceinfo", 6100, 21000),
  st("mouv-fr", "Mouv'", "https://icecast.radiofrance.fr/mouv-midfi.mp3", "France", "FR", "french", "urban,hip-hop,rnb", "MP3", 128, "https://www.radiofrance.fr/mouv", 4700, 12000),

  // ---- Reino Unido / Alemanha / Italia / Suica / Noruega ----
  st("bbcws-gb", "BBC World Service", "https://stream.live.vc.bbcmedia.co.uk/bbc_world_service", "United Kingdom", "GB", "english", "news,world service", "MP3", 128, "https://www.bbc.com/worldserviceradio", 8600, 38000),
  st("dlf-de", "Deutschlandfunk", "https://st01.sslstream.dlf.de/dlf/01/128/mp3/stream.mp3", "Germany", "DE", "german", "news,culture,information", "MP3", 128, "https://www.deutschlandfunk.de", 6700, 23000),
  st("rai1-it", "Rai Radio 1", "https://icestreaming.rai.it/1.mp3", "Italy", "IT", "italian", "news,generalist", "MP3", 128, "https://www.raiplayradio.it/radio1", 6000, 20000),
  st("rai2-it", "Rai Radio 2", "https://icestreaming.rai.it/2.mp3", "Italy", "IT", "italian", "pop,comedy,entertainment", "MP3", 128, "https://www.raiplayradio.it/radio2", 6300, 21500),
  st("rai3-it", "Rai Radio 3", "https://icestreaming.rai.it/3.mp3", "Italy", "IT", "italian", "classical,culture,talk", "MP3", 128, "https://www.raiplayradio.it/radio3", 4900, 13500),
  st("srf1-ch", "SRF 1", "https://stream.srg-ssr.ch/m/drs1/mp3_128", "Switzerland", "CH", "german", "generalist,news", "MP3", 128, "https://www.srf.ch/radio-srf-1", 4400, 11000),
  st("srf2-ch", "SRF 2 Kultur", "https://stream.srg-ssr.ch/m/drs2/mp3_128", "Switzerland", "CH", "german", "culture,classical,jazz", "MP3", 128, "https://www.srf.ch/radio-srf-2-kultur", 4100, 9400),
  st("nrkp3-no", "NRK P3", "https://lyd.nrk.no/nrk_radio_p3_mp3_h", "Norway", "NO", "norwegian", "pop,youth", "MP3", 128, "https://radio.nrk.no", 4600, 11800),
  st("nrkp2-no", "NRK P2", "https://lyd.nrk.no/nrk_radio_p2_mp3_h", "Norway", "NO", "norwegian", "culture,news,talk", "MP3", 128, "https://radio.nrk.no", 3800, 8600),

  // ---- Chile / Estados Unidos ----
  st("adn-cl", "ADN Radio Chile", `${STW}ADN.mp3`, "Chile", "CL", "spanish", "news,talk,sports", "MP3", 0, "https://www.adnradio.cl", 4200, 10200),
  st("kexp-us", "KEXP Seattle", "https://kexp.streamguys1.com/kexp160.aac", "United States", "US", "english", "music,indie,rock,eclectic", "AAC", 160, "https://kexp.org", 9000, 45000),

  // ---- SomaFM (internet, Sao Francisco) — streams diretos verificados ----
  st("somafm-groovesalad", "Groove Salad (SomaFM)", "https://ice1.somafm.com/groovesalad-128-mp3", "United States", "US", "english", "ambient,chillout,downtempo", "MP3", 128, "https://somafm.com/groovesalad", 7100, 44000),
  st("somafm-dronezone", "Drone Zone (SomaFM)", "https://ice1.somafm.com/dronezone-128-mp3", "United States", "US", "english", "ambient,space,drone", "MP3", 128, "https://somafm.com/dronezone", 6200, 30000),
  st("somafm-deepspaceone", "Deep Space One (SomaFM)", "https://ice1.somafm.com/deepspaceone-128-mp3", "United States", "US", "english", "ambient,space,electronic", "MP3", 128, "https://somafm.com/deepspaceone", 5400, 19000),
  st("somafm-gsclassic", "Groove Salad Classic (SomaFM)", "https://ice1.somafm.com/gsclassic-128-mp3", "United States", "US", "english", "ambient,chillout,downtempo", "MP3", 128, "https://somafm.com/gsclassic", 5300, 18000),
  st("somafm-u80s", "Underground 80s (SomaFM)", "https://ice1.somafm.com/u80s-128-mp3", "United States", "US", "english", "80s,synthpop,new wave", "MP3", 128, "https://somafm.com/u80s", 5100, 17000),
  st("somafm-secretagent", "Secret Agent (SomaFM)", "https://ice1.somafm.com/secretagent-128-mp3", "United States", "US", "english", "lounge,spy,exotica", "MP3", 128, "https://somafm.com/secretagent", 5000, 16500),
  st("somafm-indiepop", "Indie Pop Rocks! (SomaFM)", "https://ice1.somafm.com/indiepop-128-mp3", "United States", "US", "english", "indie pop,rock", "MP3", 128, "https://somafm.com/indiepop", 4700, 15000),
  st("somafm-lush", "Lush (SomaFM)", "https://ice1.somafm.com/lush-128-mp3", "United States", "US", "english", "female vocals,electronic,chillout", "MP3", 128, "https://somafm.com/lush", 4400, 13000),
  st("somafm-seventies", "Left Coast 70s (SomaFM)", "https://ice1.somafm.com/seventies-128-mp3", "United States", "US", "english", "70s,rock,yacht rock", "MP3", 128, "https://somafm.com/seventies", 4200, 12000),
  st("somafm-beatblender", "Beat Blender (SomaFM)", "https://ice1.somafm.com/beatblender-128-mp3", "United States", "US", "english", "deep house,downtempo,dance", "MP3", 128, "https://somafm.com/beatblender", 3600, 8200),
  st("somafm-thetrip", "The Trip (SomaFM)", "https://ice1.somafm.com/thetrip-128-mp3", "United States", "US", "english", "progressive house,trance,dance", "MP3", 128, "https://somafm.com/thetrip", 3600, 8100),
  st("somafm-bootliquor", "Boot Liquor (SomaFM)", "https://ice1.somafm.com/bootliquor-128-mp3", "United States", "US", "english", "americana,folk,roots", "MP3", 128, "https://somafm.com/bootliquor", 3500, 7800),
  st("somafm-folkfwd", "Folk Forward (SomaFM)", "https://ice1.somafm.com/folkfwd-128-mp3", "United States", "US", "english", "folk,indie folk", "MP3", 128, "https://somafm.com/folkfwd", 3450, 7500),
  st("somafm-darkzone", "The Dark Zone (SomaFM)", "https://ice1.somafm.com/darkzone-128-mp3", "United States", "US", "english", "dark ambient,drone", "MP3", 128, "https://somafm.com/darkzone", 3400, 7200),
  st("somafm-bossa", "Bossa Beyond (SomaFM)", "https://ice1.somafm.com/bossa-128-mp3", "United States", "US", "english", "bossa nova,samba,brazilian", "MP3", 128, "https://somafm.com/bossa", 3300, 6900),
  st("somafm-sonicuniverse", "Sonic Universe (SomaFM)", "https://ice1.somafm.com/sonicuniverse-128-mp3", "United States", "US", "english", "jazz,avant-garde,nu-jazz", "MP3", 128, "https://somafm.com/sonicuniverse", 3300, 6800),
  st("somafm-poptron", "PopTron (SomaFM)", "https://ice1.somafm.com/poptron-128-mp3", "United States", "US", "english", "electropop,indie dance,pop", "MP3", 128, "https://somafm.com/poptron", 3250, 6600),
  st("somafm-fluid", "Fluid (SomaFM)", "https://ice1.somafm.com/fluid-128-mp3", "United States", "US", "english", "instrumental hip-hop,soul,electronic", "MP3", 128, "https://somafm.com/fluid", 3200, 6400),
  st("somafm-reggae", "Heavyweight Reggae (SomaFM)", "https://ice1.somafm.com/reggae-128-mp3", "United States", "US", "english", "reggae,dub,ska", "MP3", 128, "https://somafm.com/reggae", 3150, 6200),
  st("somafm-cliqhop", "cliqhop idm (SomaFM)", "https://ice1.somafm.com/cliqhop-128-mp3", "United States", "US", "english", "idm,electronic,beats", "MP3", 128, "https://somafm.com/cliqhop", 3000, 5600),
  st("somafm-suburbsofgoa", "Suburbs of Goa (SomaFM)", "https://ice1.somafm.com/suburbsofgoa-128-mp3", "United States", "US", "english", "world,electronic,asian beats", "MP3", 128, "https://somafm.com/suburbsofgoa", 2950, 5400),
  st("somafm-7soul", "Seven Inch Soul (SomaFM)", "https://ice1.somafm.com/7soul-128-mp3", "United States", "US", "english", "soul,vintage,45 rpm", "MP3", 128, "https://somafm.com/seveninch", 2900, 5200),
  st("somafm-illstreet", "Illinois Street Lounge (SomaFM)", "https://ice1.somafm.com/illstreet-128-mp3", "United States", "US", "english", "lounge,exotica,vintage", "MP3", 128, "https://somafm.com/illstreet", 2750, 4800),
  st("somafm-missioncontrol", "Mission Control (SomaFM)", "https://ice1.somafm.com/missioncontrol-128-mp3", "United States", "US", "english", "space,ambient,electronic", "MP3", 128, "https://somafm.com/missioncontrol", 2700, 4600),
  st("somafm-metal", "Metal Detector (SomaFM)", "https://ice1.somafm.com/metal-128-mp3", "United States", "US", "english", "metal,rock", "MP3", 128, "https://somafm.com/metal", 2600, 4400),
  st("somafm-digitalis", "Digitalis (SomaFM)", "https://ice1.somafm.com/digitalis-128-mp3", "United States", "US", "english", "electronic,ambient,rock", "MP3", 128, "https://somafm.com/digitalis", 2500, 4100),
  st("somafm-covers", "Covers (SomaFM)", "https://ice1.somafm.com/covers-128-mp3", "United States", "US", "english", "covers,pop,rock", "MP3", 128, "https://somafm.com/covers", 2400, 3900),
];

// Curadas primeiro (verificadas uma a uma); o catalogo mundial entra depois,
// sem repetir URL. Carregamento unico sob demanda (dynamic import).
let cached = null;
let loading = null;

export async function getFallbackStations() {
  if (cached) return cached;
  if (!loading) {
    loading = (async () => {
      let world = [];
      try {
        const mod = await import("./worldStations.js");
        world = mod.WORLD_STATIONS || [];
      } catch { world = []; }
      const seen = new Set();
      const merged = [];
      for (const s of [...CURATED_STATIONS, ...world]) {
        const url = s.url_resolved || s.url || "";
        if (!url || seen.has(url)) continue;
        seen.add(url);
        merged.push(s);
      }
      cached = merged;
      return merged;
    })();
  }
  return loading;
}
