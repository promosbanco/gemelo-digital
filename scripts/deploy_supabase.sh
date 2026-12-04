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
  grep -E "^${key}=" .env | tail -n 1 | cut -d'=' -f2- | tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'
}

echo "1/4 Comprobando sesión de Supabase CLI..."
if ! supabase projects list >/dev/null 2>&1; then
  supabase login
fi

echo "2/4 Enlazando proyecto ${PROJECT_REF}..."
supabase link --project-ref "$PROJECT_REF"

echo "3/4 Configurando secretos de Edge Functions desde .env..."
SECRETS_ARGS=()
for KEY in GEMINI_API_KEY GOOGLE_CAL_WEBHOOK_URL GOOGLE_CAL_WEBHOOK_SECRET APPLE_HEALTH_SECRET; do
  VAL="$(get_env_val "$KEY")"
  if [[ -n "$VAL" && "$VAL" != tu_* ]]; then
    SECRETS_ARGS+=("${KEY}=${VAL}")
  fi
done

if [[ ${#SECRETS_ARGS[@]} -gt 0 ]]; then
  supabase secrets set "${SECRETS_ARGS[@]}"
fi

echo "4/4 Desplegando Edge Functions (ingest-voice y sync-apple-health)..."
supabase functions deploy ingest-voice
supabase functions deploy sync-apple-health

echo "Listo. Edge Functions v2.1 desplegadas en ${PROJECT_REF}."
