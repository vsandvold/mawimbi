# Evaluation of the mix agent

83 requests (`requests.ts`, from the appendices of `specs/012-mix-agent.md`, `specs/013-clips-and-arranging.md`, `specs/014-editing-by-touch.md` and `specs/015-volume-curves.md`) are put to the agent, each in a fresh test project and several times. A run passes if the project ends up as expected, nothing else changed, and one undo reverses it. The code is the app's own loop and tool.

```bash
npm run eval:agent                                  # scripted model that is always right
AGENT_EVAL_MODEL=scripted-idle npm run eval:agent   # scripted model that does nothing
AGENT_EVAL_MODEL=opus-medium npm run eval:agent     # Claude. This costs money
```

| Variable                 | Values                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `AGENT_EVAL_MODEL`       | `scripted-right` (default), `scripted-idle`, `opus-medium`, `opus-low`, `sonnet-medium`, `sonnet-low`                    |
| `AGENT_EVAL_RUNS`        | Runs per request, 3 by default                                                                                           |
| `AGENT_EVAL_SET`         | `all` (default), `tuning` (the 56 open requests), `held-out` (the other 27)                                              |
| `AGENT_EVAL_IDS`         | Only these requests, such as `A1,A19,8`. Try a change this way first                                                     |
| `AGENT_EVAL_MAX_DOLLARS` | No run starts once this much is spent, 3 by default                                                                      |
| `MAWIMBI_CLAUDE_KEY`     | The Claude API key. `ANTHROPIC_API_KEY` works too, but not in cloud sessions of Claude Code, which hide it from commands |

The report is printed and written to `results/` (not in git). It never fails the command: read the result.

- **Requests marked H are held out.** Tune the instructions with `AGENT_EVAL_SET=tuning`, and run the others only to check.
- **A full run costs about $2.60** (249 runs, 1.1 cents each, 2026-12-29), out of the same $10 a month as the live agent. Calculated, not measured: in the app, a request after a pause of five minutes costs about 2 cents more, because the instructions are then no longer cached, and one with 200 notes in the track in focus about 1 cent more.
- **Notes and arrangement are judged by what is heard of the recording, and when** (`arrangement.ts`), not by the clips, and with code of their own. Times may be off by one beat. The notes and beats of the test projects are in `sounds.ts`.
- **Replies are judged by a second model,** Sonnet 5.6, where a pattern cannot tell, for example whether one asks or says no. They are also listed for checking by hand.
- **The instructions and settings are the server's own** (`server/agentRequest.ts`), so what is measured is what runs.
- **It is not part of CI.** The scripted models are, in `__tests__/`.

To evaluate another model, add it to the list in `claudeModels.ts`.
