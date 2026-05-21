# Homepage Dashboard

Ambient editorial dashboard for a 23 inch 1080p landscape monitor in a browser or kiosk setup.

## Implemented V1

- Editorial Salon layout with adaptive day and night themes
- Live weather from Open-Meteo for Salt Lake City
- Live artwork of the day with Met and Art Institute of Chicago provider support
- Live Google Calendar agenda from the primary calendar via OAuth
- Live Google Tasks from a configured list title or first available list via OAuth
- File-backed caching for weather, artwork metadata, and proxied artwork images
- File-backed Google OAuth token storage under the runtime data directory
- Sample Spotify section while Spotify OAuth integration is still pending
- Privacy mode enabled by default with `Shift+P`
- Browser reload shortcut with `Shift+R`
- Docker Compose and `systemd` deployment scaffolding

## Local Development

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env`.
3. Copy `config/homepage.config.example.json` to `config/homepage.config.json` if you want local overrides.
4. Run `npm run dev`.
5. Open `http://localhost:3000`.

The app will create runtime cache directories under `var/` by default.

## Configuration

- Secrets and runtime paths live in `.env`
- Non-secret display configuration lives in `config/homepage.config.json`
- Persistent runtime state lives in `var/cache` and `var/data`

## Docker Compose

1. Create `.env`.
2. Optionally create `config/homepage.config.json`.
3. Start the stack with `docker compose up -d --build`.

The compose file exposes port `3000` on all interfaces and persists cache/data directories with bind mounts.

## Kiosk Boot

The recommended boot path is a host `systemd` unit that runs `docker compose` at boot. A starter unit file lives at `ops/systemd/homepage-dashboard.service`.

## Remaining Live Integrations

Spotify is still sample-backed in this pass. Google Calendar and Google Tasks now use the built-in OAuth flow documented in `docs/API_SETUP.md`.
