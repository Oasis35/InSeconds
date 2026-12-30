#!/usr/bin/env bash
# Front v2 : construit l'image de prod (Dockerfile.prod, nginx) et vérifie ce qu'elle sert réellement.
# Reprend le check v1 (src/front/InSeconds.Client/scripts/check-nginx-cache-headers.sh, piège 20)
# et l'étend à la PWA : ngsw.json, le worker et ses variantes de secours sans cache (sinon un joueur
# peut rester sur une ancienne version), et ngsw.json sans aucun dataGroups (S10 : le service
# worker ne met jamais l'API en cache). Aucun autre test ne construit ni ne sert cette image.
set -euo pipefail

cd "$(dirname "$0")/.."

IMAGE_TAG="inseconds-front-nginx-headers-check"
CONTAINER_NAME="inseconds-front-nginx-headers-check"
PORT="${NGINX_HEADERS_CHECK_PORT:-8098}"
BASE="http://localhost:$PORT"
NO_CACHE="no-cache"
# Image de l'aperçu d'un défi sur playlist.
SHARE_IMAGE="/share/playlist/ABCD2345"

# Titre des liens partagés : le même front, sur un réseau où une fausse API répond sous le nom du conteneur de prod.
SHARE_NETWORK="$CONTAINER_NAME-share"
SHARE_FRONT="$CONTAINER_NAME-share-front"
SHARE_API="inseconds.api"
SHARE_PORT="${NGINX_SHARE_CHECK_PORT:-8099}"

