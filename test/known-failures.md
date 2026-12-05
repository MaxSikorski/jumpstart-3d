# Cross-browser known failures

The cross-browser summary uses [the ledger](known-failures.json) to recognize repeat Firefox and WebKit failures. An entry matches the project, spec file, full describe and test title path, and the signature: the first line of the first reported error plus the line of test code that failed (so two assertions with the same message stay apart). A test that times out every night is recorded with `reason: timeout`; a crash never counts as known. Only NEW or CHANGED failures, a known failure that no longer runs, missing coverage or an unreadable ledger turn the summary red. A changed error, crash, or timeout still fails the summary. The summary lists clean passes for removal and skipped or absent tests for review.

To add an entry, copy the project, file, full title path, and stable first error line from a shard report. Use `expect-error` for a repeat failure. Add the reason, a tracking issue or review anchor, the date added, and `reviewed: null`. A `skip` entry records an existing skip and requires an expiry date. The ledger does not change which tests Playwright runs. CI asks for review after 30 days and flags expired skips. Set `reviewed` when you confirm an entry still applies, and remove it when the summary shows a clean pass.

## Seeded 2026-12-05

Entries came from two real runs on 2026-12-05: 22 of 24 reports of main's nightly 47541031229 and all 24 of cross-browser run 47556809963 (the newer run's signature wins). Firefox/WebKit failures are flaky from run to run, so an entry that passes once is not removed until it has passed a few times. The missing reports were `results-cross-firefox-single-4` and `results-cross-webkit-single-5`. Each entry below still needs review. The five timeout drafts are recorded with `reason: timeout`, so they count as KNOWN (not red); each still needs a look, and one seen only once may not repeat.

### single-firefox

- `importunits.spec.mjs` › keyboard focus on a note's button keeps it open; Escape or moving the focus away starts the countdown (Error: expect(locator).toBeVisible() failed)
- `tutorials.spec.mjs` › the walk reached every tutorial the app lists (Error: expect(received).toEqual(expected) // deep equality)
- `tutorials.spec.mjs` › walk every tutorial › b-t-gem (Error: b-t-gem: step 7 did not appear)
- `upstream3082.spec.mjs` › More opens Marble Run Maker, and Send to design puts the built run in a folder (TimeoutError: page.waitForFunction: Timeout exceeded.)

### single-webkit

- `sketch-solver.spec.mjs` › Hexagon: horizontal, equal, length 20, then a 120 degree angle, the bottom line first, the corner's line second (Error: closed: six corners)
- `sketch-solver.spec.mjs` › Hexagon: horizontal, equal, length 20, then a 120 degree angle, the corner's line first, the bottom line second (the order that broke) (Error: closed: six corners)
- `upstream3082.spec.mjs` › More opens Marble Run Maker, and Send to design puts the built run in a folder (TimeoutError: page.waitForFunction: Timeout exceeded.)

### site-firefox

- `helperpages.spec.mjs` › offline, after the service worker has installed, every helper still opens (Error: console or page errors)
- `importunits.spec.mjs` › keyboard focus on a note's button keeps it open; Escape or moving the focus away starts the countdown (Error: expect(locator).toBeVisible() failed)
- `sketch-solver.spec.mjs` › Hexagon: horizontal, equal, length 20, then a 120 degree angle, the bottom line first, the corner's line second (Error: closed: six corners)
- `sketch-solver.spec.mjs` › Hexagon: horizontal, equal, length 20, then a 120 degree angle, the corner's line first, the bottom line second (the order that broke) (Error: closed: six corners)
- `tutorials-walk.spec.mjs` › c5-slot-puzzle in simple: a ball cut into 100 mm slot-together ribs by Layerscape, the ball deleted (TimeoutError: page.waitForFunction: Timeout exceeded.)
- `tutorials.spec.mjs` › the walk reached every tutorial the app lists (Error: expect(received).toEqual(expected) // deep equality)
- `tutorials.spec.mjs` › walk every tutorial › b-t-measure (Error: b-t-measure: step 9 did not appear)
- `upstream3082.spec.mjs` › More opens Marble Run Maker, and Send to design puts the built run in a folder (TimeoutError: page.waitForFunction: Timeout exceeded.)

### site-webkit

- `sketch-solver.spec.mjs` › Hexagon: horizontal, equal, length 20, then a 120 degree angle, the bottom line first, the corner's line second (Error: closed: six corners)
- `sketch-solver.spec.mjs` › Hexagon: horizontal, equal, length 20, then a 120 degree angle, the corner's line first, the bottom line second (the order that broke) (Error: closed: six corners)
- `tutorials.spec.mjs` › the walk reached every tutorial the app lists (Error: expect(received).toEqual(expected) // deep equality)
- `tutorials.spec.mjs` › walk every tutorial › a-cabinet (Error: a-cabinet: step 7 did not appear)
- `tutorials.spec.mjs` › walk every tutorial › c3-pattern-tile (Error: c3-pattern-tile: step 6 did not appear)
- `upstream3082.spec.mjs` › More opens Marble Run Maker, and Send to design puts the built run in a folder (TimeoutError: page.waitForFunction: Timeout exceeded.)
