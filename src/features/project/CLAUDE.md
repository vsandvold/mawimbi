# Traps in `project/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Reducer actions are tuples

The project reducer uses `[ACTION_TYPE, payload?]` tuples, **not** `{ type, payload }` objects:

```ts
dispatch(['ADD_TRACK', { trackId, fileName, duration, volume }]);
edit([['MOVE_TRACK', { fromIndex, toIndex }]]);
```

## A new track counts as saved only after `useStoreTrackAudio` says so

IndexedDB writes fail when storage is full, and an unawaited one fails silently (#632). Store the audio of a new track through this hook, which warns the user, and report success only if it returns true. A message that must be read is `isLasting`, with a key of its own: another message with the same key replaces it. Changes to the project itself are covered by `useAutoSave`, which warns once until saving works again.

## Whatever is added to a track must also be read from a project file

`parseTrack` (`projectFileContent.ts`) returns only the fields that it knows, so a new field of `Track` is saved in a project file but lost on opening until it is added there. `FULL_TRACK` in `projectFile.test.ts` is typed `Required<Track>` to make the compiler ask for it. A field of the project itself goes through `writeProjectFile`, `parseContent`, `toStoredProject` and `fromStoredProject`, which all name each field: the compiler does not notice an optional one that is missing. The field must be optional: files saved by any earlier version have to open, and `e2e/fixtures/project-v1.mawimbi`, `project-v2.mawimbi`, `project-v3.mawimbi`, `project-v4.mawimbi`, `project-v4-parts.mawimbi`, `project-v4-crush-tone.mawimbi`, `project-v5.mawimbi` and their tests may only be added to. What an older Mawimbi could not play correctly without knowing it needs a new format version instead.

## Undoing an upload deletes the track's rows, so redo must write them back

The rows of a removed track are deleted at once. Redo brings the track back from memory, so it looks and sounds right, but without its rows it is empty and silent after the next reload: data loss that nothing reports. `deleteTrackData` therefore returns what it deleted, and `useStoredTrackData` (`projectPageEffects.ts`) holds it for the session and writes it back when the track returns. Its jobs run one after the other, because a quick undo and redo would otherwise overtake each other. Test persistence by reloading, not by looking at the page after redo.

## An idempotence guard written with `===` never terminates on `NaN`

A "have I already synced this?" check that compares incoming numbers against stored ones (`useTempoSync`'s `track.tempo?.bpm === rhythm.bpm`) is always false for `NaN`, so a single non-finite value turns dispatch → re-render → dispatch into an unterminating loop — a frozen tab, not a wrong number. The guard is to reject non-finite input before the comparison, not to fix the comparison. Worth doing even when the producer looks safe: real essentia was probed on silence, DC, near-silence, a single click and a sub-second tone and never returned `NaN` (it returns finite values or throws `Empty vector input`), but the cost of the check is one line and the cost of being wrong is the whole tab (#559, `/code-review`).
