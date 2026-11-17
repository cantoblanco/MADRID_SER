# v0.3 — continuous parking cruise / Chinese default

## User requirements
At least five candidate points, navigation from the current position through all ordered points without returning to the page per stop. Default Chinese, Spanish optional and remembered. Supersedes v0.2's three-point/single-stop design.

## Algorithm and its limits
1. Keep actual municipal address points matching the selected zones and destination radius. Exclude checked areas and near-duplicate points; build a diverse pool of up to 14 points.
2. Request asymmetric driving times from OSRM, including the actual GPS/manual origin and heading when known. Reject candidate road snaps over 45m and an origin more than 100m away from its driving road.
3. Fixed start, free end, fixed cardinality (5, 6, 8) subset dynamic programming, O(2^n n^2). It jointly selects and orders points. The additive score balances total drive time, capped static parking-capacity reward, and final distance to the destination. Exact minimum for this discrete additive model/pool, not a global guarantee of best parking or a full road-segment coverage solver.
4. Validate up to four complete finalist sequences using real road geometry and maneuver steps; score time, budget excess and undirected retraced-edge ratio. Unlike v0.2, never delete stops below five to hide a detour. Preserve a full route and flag the budget if the requested count cannot fit. Explicitly report genuine insufficient/unreachable candidates.
5. Capacity is not probability or real-time occupancy. Road snapping does not adjudicate vehicle restrictions or legal curb access. External navigation independently recalculates.

## Navigation delivery
- Default 6 stops; controls allow 5/6/8. All stops go to Google Maps in the computed order, with the last one as destination and earlier ones as waypoints. Omit origin on the cruise export so the navigation app obtains the device's current location; manual origin remains available for planning and individual-point comparison.
- Google Maps official Maps URLs support up to 3 intermediate waypoints on mobile browsers, up to 9 otherwise. Five-plus-stop exports must use a capable Maps app. UI states the limit; it does not silently truncate. A URL/OSRM simulation is not evidence of a successful installed-app handoff on every phone. Google Maps may ask users to continue at stops; exact app behavior is not controlled here. Waze remains explicitly single-point only.
- Web continuous cruise is an alternative to per-stop confirmation: one geolocation watch, route-relative progress, upcoming maneuver speech in Chinese/Spanish, automatic intermediate-point traversal. Roundabout exits retain their numbers. Poor GPS and off-route states do not emit made-up turns. Route inputs are disabled while active.
- Web background/lock-screen GPS and speech are not guaranteed. UI requires foreground and screen-on, requests wake lock where supported, and explains limitations. Do not claim native navigation reliability without real device/road testing. Off-route recovery requests a safe stop before replanning.

## Localization
Default zh-CN regardless of browser locale; explicit Spanish choice persisted in `ser-language`. Main flows, errors, search metadata, parking filters, saved-place metadata and speech are localized. Spanish place/street names stay in their original form for address identification. Stored translated errors are reversible when switching language. Proper state values (`manual`, `gps`) are not translated.

## Verification / benchmark
Run `npm run typecheck`, `npm test`, `npm run build`. Tests include DP vs exhaustive enumeration, asymmetric nearest-neighbor trap, all 5/6/8 points retained in export, budgets, sparse points, localization and persistence, continuous GPS progression without intermediate taps, bad GPS/off-route/cleanup, and roundabout exits.

`node scripts/benchmark-cruise.mjs /tmp/cruise-benchmark.json` checks ten Madrid situations and compares sequence order against road-network nearest neighbor over the exact same selected six points. On the 2026-11-17 snapshot, seven normal comparable cases total 2408.3s vs 2864.1s baseline (15.9% lower model driving time). Individual repetitions may trade off against time; not all metrics improve in every case. The other cases were an off-road synthetic origin (explicit adjustment message), an over-budget complete route (six stops preserved), and no selected zones (no fabricated candidates). This is a road-model benchmark, not observed parking success or real traffic/road testing.

## References
- OSRM API: https://project-osrm.org/docs/v5.24.0/api/
- Google Maps official URL limits: https://developers.google.com/maps/documentation/urls/get-started
- Routing complexity and exact/heuristic scope: https://developers.google.com/optimization/routing/tsp

## Rollback
Pre-v0.3 production: `1c51a71b6ce80c3ab87678b495fd8448c6f1010c`. Revert release commit(s) normally and rebuild; no force push. Existing saved destinations/session/favorites are retained.
