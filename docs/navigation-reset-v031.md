# v0.3.1 — reset controls and unconditional external handoff

User-reported blockers: no cancellation/restart; multi-stop and voice navigation cannot be clicked.

## Fix
- Add visible global Start over, Cancel destination and Reset this parking search actions. Full cancel clears trip destination, route, origin, timer, skipped/parked state and search query. Preserve favorites, recents, language and parking preferences. Remount must not resurrect the canceled destination.
- Abort in-flight route jobs immediately and invalidate pending GPS responses on reset. Unmounting continuous cruise releases its GPS watch and speech.
- External Google Maps multi-stop navigation requires only actual candidate points, not browser GPS, successful OSRM optimization, budget compliance, or completion of a pending route request.
- Keep an immediate candidate preview during full-road optimization. An expired budget remains advisory; it must not hide external navigation or permanently disable GPS refresh.
- Primary voice action is an ordinary, same-tab Google Maps navigation link with all candidate stops. HTTPS universal link delegates to installed app / browser per device. No asynchronous popup creation or web speech feature gate before handoff.
- Browser-internal voice is optional and always explains unavailable/unverified conditions, with a still-clickable external fallback. External navigation stops browser cruise where active.
- If internal route is not verified, label export as candidate order for external recalculation, not as an optimized route. Never fabricate a route or claim installed-phone app handoff from URL inspection.

## Verification
Typecheck, build and 74 tests pass, including no-GPS, route failure, over-budget, route-pending handoff clicks; complete six-point URL, device-current origin, same-tab links; cancel/remount persistence; reset with destination/favorites retained; late GPS/route response invalidation. Existing search/optimizer tests remain unchanged in behavior.

Pre-release baseline: 46eaea894823f61886ceb52b4d2ddb3711e04eb1. Recover through normal revert/redeploy; no force push. Mobile browser Maps limits and native-app installation behavior remain those documented in docs/cruise-v03.md.
