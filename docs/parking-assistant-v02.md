# Parking assistant v0.2 — trial release

## Product scope
Destination-first planning: search -> confirm destination -> nearby candidates without GPS -> start from current or manual position -> skip checked areas -> save parked point -> walking directions.

- Local SER street/house-number search with legacy CSV encoding detection; Photon POI search no longer sends unsupported `lang=es`.
- Exact local address results precede street-wide approximations. Address points are municipal approximations, not guaranteed building entrances. Remote failures, no results, and street-only matches are explicit.
- Dedicated destination and origin state, recent places, favorites and session recovery. Browser-local storage only. The one-day session TTL preserves checked areas, not a stale driving origin.
- Up to three real address-point candidates; zone filters affect selection. Directions use asymmetric road-network costs from the actual origin. Road snapping >45m is rejected. More than 18% repeated undirected road geometry triggers shortening the candidate sequence. Single necessary approach loops are not promised away.
- No traveling-salesman tour. Google Maps / Waze navigate to one approximate candidate, not a guaranteed free space or the exact internal polyline.
- Checked candidates suppress nearby (~90m) points of the same street. Updated GPS is requested after skipping; manual origin remains visibly manual.
- Search time budgets, paid-parking search fallback, saved parking point (fresh GPS where permitted) and walking directions.
- WebGL failure leaves destination search and candidate list usable; it does not blank the app. Radius is explicitly straight-line 400/800m, not verified 5/10-minute walking time.

## Verification
`npm run typecheck`, `npm test` and `npm run build` are required before deploy. The GitHub deploy workflow enforces typecheck and tests.

41 tests initially covered core routing/search, twenty local search cases plus decoding, and six user journeys (including unavailable WebGL, denied GPS, destination invalidation, skipped areas, persistence, and saved parking). Additional cases may be added during release verification; use the current test runner output as the final count.

Optional live checks: `node scripts/smoke-live.mjs /tmp/madrid-ser-live-smoke.json` (4 real POIs and 10 route/edge cases). No live service call is required for deterministic CI tests.

## Deliberate limits
This trial does not include real-time occupancy, a new commercial geocoder, legal eligibility adjudication, true walking isochrones, automatic turn-by-turn navigation, traffic-aware routing, or empirically measured parking-success improvement. Treat static capacity only as recorded capacity. Check the destination point and street signage; a routable road is not proof of legal parking/vehicle access. Public demo services may be unavailable; failures must remain visible.

## Recovery
The pre-release source commit is `e7e2ffe5a87e235be2305b537611a48c150850f5`. Revert the release commit(s) through a normal forward commit on main to rebuild the previous version. Do not force-push. Existing old app data is untouched; new state uses `ser-*-v2` browser keys.
