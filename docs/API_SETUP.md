# API Setup

This project currently expects these secrets in `.env`:

```dotenv
HOMEPAGE_PUBLIC_ORIGIN=http://127.0.0.1:3000
SESSION_SECRET=replace-me
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
```

`Calendar` and `Tasks` share the same Google OAuth app, so you only need one Google client ID and one Google client secret.

Google Calendar and Google Tasks are live in the app now. Spotify is still sample-backed.

## Google Calendar And Google Tasks

You do not need separate API keys for Calendar and Tasks. You need a Google OAuth 2.0 client with both APIs enabled.

The app uses these routes:

- Connect route: `/api/google/connect`
- OAuth callback route: `/api/google/callback`

For local development, the default callback URL is:

- `http://localhost:3000/api/google/callback`

### 1. Create or choose a Google Cloud project

1. Open `https://console.cloud.google.com/`.
2. Create a new project or select an existing one for this dashboard.

### 2. Enable the required APIs

In that project, enable:

- `Google Calendar API`
- `Google Tasks API`

Use `APIs & Services` -> `Library` to enable each one.

### 3. Configure the OAuth consent screen

1. Open `APIs & Services` -> `OAuth consent screen`.
2. Choose `External` unless this will stay inside a Google Workspace org that supports `Internal`.
3. Fill in the app name and contact email.
4. Add yourself as a test user if the app is not published.

Required scopes for the current integration:

- `https://www.googleapis.com/auth/calendar.readonly`
- `https://www.googleapis.com/auth/tasks.readonly`

### 4. Create OAuth client credentials

1. Open `APIs & Services` -> `Credentials`.
2. Click `Create Credentials` -> `OAuth client ID`.
3. Choose `Web application`.
4. Name it something like `homepage-dashboard-local`.
5. Add this authorized redirect URI for local development:

   - `http://localhost:3000/api/google/callback`

6. If you access the app from another exact origin in your environment, add that exact origin with the same callback path as an additional redirect URI.

The redirect URI must exactly match the app origin and callback path used by the browser. `localhost`, a LAN IP, HTTPS, and trailing slash differences are all treated as different values by Google.

### 5. Copy values into `.env`

Set:

- `GOOGLE_CLIENT_ID` to the OAuth client ID
- `GOOGLE_CLIENT_SECRET` to the OAuth client secret

Set `HOMEPAGE_PUBLIC_ORIGIN` to the exact browser-facing base URL for the app. For local development, use:

- `http://localhost:3000`

This must match the origin you added in Google Cloud. Do not use `0.0.0.0` here.

The Google token itself is not stored in `.env`. After authorization, the app writes it to:

- `${HOMEPAGE_DATA_DIR}/google/oauth-token.json`

That file must persist across restarts if you want the dashboard to keep refreshing Calendar and Tasks without reconnecting.

### 6. Optional task-list configuration

Google Calendar always reads the primary calendar.

Google Tasks reads one list using this rule:

1. If `googleTasksListTitle` is set in `config/homepage.config.json`, the app looks for an exact title match after trimming outer whitespace.
2. If no title is configured, the app falls back to the first task list returned by Google.
3. If the configured title matches multiple task lists, the app fails with a clear error instead of guessing.

Example config:

```json
{
  "googleTasksListTitle": "My Tasks"
}
```

### 7. Complete the browser authorization once

After `.env` is set and the app is running:

1. Open `http://localhost:3000/api/google/connect`.
2. Sign in to the Google account that owns the calendar and task list you want to display.
3. Approve the requested read-only Calendar and Tasks access.
4. Wait for the app to redirect back to `/`.

After that, the dashboard will refresh Calendar and Tasks from the stored token automatically.

### 8. Current dashboard behavior

- Calendar shows today's events from the primary calendar.
- Event locations are shown when Google provides them.
- Tasks show only open top-level tasks.
- Completed tasks are hidden.
- Subtasks are hidden.
- Open tasks preserve Google API order.
- Due dates render as relative labels such as `Due today`, `Due tomorrow`, `Overdue`, or `Due May 3`.
- The dashboard renders up to 6 events and 6 tasks and shows a hidden-count note when more exist.

## Spotify

Spotify also uses OAuth rather than a standalone API key for this integration.

The app uses these routes:

- Connect route: `/api/spotify/connect`
- OAuth callback route: `/api/spotify/callback`

For local development, the default callback URL is:

- `http://127.0.0.1:3000/api/spotify/callback`

### 1. Create a Spotify developer app

1. Open `https://developer.spotify.com/dashboard`.
2. Sign in with the Spotify account that should own the app.
3. Click `Create app`.
4. Enter an app name and description.
5. Accept the developer terms.

### 2. Add redirect URIs

In the app settings, add this redirect URI for local development:

- `http://127.0.0.1:3000/api/spotify/callback`

As with Google, the redirect URI must exactly match the application callback URL.

Spotify does not allow `localhost` redirect URIs. Use an explicit loopback IP such as `127.0.0.1` instead.

### 3. Copy values into `.env`

From the Spotify app settings, set:

- `SPOTIFY_CLIENT_ID` to the app client ID
- `SPOTIFY_CLIENT_SECRET` to the app client secret

Required scope for the current implementation:

- `user-read-currently-playing`

Set `HOMEPAGE_PUBLIC_ORIGIN` to the exact browser-facing base URL for the app, and make sure that exact origin is reflected in the callback URL configured in Spotify. For local development, use `http://127.0.0.1:3000`.

The Spotify token itself is not stored in `.env`. After authorization, the app writes it to:

- `${HOMEPAGE_DATA_DIR}/spotify/oauth-token.json`

That file must persist across restarts if you want the dashboard to keep refreshing Spotify without reconnecting.

### 4. Complete the browser authorization once

After `.env` is set and the app is running:

1. Open `http://127.0.0.1:3000/api/spotify/connect`.
2. Sign in to the Spotify account whose now-playing state you want to show.
3. Approve the requested access.
4. Wait for the app to redirect back to `/`.

### 5. Current dashboard behavior

- The Spotify panel shows the currently playing track when Spotify reports one.
- If nothing is actively playing, the panel shows an idle connected state instead of sample data.
- If authorization is missing or revoked, the panel shows a reconnect prompt.

## Session Secret

`SESSION_SECRET` is not a provider API key, but it is required for any future OAuth/session flow.

Generate a long random value, for example:

```bash
openssl rand -base64 32
```

## Notes

- Keep `.env` out of version control.
- Keep Google and Spotify credentials in the same environment where the server runs.
- Persist `HOMEPAGE_DATA_DIR` so the Google and Spotify tokens survive container recreation and reboots.
- If Google access is revoked or expires, revisit `/api/google/connect` to authorize again.
- If Spotify access is revoked or expires, revisit `/api/spotify/connect` to authorize again.
