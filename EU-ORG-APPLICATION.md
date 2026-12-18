# Domínio grátis permanente — pedido eu.org (pronto a submeter)

O eu.org regista subdomínios **grátis para sempre** desde 1996, validados por uma
pessoa (demora dias a semanas). Não é `.com` (isso é sempre pago, ~10–15 €/ano)
nem tem relação com a União Europeia.

**Domínio escolhido:** `all-radios-in-the-world.pt.eu.org`
(verificado livre em 2026-12-17; o `pt.eu.org` está aberto a registo e a própria
eu.org aconselha evitar o registo direto em `eu.org`, que tem regras mais estritas.
Alternativa direta, se preferires: `all-radios-in-the-world.eu.org`.)

Enquanto o pedido é avaliado, o site já está no ar em:
https://sore-hero-5ikgn.ship.place/ (anónimo, expira 2026-12-24 — reclamar
antes para guardar 30 dias) e local em http://allradios.localhost:8940

---

## Passo 1 — DNS grátis primeiro (o eu.org exige nameservers a responder antes do pedido)

A eu.org não fornece DNS; é preciso um fornecedor com contas grátis que aceite
domínios ainda não registados. O clássico é o **Hurricane Electric Free DNS**:

1. https://dns.he.net → *Create Account* com o teu email (grátis, sem cartão)
2. *Add Domain* → `all-radios-in-the-world.pt.eu.org`
3. Anota os nameservers atribuídos à zona (formato `ns1.he.net`, `ns2.he.net`, …
   — usa pelo menos dois no formulário do passo 3)

(Alternativa equivalente: ClouDNS free em https://www.cloudns.net/free-dns/ —
mesmo procedimento.)

## Passo 2 — Conta no eu.org (só o teu email consegue fazer isto)

1. https://nic.eu.org/arf/en/contact/create/
2. Preenche e submete. Campos obrigatórios:
   - **Name:** o teu nome completo com espaço (ex.: `Maria Silva`, não um username)
   - **E-mail:** um email **que não seja Gmail** — a eu.org avisa que o email de
     validação não chega a endereços Gmail
   - **Address:** duas linhas de endereço postal + país
   - **Private:** marcar (esconde a info no whois público)
   - Ler e aceitar a política de domínio; password forte
   - Phone/Fax: opcionais
3. Abre o email de validação, clica no link e em **Validate**
   → a tua conta fica com um *handle* tipo `XXXX-FREE`

## Passo 3 — Pedir o domínio

1. Login em https://nic.eu.org/arf/ com o handle
2. *New Domain* → **Complete domain name:** `all-radios-in-the-world.pt.eu.org`
3. **Nameservers:** os hostnames do passo 1 (ex.: `ns1.he.net`, `ns2.he.net`)
4. *Submit* → o ecrã de verificação tem de dizer
   `No error, storing for validation…` + `Done` (se der erros de NS, espera
   uns minutos e volta a submeter)
5. **Esperar o email de aceitação** — validação humana, de dias a semanas.
   Não há fila pública nem forma de acelerar.

## Passo 4 — Depois da aprovação (apontar o domínio ao site)

1. Publica o site num host grátis: Netlify Drop reclamado
   (`all-radios-in-the-world.netlify.app`) ou GitHub Pages
   (`<user>.github.io/all-radios-in-the-world`)
2. No teu DNS (ex.: Hurricane Electric), zona `all-radios-in-the-world.pt.eu.org`:
   - Netlify: A `@` → `75.2.60.5` e `99.83.190.102`, + CNAME `www` → `all-radios-in-the-world.netlify.app`
   - GitHub Pages: A `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
     e ficheiro `CNAME` no repo com `all-radios-in-the-world.pt.eu.org`
3. No host, declara o domínio personalizado para ativar HTTPS

Sem custo em nenhuma etapa. Um `.com` a sério continua a ser ~10–15 €/ano
num registador (ex.: Cloudflare Registrar ao preço de custo), se um dia quiseres.
