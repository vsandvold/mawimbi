# Traps in `storage/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## A track's IndexedDB stores are one list (`TRACK_DATA_STORES`), not several hand-maintained ones

`ProjectStorageService.ts`'s `deleteProject`, `deleteTrackData` (one track, most commonly undoing an upload) and `restoreTrackData` (redoing it) all work from one `TRACK_DATA_STORES` array. Before mawimbi#540 single-track deletion had its own list, which had already drifted: every deleted track orphaned a melody row. **When adding a persisted per-track store, add it to `TRACK_DATA_STORES`**, never a standalone delete at one call site.

## An IndexedDB transaction ends while it waits for anything else

As soon as it has no request pending, the browser commits it. Reading a file or decoding between two writes therefore breaks "all or nothing". `addProject` keeps its transaction busy with small reads until the sound of the next track is there. That is what lets it hold one track in memory at a time and still leave nothing behind when storage is full.

## The database cannot be upgraded as it is

`upgrade()` creates every store, so with a higher `DB_VERSION` it fails on the stores that are there, and the database no longer opens. Stored projects need not survive a change of format (`kb/product.md`), so delete the old stores first or use a new database name. Project files must still open.
