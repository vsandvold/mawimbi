---
name: maintenance
description: Scheduled upkeep of the app, next to /harness-audit, which keeps the knowledge true - "health" reads the results of the daily check of the live site and of the tests on master, and looks into failures, "dependencies" updates packages in one pull request, "code" looks for dead code, silent fallbacks and worse measurements. Use when a schedule or a person asks for one of them.
argument-hint: health | dependencies | code
---

# Maintenance

Each mode finds what no pull request can show, because the cause lies outside of the code or builds up over many changes. Run only the mode that was asked for.

## In every mode

- Work on current `master`. Run `bash scripts/ensure-deps.sh` first. Compare with CI before blaming the code: the environment may have another Node version (`kb/environment.md`).
- **One open pull request per mode.** Look for one first (`gh api "repos/vsandvold/mawimbi/pulls?state=open&per_page=100"`). If the last run's is still open, merge `master` into its branch and continue there. Five audits once lay unmerged next to each other, each finding the same again (#613).
- **One issue per finding.** Search the open issues before filing. If it is there, add only what is new. At most three new issues a run, the worst first, each with evidence (file and line, or a measurement).
- Fix what is small and certain, with a failing test first if it is a bug. File the rest.
- Never skip a test, raise a limit or change a screenshot to get green.
- Do not run `eval:agent` against Claude. It costs about $1.80 of the $10 a month that the live agent shares.
- Report the outcome in a few sentences: what is wrong, what was done, what needs a person. Say what could not be checked. That is not the same as fine.

## health

GitHub runs the checks. This mode reads the results, finds out why something failed, and looks at what GitHub cannot see.

1. **Live site:** `gh api "repos/vsandvold/mawimbi/actions/workflows/live.yml/runs?per_page=10"`. It runs once a day (`live.yml`). No run for two days is a finding too: GitHub turns schedules off in a repository without activity for 60 days.
2. **`master`:** `gh api "repos/vsandvold/mawimbi/actions/workflows/ci.yml/runs?branch=master&event=push&per_page=50"`, back to the last check. The jobs `e2e (1)` to `e2e (4)` run the full suite after a merge, a quarter each. When merges follow each other quickly, runs in between are cancelled, which is fine as long as the latest one finished.
3. **Flaky tests:** CI tries a failed test again, so a run can pass and still name some. Search the logs of the latest four `e2e` jobs for "flaky" (`gh api repos/vsandvold/mawimbi/actions/jobs/{job_id}/logs`). File one that more than one run names.
4. **This environment:** `ls /opt/pw-browsers` against the Chromium revision in `node_modules/playwright-core/browsers.json`. A difference breaks every e2e run here (`kb/environment.md`).

If something failed, repeat only that here, alone: `node scripts/check-live-site.mjs`, `node scripts/check-agent-live.mjs` (no request reaches Claude), or the test (`npm run test:e2e:list -- <file> --trace off`). If the live site fails now as well, report that first: people are affected. If results are missing, say so, and run the checks here instead. The full e2e suite takes about 20 minutes here, longer than one command may, so start it in the background and wait for it.

## dependencies

1. `npm audit` and `npm outdated`.
2. Read the versions that are held back in `kb/environment.md` ("versions held below latest") and test whether each reason still holds. Lift the hold if not.
3. Update everything else within its major version, in one pull request, together with what Dependabot has open. Give a major version a pull request of its own if it is small, else an issue.
4. Take special care where the app relies on how a library is built inside. The CLAUDE.md of the repository and those in `src/features/` say what to check: `tone` (`_nativeContext`, `UserMedia`), `signalsmith-stretch` (the worker, `check-pitch-build.mjs`), `@spotify/basic-pitch` (length), `@playwright/test` (pinned).
5. Verify: lint, types and unit tests, `npm run build` with `scripts/check-bundle-size.mjs`, `check-worklets.mjs`, `check-agent-build.mjs` and `check-pitch-build.mjs`. The pull request's CI runs the full e2e suite. If `@spotify/basic-pitch`, TensorFlow.js or `essentia.js` changed, also `npm run eval:notes`.
6. Check the outside versions that no package holds: Node in `.nvmrc`, `netlify.toml` and CI, the runner pin and actions in `ci.yml`, and whether the Claude models in `server/agentRequest.ts` and `evals/agent/` have a retirement date (Anthropic's model deprecations page). Changing the agent's model is a person's decision.

## code

1. **Dead code:** files, exports and CSS classes that only tests use. Look first at what recent specs replaced. Remove what is certain.
2. **Silent failure:** a fallback without a console message, a `catch` that hides, an IndexedDB write that nothing awaits, a background job that writes for a deleted track. The rules are in CLAUDE.md, "Design Principles" and "Non-Obvious Patterns", and in those of `project/` and `storage/`. Look at the code merged since the last run, and once at the whole of it.
3. **The same thing done twice:** above all where live sound and export must agree (`MixerService` and `renderMix`, `EffectsChain` and `renderTrackOffline`).
4. **Measurements,** one at a time: `npm run eval:notes`, and `node scripts/measure-memory.mjs` after a build, and the times that `e2e/edit-budget.spec.ts` attaches to its report (type `budget`; its limits are wide, so a slow drift does not fail it). Compare with the numbers in `kb/` and the last report. A clear step for the worse is a finding. Slow machines vary, so repeat before believing it.
5. **What waits for a person:** list the open QA and profiling issues with their age, and branches without an open pull request whose last commit is over a month old. Delete no branch without being told to. Put it in the report, not in new issues.
