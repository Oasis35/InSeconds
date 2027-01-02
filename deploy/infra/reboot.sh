#!/usr/bin/env bash
# Redémarrage automatique du serveur, seulement quand une mise à jour du système l'exige (prod et staging partagent le VPS).
# Mode d'emploi complet : deploy/infra/README.md § Redémarrage automatique.
#
#   ./reboot.sh announce     7 h 30 UTC : si un redémarrage est nécessaire, l'annonce par email pour le lendemain 5 h UTC
#   ./reboot.sh run          5 h UTC : redémarre si c'est nécessaire, annoncé la veille et sans danger, sinon repousse
#   ./reboot.sh after-boot   au démarrage : après un redémarrage lancé par `run`, vérifie que la prod répond
#
# Signaux à healthchecks.io (contrôle « serveur-redemarrage ») : réussite chaque jour où tout va bien (redémarrage ou non), `/start`
# juste avant l'arrêt, `/fail` si l'annonce n'est pas partie, si la prod ne revient pas ou si un redémarrage attend depuis trois
# passages. Un serveur qui ne se rallume pas n'envoie rien après `/start` : healthchecks.io donne l'alerte à la fin du délai de grâce.
#
# Réglages : deploy/infra/.env (cf. .env.example), REBOOT_EMAIL_TO obligatoire ; BREVO_API_KEY et HEALTHCHECKS_PING_KEY repris de
# ../../.env.prod. Lancé par les unités systemd inseconds-reboot* (deploy/infra/systemd/), sous l'utilisateur debian.
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=backup-common.sh
source "$SCRIPT_DIR/backup-common.sh"

CHECK=serveur-redemarrage
MAX_POSTPONED=3 # passages de 5 h repoussés de suite avant l'alerte
BOOT_TIMEOUT=$(read_env REBOOT_BOOT_TIMEOUT_SECONDS 480) # sous le délai de grâce du contrôle (10 min), compté depuis /start
BOOT_MIN=$(read_env REBOOT_BOOT_MIN_SECONDS 180) # laissées aux services même si le serveur a mis longtemps à se rallumer
RETRY_SECONDS=$(read_env REBOOT_RETRY_SECONDS 10)

