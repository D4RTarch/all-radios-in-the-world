// Centroides aproximados por pais (ISO 3166-1 alpha-2): "CODIGO:lat,lon;..."
// Fonte: coordenadas publicas de centros geograficos de paises (Natural Earth / CIA).
// A Radio Browser API nao fornece lat/lon por estacao, por isso os marcadores
// ficam no centroide do pais — precisao visual honesta, sem dado inventado.
const RAW = [
  "AD:42.5,1.5;AE:24.2,54.3;AF:33.9,67.7;AG:17.1,-61.8;AL:41.2,20.1;AM:40.3,44.9;AO:-12.5,17.9;AR:-38.4,-63.6;AS:-14.3,-170.7;AT:47.6,14.1;AU:-25.3,133.8;AX:60.2,19.9;AZ:40.1,47.6",
  "BA:43.9,17.7;BB:13.2,-59.6;BD:23.7,90.4;BE:50.5,4.5;BF:12.2,-1.7;BG:42.7,25.5;BH:26.0,50.5;BI:-3.4,29.9;BJ:9.3,2.3;BN:4.7,115.2;BO:-16.3,-63.6;BR:-14.2,-51.9;BS:25.0,-77.3;BT:27.5,90.4;BW:-22.3,24.7;BY:53.7,27.9;BZ:17.2,-88.7",
  "CA:57.0,-102.0;CD:-2.9,23.7;CF:6.9,20.9;CG:-0.2,15.8;CH:46.8,8.2;CI:7.6,-5.5;CL:-31.8,-70.7;CM:5.7,12.3;CN:35.0,105.0;CO:4.6,-74.1;CR:9.7,-84.1;CU:21.5,-78.0;CV:15.3,-24.0;CY:35.0,33.0;CZ:49.8,15.5",
  "DE:51.1,10.4;DJ:11.8,42.6;DK:56.0,10.0;DO:18.7,-70.2;DZ:28.0,1.6",
  "EC:-1.8,-78.2;EE:58.9,25.0;EG:26.8,30.8;ER:15.2,39.8;ES:40.2,-3.6;ET:9.0,40.5",
  "FI:61.9,25.7;FJ:-17.8,178.1;FK:-51.8,-57.9;FM:7.4,150.6;FR:46.6,2.5",
  "GA:-0.8,11.6;GB:54.0,-2.5;GD:12.1,-61.7;GE:42.3,43.7;GF:4.9,-53.0;GG:49.5,-2.6;GH:7.9,-1.2;GI:36.1,-5.4;GL:71.7,-42.6;GM:13.4,-16.6;GN:9.9,-11.0;GP:16.2,-61.6;GQ:1.7,10.3;GR:39.0,22.0;GT:15.5,-90.3;GU:13.4,144.8;GW:11.8,-15.0;GY:4.9,-58.9",
  "HK:22.4,114.1;HN:15.2,-86.2;HR:45.3,16.4;HT:19.0,-72.7;HU:47.2,19.5",
  "ID:-2.2,118.0;IE:53.4,-8.2;IL:31.0,34.9;IM:54.2,-4.6;IN:21.1,78.4;IQ:33.2,43.7;IR:32.4,53.7;IS:65.0,-18.7;IT:42.8,12.8",
  "JE:49.2,-2.1;JM:18.1,-77.3;JO:31.2,36.6;JP:36.2,138.3",
  "KE:0.0,37.9;KG:41.2,74.8;KH:12.7,105.0;KI:-1.4,173.0;KM:-11.9,43.9;KN:17.3,-62.8;KP:40.3,127.0;KR:36.5,127.9;KW:29.3,47.5;KY:19.3,-81.3;KZ:48.2,66.9",
  "LA:19.9,104.0;LB:33.9,35.9;LC:13.9,-60.9;LI:47.2,9.6;LK:7.8,80.8;LR:6.4,-9.4;LS:-29.6,28.2;LT:55.9,23.9;LU:49.8,6.1;LV:56.9,24.9;LY:26.3,17.2",
  "MA:31.8,-6.0;MC:43.7,7.4;MD:47.4,28.5;ME:42.7,19.4;MG:-18.8,46.9;MH:7.1,171.3;MK:41.6,21.7;ML:17.6,-2.0;MM:21.9,96.0;MN:46.9,103.8;MO:22.2,113.5;MP:15.2,145.7;MQ:14.6,-61.0;MR:21.0,-12.5;MS:16.7,-62.2;MT:35.9,14.4;MU:-20.2,57.5;MV:3.2,73.2;MW:-13.3,34.3;MX:23.6,-102.6;MY:4.2,102.0;MZ:-17.3,35.5",
  "NA:-22.9,18.0;NC:-21.5,165.5;NE:33.9,8.7;NF:-29.0,168.0;NG:9.1,8.7;NI:12.9,-85.0;NL:52.2,5.3;NO:60.5,8.5;NP:28.4,84.1;NR:-0.5,166.9;NU:-19.0,-169.9;NZ:-41.8,172.8",
  "OM:21.5,55.9",
  "PA:8.5,-80.8;PE:-9.2,-75.0;PF:-15.0,-140.0;PG:-6.3,147.0;PH:12.9,121.8;PK:30.4,69.3;PL:51.9,19.4;PM:46.8,-56.2;PN:-25.1,-130.1;PR:18.2,-66.4;PS:31.9,35.2;PT:39.6,-8.0;PW:7.5,134.6;PY:-23.4,-58.4",
  "QA:25.4,51.2",
  "RE:-21.1,55.5;RO:45.9,25.0;RS:44.0,20.8;RU:61.5,105.0;RW:-1.9,30.0",
  "SA:23.9,45.1;SB:-8.6,159.9;SC:-4.7,55.5;SD:14.9,30.2;SE:60.3,18.1;SG:1.4,103.8;SH:-16.0,-5.7;SI:46.1,14.8;SJ:78.0,16.0;SK:48.7,19.7;SL:8.5,-11.8;SM:43.9,12.5;SN:14.5,-14.5;SO:5.2,46.2;SR:3.9,-56.0;SS:7.9,29.7;ST:0.2,6.6;SV:13.8,-88.9;SY:35.0,38.0;SZ:-26.5,31.5",
  "TC:21.8,-71.8;TD:15.5,18.7;TG:8.6,1.2;TH:15.9,101.0;TJ:38.9,71.3;TK:-9.2,-171.8;TL:-8.9,125.7;TM:40.0,59.5;TN:33.9,9.6;TO:-20.0,-175.0;TR:38.9,35.2;TT:10.4,-61.3;TV:-8.0,178.1;TW:23.8,121.0;TZ:-6.4,34.9",
  "UA:48.4,31.2;UG:1.4,32.4;US:39.8,-98.6;UY:-32.5,-55.8;UZ:41.4,64.6",
  "VA:41.9,12.5;VC:13.3,-61.2;VE:7.1,-66.2;VG:18.4,-64.6;VI:18.3,-64.9;VN:14.1,108.3;VU:-16.0,167.0",
  "WF:-14.3,-178.2;WS:-13.8,-171.8",
  "XK:42.6,21.0",
  "YE:15.6,47.6;YT:-12.8,45.2",
  "ZA:-29.0,24.7;ZM:-13.1,27.8;ZW:-19.0,29.9",
  "AW:12.5,-70.0;BM:32.3,-64.8;BQ:12.2,-68.3;CW:12.2,-69.0;DM:15.4,-61.4;FO:62.0,-7.0;UM:19.3,166.6",
].join(";");

