#!/usr/bin/env bash
set -euo pipefail

PROJECT_REF="gzjyfandcewujfepuvfe"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v supabase >/dev/null 2>&1; then
  echo "Supabase CLI no encontrada. Instalando con Homebrew..."
  if command -v brew >/dev/null 2>&1; then
    brew install supabase/tap/supabase
  else
    echo "Instala Supabase CLI manualmente: https://supabase.com/docs/guides/cli"
    exit 1
  fi
fi

if [[ ! -f ".env" ]]; then
  echo "Falta el archivo .env en $ROOT_DIR"
  exit 1
fi

get_env_val() {
  local key="$1"
  grep -E "^${key}=" .env 2>/dev/null | tail -n 1 | cut -d'=' -f2- | tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' || true
}

echo "1/3 Comprobando sesión de Supabase CLI..."
if ! supabase projects list >/dev/null 2>&1; then
  supabase login
fi

echo "2/3 Configurando secretos de Edge Functions desde .env en ${PROJECT_REF}..."
SECRETS_ARGS=()
for KEY in GEMINI_API_KEY GOOGLE_CAL_WEBHOOK_URL GOOGLE_CAL_WEBHOOK_SECRET APPLE_HEALTH_SECRET STRAVA_CLIENT_ID STRAVA_CLIENT_SECRET STRAVA_REFRESH_TOKEN INTERVALS_API_KEY INTERVALS_ATHLETE_ID APIFY_API_TOKEN; do
  VAL="$(get_env_val "$KEY" || true)"
  if [[ -n "$VAL" && "$VAL" != tu_* ]]; then
    SECRETS_ARGS+=("${KEY}=${VAL}")
  fi
done

if [[ ${#SECRETS_ARGS[@]} -gt 0 ]]; then
  supabase secrets set --yes --project-ref "$PROJECT_REF" "${SECRETS_ARGS[@]}"
fi

echo "3/3 Desplegando Edge Functions (ingest-voice y sync-apple-health)..."
supabase functions deploy ingest-voice --yes --project-ref "$PROJECT_REF"
supabase functions deploy sync-apple-health --yes --project-ref "$PROJECT_REF"

echo "Listo. Edge Functions v2.1 desplegadas en ${PROJECT_REF}."
