## Setup Guide

This guide captures the intended v1 setup shape. Google Calendar, Google Tasks, and Spotify OAuth are now implemented.

### Target Environment

- Linux mini PC
- Browser-based fullscreen or kiosk display on the host OS
- 23 inch 1920x1080 landscape monitor
- Local timezone: America/Denver
- App runtime managed with `docker compose`

### Planned Configuration Inputs

#### Environment variables

- Google OAuth client ID and secret
- Spotify client ID and secret
- Session/auth secret
- Optional API keys for weather and art providers

#### Persistent volumes

- Cache directory for artwork and recent API responses
- Data directory for OAuth/token state
- Optional logs directory

#### Local config file

- Timezone and date format
- Weather location
- Enabled modules
- Art provider order
- Refresh intervals

### Planned Setup Flow

1. Install Docker and Docker Compose on the Linux mini PC.
2. Create the environment file with OAuth and provider secrets.
3. Create the local config file with display preferences.
4. Create or mount persistent directories for cache and OAuth/token state.
5. Start the app with `docker compose`.
6. Complete Google OAuth authorization.
7. Complete Spotify OAuth authorization.
8. Configure Chromium on the host OS to open the homepage at boot in fullscreen or kiosk mode.
9. Verify volume permissions and persistence across container restarts and reboots.

### Planned Runtime Behavior

- The homepage should boot into a stable layout even before all live data has refreshed.
- Cached data should fill gaps if upstream APIs are temporarily unavailable.
- The page should support manual refresh and at least minimal keyboard shortcuts.
- The container should restart automatically if the app exits unexpectedly.

### Planned Verification Checklist

- Docker and the app start automatically after reboot
- Browser returns to fullscreen/kiosk mode after reboot
- Persistent volumes survive container recreation
- Artwork remains stable for the current day
- Calendar and tasks refresh without user action
- Spotify state updates while music is playing
- Weather updates on schedule
- Missing or expired auth produces graceful placeholders

### Planned Operational Notes

- Keep the browser session dedicated to this homepage
- Keep the kiosk browser on the host OS, not in Docker
- Use `docker compose` restart policies for app recovery
- Keep cache and logs on local disk with basic retention limits
- Expose the app only as broadly as needed: local-only by default, with LAN or Tailscale access as an optional convenience
