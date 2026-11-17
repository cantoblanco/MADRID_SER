# v0.4 — already arrived, start parking now

The original arrival scenario was not a destination-search problem. This release supplies a separate on-site workflow rather than sending an arrived driver back through pre-trip planning.

## Flow
- A prominent entry on the home screen works without choosing or searching any address: "Already here: find parking". It requests a fresh GPS fix and anchors an on-site trip there. A nearby chosen destination (within 800m) remains the eventual walking destination. If a restored destination is far away, explicitly re-anchor here and show a notice; existing Recents are retained.
- From a known on-site position, keep the main external-app cruise action at the top of the viewport, without requiring a scroll through destination preferences.
- Fixed parking search center / walking destination, changing vehicle origin: every round gets fresh position/heading. Keep 5–8 candidate target counts and existing directed-road optimizer.
- Exclude candidates within 60m of the current vehicle before preview and optimization. Also exclude road-snapped candidate points within 40m of the snapped departure; this avoids exporting the point already under the car as the first waypoint.
- Persist the IDs actually handed to external navigation (or used by web voice), not a subsequently reloaded preview. "This entire round had no space" reads those saved IDs, excludes them and their existing nearby same-street areas, takes a new GPS origin, and generates another round around the same parking center. IDs are only marked checked on that explicit whole-round action, not merely because they were exported.
- "Parked here" uses the latest vehicle location as approximate fallback and obtains a fresh GPS confirmation, not the first candidate street. Existing destination -> walking directions; a purely local on-site anchor is labeled as the search center, not an invented building address.
- GPS denial, poor accuracy, out-of-region and cancel-during-position-request are visible on the home screen too. Offer a normal external Maps search for nearby parking when browser location is unavailable. Never invent a local SER itinerary without a position.

## Verification
83 deterministic tests pass, including no-address startup, chosen nearby/far destination, exported-round persistence across remount, fresh-position continuation, actual-car parking save, location denial and request cancellation. Two new engine regressions cover origin=destination and current-point exclusion in the quick preview.

`scripts/smoke-onsite.mjs` checks real public OSRM / bundled Madrid data at a fixed public Alcalá coordinate: first round 6 points, 118.9 model seconds, nearest selected point 70.6m from departure; next round 6 points, 151.4 model seconds, zero candidate-ID overlap and nearest point 69.2m from new departure. Preview also excludes current-position points. These are fixed-coordinate road-model checks, not real device GPS or driving tests.

## Limits and recovery
Existing Maps mobile-browser waypoint limits, native-app handoff uncertainty and foreground-only web voice restrictions still apply. Static capacity is not live availability. Continuous turns/road restrictions still require field testing.

Pre-v0.4 main: `17dc2c8b1c7047ced89879c9d094ce2e5e4e9445`. Normal revert/redeploy for recovery, no force push. Saved old sessions normalize to planning mode; explicit on-site mode and the most recent exported round survive reload without retaining a stale GPS origin.
