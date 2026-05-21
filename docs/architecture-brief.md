## Architecture Brief

### Recommended V1 Stack

- Frontend: Next.js
- Runtime: Docker container managed by `docker compose`
- Styling: CSS modules or plain CSS with a small custom design system
- Data fetching: server-side routes that talk to external APIs
- Caching: file-based local cache on disk
- Secrets/config: environment variables plus a checked-in local config template

### Why This Stack

- Next.js is a pragmatic middle ground between a static site and a heavy SPA.
- Server routes make Google and Spotify OAuth token handling much easier than a browser-only app.
- Running the app in Docker keeps the runtime reproducible and updates simpler.
- The app can still be deployed locally on the Linux mini PC for low operational complexity.
- It leaves room for image optimization, cached fetches, and future admin pages without changing the foundation.

### High-Level System Shape

1. Browser loads a single homepage route.
2. The server gathers normalized data for art, weather, calendar, tasks, and Spotify.
3. Each source uses a small adapter with its own fetch, transform, and cache policy.
4. The UI renders stable modules with placeholders when a source is unavailable.

### External Integrations

#### Artwork

Recommended approach:

- Support multiple providers behind a single art-source adapter.
- Start with a small provider set chosen for stable APIs and strong image availability.
- Persist the chosen artwork for the current local day so the piece does not change unexpectedly.

Suggested initial providers:

- The Met Collection API
- Art Institute of Chicago API
- Rijksmuseum API if key access and rate limits are acceptable

Selection strategy:

- Fetch candidate artworks
- Reject entries missing a usable landscape-friendly image or core metadata
- Score for image quality and metadata completeness
- Cache the selected piece for the day

#### Google Calendar

- OAuth-based access to the primary Google Calendar
- Read only today's events
- Normalize to start time, end time, title, all-day flag, and location if later needed

#### Google Tasks

- OAuth-based access to the default Google Tasks list
- Read-only in v1
- Normalize to title, due date, status, and position

#### Spotify

- OAuth-based access to current playback state
- Show track, artist, album, album art, and playback state
- If nothing is playing, show a stable idle state rather than an error

#### Weather

- Manual fixed location: Salt Lake City, Utah
- Current conditions plus today's forecast
- Use a simple weather provider with predictable quotas and straightforward response shapes

### Rendering Model

Recommended model:

- Server-render the initial page with cached or fresh data
- Refresh data on an interval in the background
- Keep intervals modest to reduce API churn and maintenance burden

Suggested refresh cadence:

- Clock: client-side every minute
- Weather: every 15 to 30 minutes
- Calendar/tasks: every 5 to 10 minutes
- Spotify: every 15 to 30 seconds while page is open
- Artwork: once per local day

### Caching Strategy

Use a small file-based cache directory on local disk.

Cache classes:

- Daily cache: artwork of the day
- Short-lived cache: weather, calendar, tasks, Spotify
- Token storage: encrypted or minimally permissioned local storage, depending on implementation

Desired behavior:

- Serve last good cached data when upstream is temporarily unavailable
- Track freshness timestamps per source
- Distinguish between stale data and missing data in the UI

### Configuration Model

Recommended split:

- Environment variables for secrets and OAuth credentials
- A local config file for non-secret display preferences
- Docker volumes for persisted runtime state

Example config categories:

- Locale and timezone
- Weather location
- Enabled modules
- Art provider priority order
- Refresh intervals
- Keyboard shortcuts

### Kiosk Deployment Shape

Recommended default:

- Run the app locally on the Linux mini PC with `docker compose`
- Mount persistent volumes for cache and OAuth/token state
- Start Docker and the compose app at boot
- Launch Chromium on the host OS in fullscreen or kiosk mode to the app URL

Why:

- Reproducible runtime and simpler dependency management
- Easy restarts and updates through `docker compose`
- Keeps browser/display concerns outside the container, which is more reliable for kiosk use
- Better resilience if the local network is unstable but internet later recovers
- Easier to reason about logs, cache, and auth state in one place

Recommended network shape:

- Default to binding the app locally on the mini PC for the kiosk browser
- Optionally expose it to the local network or Tailscale if remote access is useful for debugging or administration

Not recommended for v1:

- Running the fullscreen kiosk browser inside Docker
- Containerizing GPU/display management unless there is a strong operational reason

### Container Persistence

Recommended persistent mounts:

- Cache directory for artwork and recent API responses
- Data directory for OAuth/token state
- Optional logs directory if file logs are kept outside container stdout

Container expectations:

- The container should be replaceable without losing cache or auth state
- All secret configuration should enter through environment variables or mounted secret files
- Compose should define restart behavior suitable for an unattended machine

### Burn-In and Always-On Considerations

The monitor is LCD, not OLED, so burn-in risk is lower, but static layouts still benefit from slight motion discipline.

Recommended safeguards:

- Avoid tiny permanently bright UI elements
- Allow subtle daily or hourly layout variation in non-critical decorative regions
- Use restrained contrast in side panels
- Avoid unnecessary animations

### Risks

- OAuth refresh-token handling is the highest setup complexity in v1
- Some art providers may have inconsistent image dimensions or metadata quality
- Spotify polling can produce noisy idle states if account/device behavior changes
- Browser kiosk recovery on Linux should be tested after reboots and network interruptions
- Volume permissions and token persistence need to be tested carefully in the containerized setup

### Recommended V1 Scope Boundary

Keep the implementation centered on a single polished homepage with robust data adapters and cache behavior. Do not spend v1 effort on an in-app admin UI unless setup friction becomes unacceptable during implementation.