cleanup() {
  docker rm -f "$CONTAINER_NAME" "$SHARE_FRONT" "$CONTAINER_NAME-share-api" >/dev/null 2>&1 || true
  docker network rm "$SHARE_NETWORK" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Building Docker image ($IMAGE_TAG)..."
docker build -f Dockerfile.prod -t "$IMAGE_TAG" .

echo "Starting container on port $PORT..."
docker run -d --rm --name "$CONTAINER_NAME" -p "$PORT:8080" "$IMAGE_TAG" >/dev/null

echo "Waiting for the server to respond..."
for i in $(seq 1 30); do
  if curl -sf "$BASE/" >/dev/null; then
    break
  fi
  if [[ "$i" -eq 30 ]]; then
    echo "Server never became ready" >&2
    docker logs "$CONTAINER_NAME" || true
    exit 1
  fi
  sleep 1
done

fail=0

header() {
  local path="$1" name="$2"
  curl -sS -D - -o /dev/null "$BASE$path" | tr -d '\r' | grep -i "^$name:" | cut -d' ' -f2- || true
}

check_header() {
  local path="$1" expected="$2" actual
  actual=$(header "$path" cache-control)
  if [[ "$actual" != "$expected" ]]; then
    echo "FAIL $path: expected Cache-Control \"$expected\", got \"$actual\""
    fail=1
  else
    echo "OK   $path -> $actual"
  fi
}

check_content_type() {
  local path="$1" expected="$2" actual
  actual=$(header "$path" content-type | cut -d';' -f1)
  if [[ ! "$actual" =~ ^($expected)$ ]]; then
    echo "FAIL $path: expected content-type \"$expected\", got \"$actual\""
    fail=1
  else
    echo "OK   $path -> $actual"
  fi
}

check_status() {
  local path="$1" expected="$2" actual
  actual=$(curl -sS -o /dev/null -w '%{http_code}' "$BASE$path")
  if [[ "$actual" != "$expected" ]]; then
    echo "FAIL $path: expected HTTP $expected, got $actual"
    fail=1
  else
    echo "OK   $path -> HTTP $actual"
  fi
}

js_file=$(curl -sS "$BASE/" | grep -oE 'main-[A-Za-z0-9]+\.js' | head -1 || true)
if [[ -z "$js_file" ]]; then
  echo "FAIL: couldn't find a hashed main-*.js reference in index.html"
  fail=1
fi

# Non hashé (index.html/routes SPA, traductions) : toujours revalider.
check_header "/" "$NO_CACHE"
check_header "/daily" "$NO_CACHE"
check_header "/legal" "$NO_CACHE"
check_header "/admin" "$NO_CACHE"
check_header "/i18n/fr.json" "$NO_CACHE"

# Service worker : jamais de cache dur, même pour les .js (la location dédiée passe avant celle des bundles).
for path in /ngsw.json /ngsw-worker.js /safety-worker.js /manifest.webmanifest; do
  check_status "$path" 200
  check_header "$path" "$NO_CACHE"
done
check_content_type "/ngsw.json" "application/json"
check_content_type "/ngsw-worker.js" "application/javascript|text/javascript"
# Le worker porte l'empreinte de sa CSP (Dockerfile.prod) : il se réinstalle quand elle change.
if curl -sS "$BASE/ngsw-worker.js" | tail -n 1 | grep -Eq '^// CSP [0-9a-f]{16}$'; then
  echo "OK   /ngsw-worker.js -> empreinte de la CSP"
else
  echo "FAIL /ngsw-worker.js: empreinte de la CSP absente"
  fail=1
fi

# Hashé : cache long et immuable.
if [[ -n "$js_file" ]]; then
  check_header "/$js_file" "public, max-age=31536000, immutable"
fi
# Les polices auto-hébergées sont hashées comme les bundles (media/*.woff2).
font_file=$(curl -sS "$BASE/ngsw.json" | grep -oE '/media/[A-Za-z0-9._-]+\.woff2' | head -1 || true)
if [[ -z "$font_file" ]]; then
  echo "FAIL: aucune police /media/*.woff2 dans ngsw.json"
  fail=1
else
  check_header "$font_file" "public, max-age=31536000, immutable"
fi

# S10 : aucun dataGroups dans le manifeste servi (le service worker ne met jamais l'API en cache).
if curl -sS "$BASE/ngsw.json" | node -e '
  const manifest = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  process.exit((manifest.dataGroups ?? []).length === 0 ? 0 : 1);'; then
  echo "OK   /ngsw.json -> aucun dataGroups"
else
  echo "FAIL /ngsw.json: dataGroups non vide (S10)"
  fail=1
fi

# En-têtes de sécurité, sur chaque location.
for path in / /i18n/fr.json /ngsw.json; do
  actual=$(header "$path" x-content-type-options)
  if [[ "$actual" != "nosniff" ]]; then
    echo "FAIL $path: X-Content-Type-Options manquant"
    fail=1
  fi
  if [[ "$(header "$path" strict-transport-security)" != "max-age=31536000" ]]; then
    echo "FAIL $path: Strict-Transport-Security manquant"
    fail=1
  fi
done
if [[ -n "$js_file" && "$(header "/$js_file" x-frame-options)" != "DENY" ]]; then
  echo "FAIL /$js_file: X-Frame-Options manquant"
  fail=1
fi

# G3 : Content-Security-Policy. Image construite sans argument : en observation (Report-Only), origine de l'API
# de prod. Posée sur chaque location, jamais sous les deux noms à la fois, sans script en ligne autorisé.
for path in / /i18n/fr.json /ngsw.json; do
  report_only=$(header "$path" content-security-policy-report-only)
  enforced=$(header "$path" content-security-policy)
  if [[ -z "$report_only" || -n "$enforced" ]]; then
    echo "FAIL $path: attendu Content-Security-Policy-Report-Only seul (report-only='$report_only', enforce='$enforced')"
    fail=1
  fi
done
if [[ -n "$js_file" ]]; then
  csp=$(header "/$js_file" content-security-policy-report-only)
  for fragment in "script-src 'self' https://static.cloudflareinsights.com;" "img-src 'self' data: blob: https://*.dzcdn.net https://i.scdn.co https://*.spotifycdn.com https://*.mzstatic.com;" "connect-src 'self' https://api.inseconds.cc wss://api.inseconds.cc https://*.dzcdn.net https://i.scdn.co https://*.spotifycdn.com https://*.mzstatic.com https://static.cloudflareinsights.com https://api.github.com;" "media-src 'self' blob: https://*.dzcdn.net;" "frame-src https://www.youtube-nocookie.com;" "object-src 'none'" "frame-ancestors 'none'; report-uri https://api.inseconds.cc/api/csp-reports; report-to csp"; do
    if [[ "$csp" != *"$fragment"* ]]; then
      echo "FAIL /$js_file: la CSP ne contient pas \"$fragment\" ($csp)"
      fail=1
    fi
  done
fi
# Rapports de violation envoyés par le navigateur à l'API (report-to) : le groupe « csp » doit être déclaré sur chaque location.
for path in / /i18n/fr.json /ngsw.json; do
  endpoints=$(header "$path" reporting-endpoints)
  if [[ "$endpoints" != 'csp="https://api.inseconds.cc/api/csp-reports"' ]]; then
    echo "FAIL $path: Reporting-Endpoints attendu csp=\"https://api.inseconds.cc/api/csp-reports\" (reçu '$endpoints')"
    fail=1
  fi
done
# Connexion à l'API préparée : l'en-tête Link de la page (location `/` seulement, préparé dans preconnect.conf, hors de la
# CSP pour ne pas changer l'empreinte du service worker), et la ligne preconnect du CDN des extraits dans l'index.
link=$(header "/" link)
if [[ "$link" != '<https://api.inseconds.cc>; rel=preconnect; crossorigin=use-credentials' ]]; then
  echo "FAIL /: Link attendu <https://api.inseconds.cc>; rel=preconnect; crossorigin=use-credentials (reçu '$link')"
  fail=1
fi
if [[ -n "$(header "/i18n/fr.json" link)" ]]; then
  echo "FAIL /i18n/fr.json: aucun en-tête Link attendu hors de la page"
  fail=1
fi
if ! curl -sS "$BASE/" | grep -qE '<link rel="preconnect" href="https://cdnt-preview\.dzcdn\.net">'; then
  echo "FAIL /: preconnect vers cdnt-preview.dzcdn.net absent de index.html"
  fail=1
fi

# Aucun script en ligne dans l'index (sinon la CSP, bloquante, casserait l'app) : balises <script> avec src, pas
# de gestionnaire onload= (la mise en ligne du CSS critique d'Angular en pose un).
index=$(curl -sS "$BASE/")
if grep -oE '<script[^>]*>' <<<"$index" | grep -vq 'src='; then
  echo "FAIL /: script en ligne dans index.html"
  fail=1
fi
if grep -qE ' on(load|click|error)=' <<<"$index"; then
  echo "FAIL /: gestionnaire d'événement en ligne dans index.html"
  fail=1
fi

# Prérendu (construction) : la racine, les pages légales et « Comment ça marche » arrivent déjà rendues ; toute autre adresse reçoit la coquille vide
# (index.csr.html), sinon le texte de l'accueil clignoterait avant la page demandée.
if ! grep -q 'le blind test musical du jour</p>' <<<"$index"; then
  echo "FAIL /: texte prérendu de l'accueil absent"
  fail=1
fi
for page in /legal /privacy /how-it-works; do
  if ! curl -sS "$BASE$page" | grep -q 'ng-server-context="ssg"'; then
    echo "FAIL $page: page prérendue absente (coquille vide servie)"
    fail=1
  else
    echo "OK   $page -> prérendue"
  fi
done
for page in /history/daily /daily /admin; do
  if ! curl -sS "$BASE$page" | grep -q '<app-root></app-root>'; then
    echo "FAIL $page: la coquille vide (index.csr.html) était attendue"
    fail=1
  else
    echo "OK   $page -> coquille vide"
  fi
done

# Canonique et og:url des pages publiques : posées au prérendu (index.html n'en a plus en dur).
for page in / /legal /privacy /how-it-works; do
  html=$(curl -sS "$BASE$page")
  if ! grep -q 'rel="canonical"' <<<"$html" || ! grep -q 'property="og:url"' <<<"$html"; then
    echo "FAIL $page: canonique ou og:url absente de la page prérendue"
    fail=1
  fi
done

# Aperçus des liens partagés : la coquille, avec le titre du défi du jour, de l'invitation ou du défi sur playlist, sans og:url (sinon Facebook
# afficherait l'accueil), avec les mêmes en-têtes que la page.
for entry in "/daily?utm_source=share|Tu fais mieux ?" "/ranking/join/ABCD2345?utm_source=share|Viens jouer avec nous" "/p/ABCD2345|Tu les reconnais ?"; do
  path=${entry%%|*}
  title=${entry#*|}
  check_status "$path" 200
  check_header "$path" "$NO_CACHE"
  page=$(curl -sS "$BASE$path")
  if ! grep -q "<meta property=\"og:title\" content=\"$title\">" <<<"$page" || ! grep -q '<app-root></app-root>' <<<"$page" \
    || grep -q 'property="og:url"\|rel="canonical"' <<<"$page"; then
    echo "FAIL $path: aperçu attendu \"$title\", coquille vide, sans og:url ni canonique"
    fail=1
  else
    echo "OK   $path -> $title"
  fi
  # Le défi du jour s'affiche sans image, le groupe et la playlist ont chacun la leur ; aucune directive SSI ne reste dans la page.
  case "$path" in
    /ranking/*) image="/share/group.png" ;;
    /p/*) image="$SHARE_IMAGE" ;;
    *) image="" ;;
  esac
  if [[ -z "$image" ]] && grep -q 'og:image\|twitter:image' <<<"$page"; then
    echo "FAIL $path: aperçu sans image attendu"
    fail=1
  elif [[ -n "$image" ]] && ! grep -q "property=\"og:image\" content=\"https://inseconds.cc$image\"" <<<"$page"; then
    echo "FAIL $path: image $image attendue dans l'aperçu"
    fail=1
  fi
  if grep -q '<!--#' <<<"$page"; then
    echo "FAIL $path: directive SSI servie telle quelle"
    fail=1
  fi
  if [[ "$(header "$path" x-content-type-options)" != "nosniff" || -z "$(header "$path" content-security-policy-report-only)" ]]; then
    echo "FAIL $path: en-têtes de sécurité manquants"
    fail=1
  fi
done

check_content_type "/share/group.png" "image/png"
check_content_type "/share/playlist.png" "image/png"
# Sans API : l'image fixe à la place de la pochette encadrée.
check_status "$SHARE_IMAGE" 200
check_content_type "$SHARE_IMAGE" "image/png"

# Titre propre au lien : demandé à l'API par nginx (share-links.conf.template). Les vérifications ci-dessus tournent sans API : elles couvrent
# déjà le titre de secours quand elle est absente. Ici une fausse API répond, sauf pour les codes qui la font échouer.
docker network create "$SHARE_NETWORK" >/dev/null
docker run -d --rm --name "$CONTAINER_NAME-share-api" --network "$SHARE_NETWORK" --network-alias "$SHARE_API" node:24-alpine node -e '
  require("node:http").createServer((req, res) => {
    if (req.url.includes("HANGS222")) return;
    if (req.url === "/api/playlists/ABCD2345/share-image") return res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store" }).end("image");
    const status = req.url.includes("UNKNOWN2") ? 404 : req.url.includes("BROKEN22") ? 500 : 200;
    const body = status !== 200 ? "{\"code\":\"erreur\"}" : req.url.includes("MASKED22") ? "" : `<meta property="og:title" content="${req.url}|${req.headers.cookie ?? "sans cookie"}">`;
    res.writeHead(status, { "content-type": "text/plain" }).end(body);
  }).listen(8080);' >/dev/null
docker run -d --rm --name "$SHARE_FRONT" --network "$SHARE_NETWORK" -p "$SHARE_PORT:8080" "$IMAGE_TAG" >/dev/null

share_title() {
  local path="$1"
  curl -sS -m 10 -H 'Cookie: secret=1' "http://localhost:$SHARE_PORT$path" | grep -o '<meta property="og:title" content="[^"]*">' | cut -d'"' -f4 || true
}

check_share_title() {
  local path="$1" expected="$2" actual
  actual=$(share_title "$path")
  if [[ "$actual" != "$expected" ]]; then
    echo "FAIL $path: titre d'aperçu attendu \"$expected\", reçu \"$actual\""
    fail=1
  else
    echo "OK   $path -> $actual"
  fi
}

for i in $(seq 1 30); do
  if [[ "$(share_title /p/ABCD2345)" == /api/* ]]; then break; fi
  sleep 1
done
check_share_title "/p/ABCD2345?utm_source=share" "/api/playlists/ABCD2345/share-title|sans cookie"
check_share_title "/ranking/join/ABCD2345?utm_source=share" "/api/social/invitations/ABCD2345/share-title|sans cookie"
# Code inconnu, API en panne, titre masqué, API muette, code mal formé : la page garde son titre fixe, jamais le corps d'une erreur.
for code in UNKNOWN2 BROKEN22 MASKED22 HANGS222; do
  check_share_title "/p/$code" "Tu les reconnais ?"
done
check_share_title "/ranking/join/UNKNOWN2" "Viens jouer avec nous"
if curl -sS "http://localhost:$SHARE_PORT/p/UNKNOWN2" | grep -q '"code"'; then
  echo "FAIL /p/UNKNOWN2: corps de l'erreur de l'API dans la page"
  fail=1
fi
# Image d'un défi sur playlist : celle de l'API, jamais gardée ; l'image fixe pour un code sans pochette ou une API en panne.
BASE="http://localhost:$SHARE_PORT"
check_content_type "$SHARE_IMAGE" "image/jpeg"
check_header "$SHARE_IMAGE" "no-store"
for code in UNKNOWN2 BROKEN22; do
  check_status "/share/playlist/$code" 200
  check_content_type "/share/playlist/$code" "image/png"
done
BASE="http://localhost:$PORT"
# Les adresses de titre relayées à l'API ne s'ouvrent pas de l'extérieur : réponse vide.
if [[ "$(curl -sS -o /dev/null -w '%{http_code}' "http://localhost:$SHARE_PORT/share-title/group")" != "204" ]]; then
  echo "FAIL /share-title/group: adresse interne ouverte"
  fail=1
fi

# robots.txt / sitemap.xml servis tels quels, pas l'index.html du fallback SPA.
check_content_type "/robots.txt" "text/plain"
check_content_type "/sitemap.xml" "text/xml|application/xml"

# L'extrait du faux Deezer des E2E (e2e/public/test-audio.mp3) n'est copié que par la configuration e2e : l'image de prod ne
# l'a pas, l'adresse tombe sur l'index.html du fallback SPA.
check_content_type "/test-audio.mp3" "text/html"

exit $fail
