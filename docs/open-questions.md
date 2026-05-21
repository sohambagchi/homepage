## Open Questions

These are not blockers for brainstorming, but they should be settled before or during implementation.

### Product

- Should event locations be shown in the agenda, or only titles and times?
- Should completed tasks be hidden entirely, or shown in a muted state?
- Should the homepage support a manual "privacy mode" shortcut that temporarily hides titles?
- Should artwork metadata always remain visible, or fade until interaction?

### Design

- How editorial versus minimal should the typography be?
- Should the artwork be edge-to-edge cropped, letterboxed, or intelligently fitted per image?
- Should the layout stay fixed, or slightly recompose at different times of day?

### Technical

- Which weather API should be used for the best reliability-to-complexity ratio?
- Which exact art providers should be enabled in v1?
- Should OAuth tokens live in local files, a lightweight local database, or another storage layer?
- Should the server render all data in one request, or stream or hydrate some modules independently?
- Should the app bind only to `localhost` by default, or also listen on the LAN/Tailscale interface?

### Operations

- Should container logs be retained only through Docker logs, or also written to a mounted file location?
- Should `docker compose` be launched directly by `systemd` on boot, or through another host startup path?
- How should logs be retained and rotated on a machine intended to stay on continuously?
