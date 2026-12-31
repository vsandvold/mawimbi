# Traps in `storage/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## A track's IndexedDB stores are one list (`TRACK_DATA_STORES`), not several hand-maintained ones

`ProjectStorageService.ts`'s `deleteProject`, `deleteTrackData` (one track, most commonly undoing an upload) and `restoreTrackData` (redoing it) all work from one `TRACK_DATA_STORES` array. Before mawimbi#540 single-track deletion had its own list, which had already drifted: every deleted track orphaned a melody row. **When adding a persisted per-track store, add it to `TRACK_DATA_STORES`**, never a standalone delete at one call site.

If it holds something that was found out about the sound, it belongs in project files too: the type `Findings` follows from the list, `loadFindings` reads the rows, and `parseFindings` (`project/findingsFile.ts`) checks what comes from a file. Raise `FINDINGS_VERSION` there when an analysis changes, or old files go on bringing its old results.

## What was rendered is a cache in a database of its own

`RenderStorage` keeps tracks and parts at another pitch or length (`mawimbi-renders`), about 40 MB for four minutes of stereo. It is not in `TRACK_DATA_STORES`, because undo would hold all that in memory. When storage is full, `withRoom` deletes it and tries again, so wrap every write in it that the user would miss. `KeptRenders` (`tracks/`) uses it. Raise `RENDER_VERSION` there when the same settings render another sound, or the old one is played.

## An IndexedDB transaction ends while it waits for anything else

As soon as it has no request pending, the browser commits it. Reading a file or decoding between two writes therefore breaks "all or nothing". `addProject` keeps its transaction busy with small reads until the sound of the next track is there. That is what lets it hold one track in memory at a time and still leave nothing behind when storage is full.

## The database cannot be upgraded as it is

`upgrade()` creates every store, so with a higher `DB_VERSION` it fails on the stores that are there, and the database no longer opens. Stored projects need not survive a change of format (`kb/product.md`), so delete the old stores first or use a new database name. Project files must still open.
