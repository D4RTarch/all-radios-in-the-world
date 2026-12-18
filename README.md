# 🌍 All Radios in the World

[![Ao vivo](https://img.shields.io/badge/ao%20vivo-allradius.netlify.app-111111?style=flat&logo=netlify)](https://allradius.netlify.app/)
[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-deploy-111111?style=flat&logo=github)](https://github.com/SEU-USUARIO/all-radios-in-the-world)
[![Dados](https://img.shields.io/badge/dados-Radio%20Browser%20CC0-2b2b2b?style=flat)](https://www.radio-browser.info/)

**▶ Ao vivo:** https://allradius.netlify.app/ ·
**💻 Código-fonte:** https://github.com/SEU-USUARIO/all-radios-in-the-world
> Troca `SEU-USUARIO` pelo teu username real do GitHub (está em todo o repo).

Mapa escuro principal a girar como um globo (e globo 3D alternativo): arraste
para girar, clique num país e ouça as rádios das cidades dele — **68 mil
estações de 234 países**, grátis, sem cadastro, em 12 línguas.

## Como rodar

Precisa de um servidor local (módulos ES e `fetch` não funcionam bem via `file://`):

```bash
cd all-radios-in-the-world
python3 -m http.server 8931
# abra http://localhost:8931
```

## Como funciona

- **Globo** — Three.js via CDN: arrastar gira com inércia, rolagem dá zoom,
  um marcador por país (tamanho = nº de estações). Clique gira até o país e
  carrega a lista dele. Se a textura externa falhar, o globo usa cor sólida.
- **Dados** — [Radio Browser API](https://www.radio-browser.info/) (gratuita,
  banco comunitário com dezenas de milhares de estações): busca por nome,
  país, idioma, tag, codec e bitrate mínimo; ordenação por votos, cliques,
  nome ou bitrate; paginação "carregar mais".
- **Servidores** — `all.api.radio-browser.info` (round-robin) + `de1`, com
  descoberta dinâmica via `/json/servers`, timeout de 4,5s e troca automática
  de espelho em caso de falha. Cache de 5 minutos.
- **Catálogo mundial completo (também embutido, em JS)** — união de fontes
  gratuitas deduplicada por URL (`js/worldStations.js`): snapshot da base
  inteira da Radio Browser de 2026-12-17 auditado + playlists mundiais por
  país (CC0) + canais SomaFM verificados + HLS da Radio Browser
  (testados por playlist, tocados via hls.js): **67.609 streams
  tocáveis únicos** (HTTP+HTTPS+HLS, sem playlist/FLV) cobrindo **todos os
  234 países da base** — gerado país a país via API (`/json/countries` +
  busca por país), deduplicado por URL e somado às 68 curadas verificadas.
  Uso: com a API no ar, a app serve a base ao vivo (69 mil estações); se ela
  cair (já aconteceu: 503 em todos os espelhos), o snapshot assume sozinho
  ("catálogo reserva") com a mesma cobertura mundial. Cada pesquisa carrega
  **todas** as rádios que casam com os filtros via API (pedido único grande
  em fundo, após a primeira página instantânea); a lista desenha de 120 em
  120. Coordenadas: 10.604 estações têm lat/lon reais casados pelo nome
  contra as localidades GeoNames (o resto fica aproximado, sinalizado na
  legenda); estações da API ao vivo casam também pelo campo estado.
  Testes automatizados em `tests/` (i18n, filtro de tocáveis, watchdog do
  player) correm no CI (`node --test tests/`).
- **Auditoria de streams (2026-12-17)** — todos os URLs do snapshot foram
  testados pedindo áudio real; os que falharam duas vezes (a baixa
  concorrência, para não gerar falsos mortos) foram removidos: **3.481
  linhas mortas fora** (404/401, HTML em vez de áudio, timeouts), 60
  corrigidas http→https. Na app, uma rádio que morra ao tocar fica guardada
  como bugada e sai das listas (resultados, favoritas, histórico).
- **Fronteiras e nomes no globo** — `data/countries.geo.json` (180 países)
  desenhado como linhas sobre a esfera + sprite com o nome de cada país,
  visível só na face virada para a câmera. Botão "🏳️ Países" liga/desliga.
  Marcadores: bolas **brancas e pequenas** por país (onde há rádios), com
  tooltip (nome + nº de rádios) ao passar o mouse. Ao clicar num país (ou
  zoom até ele), aparecem as **localidades reais** desse país
  (`data/cities/<ISO2>.json`, GeoNames cities1000 CC BY — todos os lugares
  com mais de ~1.000 hab., 111 mil no total) com os nomes em cinzento
  maiúsculo e as bolas das rádios assentam nessas localidades (a fonte não
  publica lat/lon por rádio, por isso a associação rádio→localidade mais
  próxima é aproximada; várias rádios na mesma localidade fazem espiral).
  Estilo Google Maps no zoom: os nomes de país desvanecem ao aproximar e
  as localidades aparecem por população (grandes primeiro, aldeias no
  zoom fundo), em vez de tudo misturado. Botão **🗺️ Mapa** abre o país
  num mapa 2D (MapLibre GL + OpenFreeMap Dark, vetorial grátis sem chave)
  com todas as localidades
  nomeadas pelos tiles e as rádios como bolas brancas clicáveis nas
  localidades — popup com botão para tocar. Zoom fundo no globo (<1,45)
  abre este mapa automaticamente; ✕ regressa ao globo. Este mapa 2D escuro
  (MapLibre com projeção globo) é a **vista principal ao abrir** e gira
  sozinho no modo mundo (botão 🔄 liga/desliga; parar ao interagir e
  retomar passados ~3,5 s); clicar num país no mapa seleciona-o e mostra
  as suas rádios. No modo mundo, o mapa mostra **só uma bola por país**
  (no centroide); clicar num país abre esse país com as rádios nas
  localidades — nada de milhares de pontos logo ao abrir.
  Logo do site: pin preto `logo-pin.svg` (favicon + marca no cabeçalho).
  No globo, pontos de tamanho constante em ecrã e declutter de rótulos
  por sobreposição no ecrã.
- **Player** — toca o stream direto da estação; estações **HLS (.m3u8)
  tocam via hls.js** (ou nativo no Safari) em vez de serem filtradas;
  só ficam fora FLV/playlist/YouTube (e, em página
  HTTPS, também as HTTP). Stream morta, bloqueada ou **pendurada** (não
  arranca em 10 s, ou trava a meio) é dada como bugada após uma nova
  tentativa e **salta automaticamente para a próxima rádio da lista** —
  nada fica a "carregar" para sempre. Volume salvo.
- **Extras** — ❤️ favoritas, histórico de audições (30), link compartilhável
  (`#estacao=<uuid>`, busca a estação exata ao abrir). Tema único dark:
  app, globo e mapa 2D são sempre escuros.
  Tudo salvo no navegador (`localStorage`), sem backend.

## Limitações honestas

- A API não publica lat/lon por estação: os marcadores ficam no **centroide
  do país**, não no endereço exato de cada rádio.
- Algumas estações estão fora do ar, têm bloqueio geográfico ou usam HTTP
  (que navegadores bloqueiam em páginas HTTPS) — nesses casos o player avisa
  e oferece a próxima rádio.
- "Todas as rádios do mundo" = todo o catálogo da Radio Browser (dezenas de
  milhares de estações de ~200 países), não um censo oficial impossível.

## Domínio grátis (publicar)

Projeto estático, sem build — `netlify.toml` e `vercel.json` incluídos.

**Já publicado (grátis, sem conta):**

- Público principal: https://allradius.netlify.app/ (Netlify grátis)
- Backup temporário: https://sore-hero-5ikgn.ship.place/ (ship.page anónimo;
  expira em 2026-12-24 — abrir o claim_url da publicação para guardar
  numa conta grátis por 30 dias, ou republicar)
- Local: http://allradios.localhost:8940 (`*.localhost` resolve para
  127.0.0.1 nos browsers, sem conta nem registo de domínio)
- Permanente grátis: pedido eu.org preparado em `EU-ORG-APPLICATION.md`
  (`all-radios-in-the-world.pt.eu.org` — submeter com email não-Gmail,
  DNS Hurricane Electric primeiro, aprovação humana em dias/semanas)

**Para um subdomínio permanente com o nome do projeto:**
A opção direta e grátis para sempre:

1. Cria conta grátis em [Netlify](https://app.netlify.com) e abre
   [app.netlify.com/drop](https://app.netlify.com/drop)
2. Arrasta esta pasta `all-radios-in-the-world` para a página
3. Em **Site settings → Change site name**, mete `all-radios-in-the-world`
   (se estiver livre) → ficas com **https://all-radios-in-the-world.netlify.app**

Alternativas grátis equivalentes: importar a pasta/repo na
[Vercel](https://vercel.com/new) (fica `…vercel.app`) ou GitHub Pages
(`<utilizador>.github.io/all-radios-in-the-world`).

Nota honesta: é um subdomínio gratuito do provedor — só teu e sem custo,
mas público para quem tiver o link. Domínio `.com` próprio continua a
ser pago num registrador (ex.: Cloudflare Registrar ao preço de custo).

Contador de visitas real no cabeçalho (👁️): serviço gratuito Abacus
(`abacus.jasoncameron.dev`, namespace `allradiosintheworld`), uma
contagem por sessão de browser, partilhado entre domínios; se o serviço
estiver em baixo, o badge fica visível com "—" após várias tentativas.
Conta desde a instalação — visitas anteriores não são retroativas.
Interface em 12 línguas (seletor no cabeçalho, nomes de países via Intl,
RTL para árabe), PWA instalável com service worker de shell, e CI no
GitHub (sintaxe de todos os módulos + smoke test HTTP a cada push).

## Estrutura

```
index.html
css/styles.css
js/main.js               liga globo, filtros, lista e player
js/globe.js              globo Three.js (giro, zoom, marcadores, clique)
js/radioApi.js           cliente Radio Browser (espelhos, timeout, cache, clique)
js/player.js             <audio> com retry e erro tratado
js/ui.js                 cards de estação, estados vazios/erro, toast
js/storage.js            favoritas e histórico (localStorage)
js/countryCentroids.js   lat/lon aproximado de cada país
js/fallbackStations.js   catálogo reserva curado (68 estações verificadas)
js/worldStations.js      snapshot mundial completo (234 países, Radio Browser)
data/countries.geo.json  fronteiras dos países para o globo
netlify.toml / vercel.json  configuração de deploy grátis
```
