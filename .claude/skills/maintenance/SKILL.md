---
name: maintenance
description: Scheduled upkeep of the app, next to /harness-audit, which keeps the knowledge true - "health" checks the live site and runs the full test suite on master, "dependencies" updates packages in one pull request, "code" looks for dead code, silent fallbacks and worse measurements. Use when a schedule or a person asks for one of them.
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

1. `node scripts/check-live-site.mjs`: page, instrument models, lyrics model.
2. `node scripts/check-agent-live.mjs`: sign-in and limits of the agent's server. No request reaches Claude.
3. `ls /opt/pw-browsers` against the Chromium revision in `node_modules/playwright-core/browsers.json`. A difference breaks every e2e run here (`kb/environment.md`).
4. `npm run build`, then `node scripts/check-bundle-size.mjs`, `node scripts/check-worklets.mjs`, `node scripts/check-agent-build.mjs` and `node scripts/check-pitch-build.mjs`.
5. The full e2e suite: `npm run test:e2e:list -- --trace off`, with nothing else running. It takes about 20 minutes here, longer than one command may, so start it in the background and wait for it. CI runs it for pull requests only, never on `master` after a merge. Run what failed once more, alone. Failing twice is a finding. Failing once is a flaky test: name it, and file it if an earlier run named it too.
6. `gh api "repos/vsandvold/mawimbi/actions/runs?branch=master&per_page=20"`: failed runs on `master` since the last check.

If a check of the live site fails, wait some minutes and repeat it before reporting. If it still fails, report that first: people are affected now.

## dependencies

1. `npm audit` and `npm outdated`.
2. Read the versions that are held back in `kb/environment.md` ("versions held below latest") and test whether each reason still holds. Lift the hold if not.
3. Update everything else within its major version, in one pull request, together with what Dependabot has open. Give a major version a pull request of its own if it is small, else an issue.
4. Take special care where the app relies on how a library is built inside. CLAUDE.md says what to check: `tone` (`_nativeContext`, `UserMedia`), `signalsmith-stretch` (the worker, `check-pitch-build.mjs`), `@spotify/basic-pitch` (length), `@playwright/test` (pinned).
5. Verify: lint, types, unit tests, all of step 4 under health, the full e2e suite. If `@spotify/basic-pitch`, TensorFlow.js or `essentia.js` changed, also `npm run eval:notes`.
6. Check the outside versions that no package holds: Node in `.nvmrc`, `netlify.toml` and CI, the runner pin and actions in `ci.yml`, and whether the Claude models in `server/agentRequest.ts` and `evals/agent/` have a retirement date (Anthropic's model deprecations page). Changing the agent's model is a person's decision.

## code

1. **Dead code:** files, exports and CSS classes that only tests use. Look first at what recent specs replaced. Remove what is certain.
2. **Silent failure:** a fallback without a console message, a `catch` that hides, an IndexedDB write that nothing awaits, a background job that writes for a deleted track. CLAUDE.md, "Non-Obvious Patterns", has the rule for each. Look at the code merged since the last run, and once at the whole of it.
3. **The same thing done twice:** above all where live sound and export must agree (`MixerService` and `renderMix`, `EffectsChain` and `renderTrackOffline`).
4. **Measurements,** one at a time: `npm run eval:notes`, and `node scripts/measure-memory.mjs` after a build. Compare with the numbers in `kb/` and the last report. A clear step for the worse is a finding. Slow machines vary, so repeat before believing it.
5. **What waits for a person:** list the open QA and profiling issues with their age, and branches without an open pull request whose last commit is over a month old. Delete no branch without being told to. Put it in the report, not in new issues.
