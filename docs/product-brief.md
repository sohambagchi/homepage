## Product Brief

### Goal

Build an always-on homepage for a 23 inch 1080p landscape secondary monitor running on a Linux mini PC in a browser/kiosk-style setup.

The homepage should feel like an ambient gallery wall first, with useful daily information available at a glance.

### Confirmed Priorities

- Primary use: ambient display
- Visual direction: gallery wall
- Runtime: Linux + browser on a mini PC
- Interaction: mostly passive, with manual refresh/reload and optional keyboard shortcuts
- Locale: America/Denver, `MM-DD-YYYY`, 24 hour clock
- Weather location: Salt Lake City, Utah
- Privacy level: office/public-ish, but content may show titles because nothing sensitive should be displayed
- Maintenance bias: low maintenance over maximum feature depth

### Desired V1 Modules

- Artwork of the day
- Clock and date
- Weather with current conditions and today's forecast
- Today's Google Calendar agenda from the primary calendar
- Read-only Google Tasks from the default task list
- Spotify now playing

### Content Behavior

- Artwork should dominate the layout
- Show one featured artwork per day
- Include artwork metadata when available: title, artist, year, source
- Calendar should focus on today and include event titles
- Tasks should be read-only in v1
- Spotify should show current track state only, not playback controls

### Operational Requirements

- Graceful placeholder states when external APIs fail
- Local disk caching for artwork and recent API responses
- Configuration through config files and environment variables
- Containerized app deployment via `docker compose`
- Persistent storage for cache and OAuth/token data
- Prefer sources and architecture that remain reliable in a 24/7 unattended setup

### Three Viable Product Directions

### Concept A: Quiet Museum

Artwork fills most of the screen. Time, weather, agenda, tasks, and Spotify sit in restrained side or lower bands. This is the strongest fit for the stated ambient-display goal.

Strengths:

- Best visual payoff on an always-on monitor
- Least dashboard-like and least visually noisy
- Easy to keep calm and readable all day

Tradeoffs:

- Calendar and tasks become intentionally secondary
- Less suitable if you later want richer interaction

### Concept B: Daily Salon

Artwork remains large, but the screen is split into an editorial layout: a dominant art panel, a day agenda column, and a small live-status strip for weather and Spotify.

Strengths:

- Better balance between art and utility
- Good use of a 1080p landscape display
- Easy to scan from a distance

Tradeoffs:

- More layout tuning needed to avoid looking like a generic dashboard
- Slightly denser than a pure ambient design

### Concept C: Living Dashboard

Art is still present, but information modules are more equal in visual weight. The page behaves more like a personal operations board with a strong aesthetic layer.

Strengths:

- Most useful for daily planning
- Simplest if you later want deeper widgets or controls

Tradeoffs:

- Weakest fit for the current ambient-first goal
- Highest risk of visual clutter on a screen that stays on all day

### Recommended V1 Direction

Recommend Concept B: Daily Salon.

Reasoning:

- It keeps the artwork dominant, which matches the gallery-wall goal.
- It still gives enough space for today's calendar, tasks, and Spotify without compressing them into unreadable utility chips.
- It is easier to evolve later toward either a calmer museum layout or a richer dashboard layout.

### V1 Non-Goals

- Full task editing
- Spotify playback controls
- Multi-calendar or multi-task-list aggregation
- Mobile-first responsive complexity beyond reasonable support
- Heavy animation or constant motion
- Public touchscreen workflow

### Success Criteria

- The page is attractive enough to leave up all day
- The artwork feels intentional, not like a wallpaper randomizer
- Time, weather, today's agenda, and current track are readable from a desk distance
- External service failures do not break the screen or cause major layout shifts
- Setup is simple enough to keep running unattended on a Linux mini PC
