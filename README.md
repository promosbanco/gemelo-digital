# Sistema Personal Integral: Gemelo Digital + Web Pública Automatizada

Monorepo completo **0 €/mes** construido sobre capas gratuitas (Supabase, GitHub Actions, GitHub Pages, Gemini API Free Tier y Strava API).

- **`web-publica/`**: Generador en Python 3.13 que compila diariamente un único `dist/index.html` autocontenido con estética Microsoft Fluent UI a partir de `published_catalog`.
- **`app-pwa/`**: PWA privada instalable en iPhone (Safari -> Añadir a pantalla de inicio) con login único, entrada por voz/texto con Gemini y notificaciones Web Push nativas (VAPID).
- **`supabase/`**: Esquema PostgreSQL con RLS (`schema.sql` + `migration_v2.sql`) y Edge Functions en Deno (`ingest-voice`, `sync-apple-health`) usando Gemini 3.6 / 3 Flash.
- **`google-apps-script/`**: Webhook bidireccional `calendar_webhook.gs` (lectura + creación + edición + borrado en Google Calendar).
- **`jobs/`**: Automatizaciones periódicas en Python (`calendar_sync.py`, `reminders_and_briefing.py`, `price_radar.py`, `crypto_alerts.py`, `strava_coach.py` y `send_push.py`).

---

## 1. Crear proyecto en Supabase y ejecutar `supabase/schema.sql`

