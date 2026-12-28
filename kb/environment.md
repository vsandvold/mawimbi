# Environment

Observed incidents behind the remote-environment guidance in CLAUDE.md (the "If `tsc`/`vitest`/`playwright` suddenly fail with missing-package errors" block). The operational instructions live there; this file is the evidence, so future sessions can judge whether that guidance still holds — or retire it if the platform changes.

## 2026-12-28 — WebKit for the `@webkit` tests has to be installed, beside Chromium

The remote environment has only Chromium. Install WebKit into a directory of its own, so that `/opt/pw-browsers` stays as it is (about a minute):

```bash
PLAYWRIGHT_BROWSERS_PATH=/tmp/webkit npx playwright install webkit
npx playwright install-deps webkit
PLAYWRIGHT_BROWSERS_PATH=/tmp/webkit npm run test:e2e:webkit -- --workers 1
```

The variable names one place only, so set it for these commands and not for the shell. With three workers, some tests that measure sound fail because the machine is overloaded; with one they pass.

## 2026-12-27 — Node 26.13.1 can crash the dev server in the middle of a CI e2e run

- The `e2e` job failed with 124 of 200 tests on `ERR_CONNECTION_REFUSED` (PR #662). The cause stands once in the log, long before the list of failures: `[WebServer] abort: Lazy deopt after a fast API call with return value is unsupported`, in `Buffer.byteLength`, while Vite sent a 23 MB file. That is Node itself, not a test. Seen again on 2026-12-28 with Node 26.13.1 (PR #688, 154 of 268 tests). Playwright therefore starts Vite with `--no-turbo-fast-api-calls`. The crash could not be repeated on demand, so if it comes back, that flag is not the answer. Drop the flag once Node has fixed it.
- When all tests failed from one point on, the cause was in the log under `[WebServer]`.
- An agent's session cannot re-run the job: the request is answered with 403.

## 2026-12-26 — the project is on Node 26, the remote environment is not

`.nvmrc`, CI and Netlify use Node 26. The remote environment ships Node 22 (the default) and 24. Both can install and run the project, with an `engines` warning.

## 2026-12-26 — versions held below latest

A full dependency bump left these behind on purpose. Lift each hold when its reason is gone.

- `eslint` and `@eslint/js` stay on 9: `eslint-plugin-react` 7.37.5 does not allow ESLint 10.
- `typescript` stays on 6: `typescript-eslint` 8.77 requires `<6.1.0`.
- `jsdom` is `~31.2.0`: with 31.3.0, Vitest 5.1.2 cannot read a jsdom `Blob`, and every test that calls `URL.createObjectURL` fails.
- `@playwright/test` stays on `~1.63.0`: 1.66 expects Chromium revision 1260, and the environment has 1243.

## 2026-03 — @playwright/test must match the environment's cached Chromium

- Bumping `@playwright/test` 1.56→1.58 (PR #398) broke every e2e run with "Executable doesn't exist": the remote environment caches Chromium revision 1194 (the 1.56 build), while 1.58 expects revision 1208 and cannot download it. PR #416 downgraded and pinned `^1.56.1` (moved to `~1.63.0` on 2026-12-21, see below). A dependabot-style bump of `@playwright/test` alone will break e2e until the environment's cached browser moves — check the cached revision before accepting one.
- **2026-11-23: the pin now also constrains the CI runner OS.** GitHub's `ubuntu-latest` moved to Ubuntu 26.04, and `npx playwright install --with-deps chromium` on 1.56.1 fails there with "Playwright does not support chromium on ubuntu26.04-x64" — so every PR's e2e job went red before running a test (first seen on PR #612). The `e2e` job in `.github/workflows/ci.yml` is pinned to `ubuntu-24.04`. Unpinning it requires the same Playwright upgrade this entry blocks, so whoever moves the Playwright pin should move the runner pin with it — and check whether GitHub has retired the 24.04 image first.
- **2026-12-21: the environment's cached Chromium moved to revision 1243 (Playwright 1.63's build).** `/opt/pw-browsers` no longer holds 1194, so on the pinned 1.56.1 every local e2e run failed with "Executable doesn't exist at /opt/pw-browsers/chromium_headless_shell-1194/..." — the 2026-03 failure in reverse. The scheduled harness audit caught it by launching Chromium directly, not via a test failure. `@playwright/test` is now `~1.63.0` (tilde, so a minor bump can't drift past the cached revision unnoticed). Check the revision with `ls /opt/pw-browsers` against `node_modules/playwright-core/browsers.json`. The CI runner is still pinned to `ubuntu-24.04`; whether 1.63 installs on 26.04 is unverified, so lifting that pin is a separate change. With 1.63, the full e2e suite passed 113 of 117 tests in a parallel run that shared CPU with the unit suite. Three of the four failures passed when re-run alone. The fourth, `track-effects-preview.spec.ts:284` ("a second drag … still produces a live preview"), failed 5 of 9 isolated runs at line 304 (the second drag's preview never appears). The known flake in `kb/verification.md` passed 4/4 isolated runs, so this rate is new. No 1.56 baseline exists in this environment any more. On CI with the same version (1.63, ubuntu-24.04, PR #613), the test passed on its first attempt. The only flaky test there was the long-standing `audio.spec.ts` one, so this is sandbox load in the shared-worker race, not a Chromium regression. Use CI as the comparison point before treating a local failure of this test as a real one.
- **2026-12-25: the `track-effects-preview.spec.ts:284` failures above were not sandbox load.** They were an app bug that a slow machine hits more often (kb/verification.md, "Three load flakes").

## 2026-07-21 — `/code-review` is gated to explicit user invocation, not "unavailable"; `gh` binary exists but every call 403s

- Calling the Skill tool with `skill: "code-review"` returns "Skill code-review cannot be used with Skill tool due to disable-model-invocation" — the skill exists and works, but is deliberately configured so only a human typing `/code-review` themselves can trigger it, never the agent on its own initiative. An earlier session mis-stated this as `/code-review` being "unavailable for autonomous invocation in this environment" (`kb/decisions.md`, since corrected) — precise phrasing matters here, since "unavailable" reads as "doesn't exist," which could lead a future session to stop trying it at all rather than confirming the gate is still `disable-model-invocation` before treating it as gone.
- **Don't hand-roll a manual review as a substitute when the gate blocks the call.** An earlier version of this entry suggested a manual self-review pass as a stand-in; that's wrong — a self-review isn't the same check with a different name, and doing one invites treating the gap as closed. The correct response is to wait: ship the PR and let review happen once a human actually runs `/code-review` (`work-issue` step 7, `kb/decisions.md` 2026-07-22 entry).
- `gh` (the CLI binary) is installed and runs (`gh --version` succeeds), but every actual GitHub call 403s: `gh issue view`/`gh pr view` (GraphQL) return "only the pinned set of PR-review operations is served, use REST via `gh api`," and `gh api repos/...` (REST) in turn returns "GitHub access is not enabled for this session — an org admin must connect the Claude GitHub App." At the time this confirmed that the binary's presence didn't mean the session was authorized to use it. **Superseded (observed 2026-12-21):** in scheduled audit sessions, REST calls through `gh api` work. GraphQL porcelain (`gh pr`, `gh issue`) is still refused. Whether `gh` works depends on the session's GitHub connection, so try `gh api` before assuming it's blocked.

## 2026-07-19 — disk reclaimer wiped node_modules mid-session, repeatedly

- `node_modules` was deleted four times within a single active session — twice silently while the dev server kept running. Recovery via plain `npm ci` took minutes each time; cache-first recovery (`scripts/ensure-deps.sh`) took ~13s, because the npm cache survives the sweep. The script was validated against a live wipe, not a simulation. (PR #465.)
- One sweep silently killed 7 of 8 parallel background subagents mid-task — no error surfaced; their transcripts just stopped.
- During the same events, `df` reported "no space left" with low "Used": "Avail" tracks a fixed per-session write allowance (~28G), not the 252G volume, and deleting files immediately frees writable space.