export const CENTROIDS = Object.fromEntries(
  RAW.split(";").filter(Boolean).map((pair) => {
    const [code, coords] = pair.split(":");
    const [lat, lon] = coords.split(",").map(Number);
    return [code, { lat, lon }];
  })
);

// Apelidos de nome de pais -> ISO, para quando a API nao traz iso3166_1.
export const NAME_TO_ISO = {
  "united states": "US", "united kingdom": "GB", "the netherlands": "NL", "netherlands": "NL",
  "russia": "RU", "south korea": "KR", "korea": "KR", "north korea": "KP", "viet nam": "VN",
  "vietnam": "VN", "iran": "IR", "syria": "SY", "bolivia": "BO", "venezuela": "VE",
  "kosovo": "XK", "macedonia": "MK", "north macedonia": "MK", "czechia": "CZ",
  "côte d'ivoire": "CI", "ivory coast": "CI", "eswatini": "SZ", "swaziland": "SZ",
  "palestine": "PS", "state of palestine": "PS", "taiwan": "TW", "hong kong": "HK",
  "united arab emirates": "AE", "dominican republic": "DO", "saint lucia": "LC",
  "saint vincent and the grenadines": "VC", "saint kitts and nevis": "KN",
  "antigua and barbuda": "AG", "trinidad and tobago": "TT", "papua new guinea": "PG",
  "solomon islands": "SB", "marshall islands": "MH", "sao tome and principe": "ST",
  "cape verde": "CV", "cabo verde": "CV", "timor-leste": "TL", "east timor": "TL",
};

/** Normaliza texto para matching de cidades: sem acentos, minusculas, espacos simples. */
export function normalizeGeoText(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Localidade real (das listas GeoNames) cujo nome aparece no nome/estado da
 * estacao, escolhendo a de maior populacao. Devolve null se nao casar.
 * As coordenadas daqui sao as da cidade — precisao real, nao palpite por pais.
 */
export function matchLocalityForStation(station, localities) {
  if (!localities?.length || !station) return null;
  if (Number.isFinite(station.lat) && Number.isFinite(station.lon)) return null; // ja tem coords proprias
  const text = ` ${normalizeGeoText(station.name)} ${normalizeGeoText(station.state || "")} `;
  let best = null;
  for (const loc of localities) {
    const nl = normalizeGeoText(loc.name);
    if (nl.length < 4) continue;
    if (text.includes(` ${nl} `) && (!best || (loc.pop || 0) > (best.pop || 0))) best = loc;
  }
  return best;
}

export function centroidFor(country) {
  if (!country) return null;
  if (country.iso && CENTROIDS[country.iso.toUpperCase()]) {
    return CENTROIDS[country.iso.toUpperCase()];
  }
  const key = (country.name || "").toLowerCase();
  const iso = NAME_TO_ISO[key];
  return iso && CENTROIDS[iso] ? CENTROIDS[iso] : null;
}
