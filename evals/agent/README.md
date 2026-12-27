# Evaluation of the mix agent

40 requests (`requests.ts`, from the appendix of `specs/012-mix-agent.md`) are put to the agent, each in a fresh test project and several times. A run passes if the project ends up as expected, nothing else changed, and one undo reverses it. The code is the app's own loop and tool.

```bash
npm run eval:agent                                  # scripted model that is always right
AGENT_EVAL_MODEL=scripted-idle npm run eval:agent   # scripted model that does nothing
AGENT_EVAL_RUNS=1 npm run eval:agent                # runs per request, 3 by default
```

The report is printed and written to `results/` (not in git). It never fails the command: read the result.

- **Requests marked H are held out.** Do not look at their details, at the end of the report, while tuning the instructions.
- **Replies are only partly judged:** whether one asks or says no is listed for checking by hand.
- **It is not part of CI.** The scripted models are, in `__tests__/`.

To evaluate another model, add an `EvaluatedModel` to the list in `agent.eval.ts`.