EMAIL_TO=$(read_env REBOOT_EMAIL_TO)
EMAIL_FROM=$(read_env REBOOT_EMAIL_FROM compte@inseconds.cc)
BREVO_URL=$(read_env REBOOT_BREVO_URL https://api.brevo.com/v3/smtp/email)
SITE_URL=$(read_env REBOOT_SITE_URL https://inseconds.cc)
API_URL=$(read_env REBOOT_API_URL https://api.inseconds.cc/health/ready)
STAGING_API_URL=$(read_env REBOOT_STAGING_API_URL https://api-dev.inseconds.cc/health)

# Dossiers et fichiers du système, surchargés seulement par les tests.
RUN_DIR=$(read_env REBOOT_RUN_DIR /run)
STATE_DIR=$(read_env REBOOT_STATE_DIR "$HOME/.local/state/inseconds-reboot")
BOOT_ID_FILE=$(read_env REBOOT_BOOT_ID_FILE /proc/sys/kernel/random/boot_id)
# Verrou pris en partage par deploy/vps/deploy.sh et copy-prod-db-to-staging.sh, en entier ici.
LOCK_FILE=$(read_env REBOOT_LOCK_FILE "$HOME/.inseconds-vps.lock")

ANNOUNCED="$STATE_DIR/announced"         # jour (UTC) du redémarrage annoncé
ANNOUNCE_FAILED="$STATE_DIR/announce-failed" # la dernière annonce n'est pas partie
POSTPONED="$STATE_DIR/postponed"         # passages repoussés de suite
REBOOTING="$STATE_DIR/rebooting"         # « <heure de /start> <boot_id> » : redémarrage en cours

required() { [[ -e "$RUN_DIR/reboot-required" ]]; }

signal() { # signal <ok|fail|start> <message> : signal à healthchecks.io avec son explication ; échoue s'il n'est pas parti
  local outcome="$1" message="$2" body status=0
  body=$(mktemp)
  printf '%s\n' "$message" > "$body"
  hc_ping "$CHECK" "$outcome" "$body" || status=$?
  rm -f "$body"
  (( status == 0 )) || log "Signal healthchecks.io impossible."
  return "$status"
}

give_up() { # give_up <message> : alerte et fin en échec
  local message="$1"
  signal fail "$message" || true
  fail "$message"
}

# ---------- annonce ----------

reasons() { # « noyau Linux, dbus » : les paquets qui demandent le redémarrage
  local file="$RUN_DIR/reboot-required.pkgs" list=""
  if [[ -f "$file" ]]; then
    list=$(sed -E 's/^linux-(image|base).*/noyau Linux/; s/[^A-Za-z0-9 .+-]//g' "$file" | grep -v '^ *$' | awk '!seen[$0]++' \
      | head -n 5 | paste -sd, - | sed 's/,/, /g') || true
  fi
  printf '%s' "${list:-mise à jour du système}"
}

french_date() { # french_date <secondes epoch> : « mercredi 13 janvier », heure de Paris (le VPS n'a pas de locale française)
  local at="$1" days=(dimanche lundi mardi mercredi jeudi vendredi samedi) weekday day month
  local months=(janvier février mars avril mai juin juillet août septembre octobre novembre décembre)
  read -r weekday day month <<< "$(TZ=Europe/Paris date -d "@$at" '+%w %-d %-m')"
  if [[ "$day" == 1 ]]; then day=1er; fi
  printf '%s %s %s' "${days[$weekday]}" "$day" "${months[$((month - 1))]}"
}

send_email() { # send_email <jour UTC du redémarrage>
  local target="$1" at hour html payload key status=0
  key=$(read_api_env BREVO_API_KEY)
  [[ -n "$key" && -n "$EMAIL_TO" ]] || { log "REBOOT_EMAIL_TO ou BREVO_API_KEY manquant."; return 1; }
  at=$(date -u -d "$target 05:00:00 UTC" +%s)
  hour=$(TZ=Europe/Paris date -d "@$at" +%-H)
  html=$(< "$SCRIPT_DIR/reboot-email.html")
  html=${html//$'\n'/ }
  html=${html//'{{HOUR}}'/$hour}
  html=${html//'{{DATE}}'/$(french_date "$at")}
  html=${html//'{{REASONS}}'/$(reasons)}
  payload=$(mktemp)
  printf '{"sender":{"name":"IN//SECONDS","email":%s},"to":[{"email":%s}],"subject":%s,"htmlContent":%s}' \
    "$(json_string "$EMAIL_FROM")" "$(json_string "$EMAIL_TO")" \
    "$(json_string "Redémarrage du serveur demain à $hour h")" "$(json_string "$html")" > "$payload"
  # En IPv4 : Brevo refuse (401) une adresse qu'il ne connaît pas, et l'IPv6 du serveur n'en fait pas partie.
  # La clé passe à curl par l'entrée standard (absente de `ps`) ; l'adresse n'est jamais journalisée.
  printf 'header = "api-key: %s"\n' "$key" \
    | curl -4 -fsS -m 15 --retry 3 -o /dev/null -K - -H 'Content-Type: application/json' --data-binary @"$payload" "$BREVO_URL" \
    || status=$?
  rm -f "$payload"
  return "$status"
}

announce() {
  rm -f "$ANNOUNCED" "$ANNOUNCE_FAILED"
  if ! required; then log "Aucun redémarrage nécessaire, rien à annoncer."; return; fi
  local target
  target=$(date -u -d tomorrow +%F)
  if ! send_email "$target"; then
    touch "$ANNOUNCE_FAILED"
    give_up "l'email d'annonce n'est pas parti : le serveur ne redémarrera pas."
  fi
  echo "$target" > "$ANNOUNCED"
  log "Redémarrage du $target à 5 h UTC annoncé par email ($(reasons))."
}

# ---------- redémarrage ----------

unit_running() { # une tâche `oneshot` en cours est « activating »
  local unit="$1" state
  state=$(systemctl show -p ActiveState --value "$unit") || return 1
  [[ "$state" == activating || "$state" == active ]]
}

blocker() { # affiche ce qui interdit de redémarrer maintenant, rien si la voie est libre
  local unit fresh
  for unit in inseconds-backup.service inseconds-backup-verify.service apt-daily-upgrade.service; do
    if unit_running "$unit"; then echo "$unit est en cours"; return; fi
  done
  if pgrep -x 'apt|apt-get|aptitude|dpkg' > /dev/null; then echo "une installation de paquets est en cours"; return; fi
  # Gardé jusqu'à l'arrêt : un déploiement ou une copie qui commencerait maintenant attend, puis échoue proprement.
  if ! flock -n 8; then echo "un déploiement ou une copie de la base est en cours"; return; fi
  # La sauvegarde et son contrôle de la nuit, réussis tous les deux : dernier passage de chacun.
  fresh=$(prod_query "SELECT count(*) FROM (SELECT DISTINCT ON (kind) outcome, finished_at FROM infra.backup_runs
    WHERE kind IN ('backup', 'verify') ORDER BY kind, finished_at DESC) last
    WHERE outcome = 'ok' AND finished_at > now() - interval '6 hours'") || fresh=""
  if [[ "$fresh" != 2 ]]; then echo "la sauvegarde de la nuit ou son contrôle n'a pas réussi"; fi
}

postpone() { # postpone <raison> : le redémarrage attend la prochaine annonce ; alerte s'il attend depuis trop longtemps
  local reason="$1" count=0
  if [[ -f "$POSTPONED" ]]; then count=$(< "$POSTPONED"); fi
  count=$((count + 1))
  echo "$count" > "$POSTPONED"
  rm -f "$ANNOUNCED"
  if (( count >= MAX_POSTPONED )); then give_up "redémarrage repoussé $count fois de suite : $reason."; fi
  log "Redémarrage repoussé : $reason."
  signal ok "Redémarrage repoussé : $reason." || true
}

run() {
  if ! required; then
    rm -f "$ANNOUNCED" "$ANNOUNCE_FAILED" "$POSTPONED"
    log "Aucun redémarrage nécessaire."
    signal ok "Aucun redémarrage nécessaire." || true
    return
  fi
  if [[ -e "$ANNOUNCE_FAILED" ]]; then give_up "redémarrage nécessaire, mais l'email d'annonce n'est pas parti : rien n'est fait."; fi
  if [[ ! -f "$ANNOUNCED" || "$(< "$ANNOUNCED")" != "$(date -u +%F)" ]]; then postpone "il n'a pas été annoncé la veille"; return; fi
  local reason
  exec 8>> "$LOCK_FILE"
  reason=$(blocker)
  if [[ -n "$reason" ]]; then postpone "$reason"; return; fi
  # Sans healthchecks.io, personne ne saurait que le serveur ne s'est pas rallumé. La réussite avant `/start` remet au vert un
  # contrôle déjà en alerte : healthchecks.io ne prévient qu'au passage au rouge, une panne au retour resterait muette.
  if [[ -z "$HEALTHCHECKS_PING_KEY" ]] || ! signal ok "Redémarrage imminent." || ! signal start "Redémarrage ($(reasons))."; then
    postpone "healthchecks.io ne répond pas ou n'est pas configuré"
    return
  fi
  echo "$(date -u +%s) $(< "$BOOT_ID_FILE")" > "$REBOOTING"
  rm -f "$ANNOUNCED"
  sync
  log "Redémarrage ($(reasons))."
  if ! sudo -n systemctl reboot; then
    rm -f "$REBOOTING"
    give_up "la commande de redémarrage a échoué."
  fi
}

# ---------- au retour ----------

answers() { # answers <adresse>
  local url="$1"
  curl -fsS -m 10 -o /dev/null "$url" 2> /dev/null
}

filtered() { # le filtre Cloudflare (deploy/caddy/cloudflare-only.sh) est en place, en IPv4 et en IPv6
  local cmd rules
  for cmd in iptables ip6tables; do
    rules=$(sudo -n "$cmd" -w -S DOCKER-USER 2> /dev/null) || return 1
    [[ "$rules" == *"-j CF-ONLY"* ]] || return 1
  done
}

missing_parts() { # ce qui ne répond pas en prod, séparé par des virgules
  local missing=()
  answers "$SITE_URL" || missing+=("le site")
  answers "$API_URL" || missing+=("l'API")
  [[ "$(prod_query 'SELECT 1' 2> /dev/null || true)" == 1 ]] || missing+=("la base")
  filtered || missing+=("le pare-feu Cloudflare")
  local IFS=,
  printf '%s' "${missing[*]}" | sed 's/,/, /g'
}

after_boot() {
  [[ -f "$REBOOTING" ]] || { log "Démarrage sans redémarrage automatique en cours, rien à vérifier."; return; }
  local started boot_id deadline missing seconds now
  read -r started boot_id < "$REBOOTING"
  if [[ "$boot_id" == "$(< "$BOOT_ID_FILE")" ]]; then log "Le serveur n'a pas encore redémarré."; return; fi
  rm -f "$REBOOTING" "$POSTPONED"
  deadline=$((started + BOOT_TIMEOUT))
  now=$(date -u +%s)
  if (( deadline < now + BOOT_MIN )); then deadline=$((now + BOOT_MIN)); fi
  while true; do
    missing=$(missing_parts)
    now=$(date -u +%s)
    if [[ -z "$missing" ]] || (( now >= deadline )); then break; fi
    log "Pas encore de réponse : $missing."
    sleep "$RETRY_SECONDS"
  done
  seconds=$((now - started))
  if [[ -n "$missing" ]]; then give_up "serveur redémarré, mais ne répond pas après $seconds s : $missing."; fi
  log "Tout est revenu en $seconds s (noyau $(uname -r))."
  signal ok "Redémarré, tout est revenu en $seconds s (noyau $(uname -r))." || true
  # Le staging n'alerte jamais : une ligne dans le journal suffit.
  answers "$STAGING_API_URL" || log "L'API du staging ne répond pas (aucune alerte)."
}

require_prod
mkdir -p "$STATE_DIR"
case "${1:-}" in
  announce) announce ;;
  run) run ;;
  after-boot) after_boot ;;
  *) fail "commande attendue : announce, run ou after-boot" ;;
esac