1. Entra en [Supabase](https://supabase.com/) y crea un proyecto nuevo en el plan gratuito (**Free**).
2. En **Project Settings -> API**, anota:
   - `Project URL` -> `SUPABASE_URL`
   - `anon` `public` key -> `SUPABASE_ANON_KEY`
   - `service_role` `secret` key -> `SUPABASE_SERVICE_ROLE_KEY` *(nunca la expongas en frontend)*
3. Ve a **SQL Editor -> New query**, pega el contenido completo de [`supabase/schema.sql`](supabase/schema.sql) y ejecútalo (**Run**).
   - Opcional: descomenta el bloque `-- SEED DATA` del final si quieres cargar ofertas y un plan de running de ejemplo.
4. Crea tu usuario único en **Authentication -> Users -> Add user -> Create new user** (email + contraseña) y desactiva el registro público en **Authentication -> Providers -> Email** (*Allow new users to sign up* = OFF, o desactiva signups en **User Signups**).

---

## 2. Generar claves VAPID en una línea de Python

Con `pywebpush` (o `cryptography`) instalado, ejecuta este comando exacto de una línea en tu terminal para generar el par `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` en formato Base64URL listo para `app.js` y `pywebpush`:

```bash
python3 -c "import base64; from cryptography.hazmat.primitives.asymmetric import ec; from cryptography.hazmat.primitives import serialization; k=ec.generate_private_key(ec.SECP256R1()); priv=k.private_numbers().private_value.to_bytes(32,'big'); pub=k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint); b64=lambda b: base64.urlsafe_b64encode(b).decode().rstrip('='); print('VAPID_PUBLIC_KEY=' + b64(pub)); print('VAPID_PRIVATE_KEY=' + b64(priv))"
```

Guarda ambas claves en un lugar seguro y define también `VAPID_CLAIMS_EMAIL=mailto:tu-email@ejemplo.com`.

---

## 3. Crear app gratuita en Strava API y obtener `STRAVA_REFRESH_TOKEN`

Para que `jobs/strava_coach.py` descargue tus carreras del Apple Watch sincronizadas con Strava:

1. Entra en [Strava API Settings](https://www.strava.com/settings/api) y crea una aplicación:
   - **Authorization Callback Domain**: `localhost`
2. Copia tu **Client ID** (`STRAVA_CLIENT_ID`) y **Client Secret** (`STRAVA_CLIENT_SECRET`).
3. Abre esta URL en tu navegador sustituyendo `TU_CLIENT_ID`:
   ```text
   https://www.strava.com/oauth/authorize?client_id=TU_CLIENT_ID&response_type=code&redirect_uri=http://localhost/exchange_token&approval_prompt=force&scope=activity:read_all
   ```
4. Acepta los permisos (`activity:read_all`). El navegador redirigirá a `http://localhost/exchange_token?state=&code=CODIGO_AQUI&scope=read,activity:read_all` (es normal que dé error de conexión en `localhost`). Copia el valor de `code=...`.
5. Intercambia ese `code` por tu `refresh_token` con `curl`:
   ```bash
   curl -X POST https://www.strava.com/oauth/token \
     -d client_id=TU_CLIENT_ID \
     -d client_secret=TU_CLIENT_SECRET \
     -d code=CODIGO_AQUI \
     -d grant_type=authorization_code
   ```
6. En el JSON de respuesta, copia el campo `"refresh_token"` -> ese es tu `STRAVA_REFRESH_TOKEN`.

---

## 4. Desplegar Edge Function `ingest-voice` y configurar `GEMINI_API_KEY`

1. Consigue una API Key gratuita en [Google AI Studio](https://aistudio.google.com/apikey) (`GEMINI_API_KEY`).
2. Instala la CLI de Supabase si aún no la tienes (`brew install supabase/tap/supabase`), inicia sesión y enlaza tu proyecto:
   ```bash
   supabase login
   supabase link --project-ref TU_PROJECT_REF
   ```
3. Configura el secreto `GEMINI_API_KEY` en Supabase (la plataforma inyecta automáticamente `SUPABASE_URL` y `SUPABASE_ANON_KEY`):
   ```bash
   supabase secrets set GEMINI_API_KEY=tu_gemini_api_key
   ```
4. Despliega en un comando con el script incluido (enlaza el proyecto, sube los secretos desde `.env` y despliega `ingest-voice` y `sync-apple-health`):
   ```bash
   bash scripts/deploy_supabase.sh
   ```
   *(O manualmente con `supabase functions deploy ingest-voice && supabase functions deploy sync-apple-health`).*

---

## 5. Configurar Secrets en GitHub y activar GitHub Pages

1. Edita el bloque `CONFIG` al inicio de [`app-pwa/app.js`](app-pwa/app.js) con tus valores reales:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `VAPID_PUBLIC_KEY`
2. Sube el repositorio a GitHub (puede ser un repositorio privado si usas GitHub Pro, o público para Pages gratis; en cualquier caso, la PWA exige login de Supabase Auth y nunca guarda secretos en el código cliente).
3. Ve a **Settings -> Secrets and variables -> Actions -> New repository secret** y añade:

| Secret | Usado por |
|---|---|
| `SUPABASE_URL` | `build-web`, `price_radar`, `crypto_alerts`, `strava_coach` |
| `SUPABASE_ANON_KEY` | `build-web` |
| `SUPABASE_SERVICE_ROLE_KEY` | `price_radar`, `crypto_alerts`, `strava_coach` (y fallback en `build-web`) |
| `GEMINI_API_KEY` | `strava_coach` (y en Supabase Secrets para `ingest-voice`) |
| `VAPID_PRIVATE_KEY` | `price_radar`, `crypto_alerts`, `strava_coach` |
| `VAPID_CLAIMS_EMAIL` | `price_radar`, `crypto_alerts`, `strava_coach` |
| `STRAVA_CLIENT_ID` | `strava_coach` |
| `STRAVA_CLIENT_SECRET` | `strava_coach` |
| `STRAVA_REFRESH_TOKEN` | `strava_coach` |

4. Activa GitHub Pages:
   - Ve a **Settings -> Pages -> Build and deployment -> Source** y elige **GitHub Actions**.
   - El workflow [`build-web.yml`](.github/workflows/build-web.yml) compila `web-publica/` en la raíz (`/`) y copia `app-pwa/` en la subruta `/app/` (por ejemplo `https://tu-usuario.github.io/tu-repo/app/`).
   - *(Opcional)* Si prefieres alojar `app-pwa/` en un repositorio separado o Cloudflare Pages, simplemente sube el contenido de la carpeta `app-pwa/` en raíz como sitio estático HTTPS.

---

## 6. Instalar la PWA en iPhone y activar Notificaciones Push

> Apple requiere **iOS 16.4 o superior** y que la PWA se abra desde el icono añadido a la Pantalla de Inicio para habilitar `Notification` y `PushManager`.

1. Abre **Safari** en tu iPhone y navega a la URL HTTPS de tu PWA (ej. `https://tu-usuario.github.io/tu-repo/app/`).
2. Pulsa el botón **Compartir** (cuadrado con flecha hacia arriba) y selecciona **Añadir a pantalla de inicio**.
3. Cierra Safari y abre la app **Gemelo Digital** desde el icono nuevo en tu pantalla de inicio.
4. Inicia sesión con tu usuario de Supabase Auth.
5. Pulsa **🔔 Activar Push** en la barra superior y acepta el permiso de notificaciones de iOS.
6. Comprueba que aparece el mensaje *«Notificaciones Push activadas correctamente»* y valida que existe una fila nueva en la tabla `push_subscriptions` de Supabase. Puedes probar una notificación inmediata ejecutando:
   ```bash
   python3 -m jobs.send_push --title "Prueba Gemelo" --body "Las notificaciones en iPhone funcionan."
   ```

---

## Prueba local rápida

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

# Compilar web pública en modo demostración sin credenciales
python3 web-publica/build.py --demo
```
