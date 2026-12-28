# Roadmap

Mawimbi grows in two directions: an agent that edits the project when you ask ("add a bit of echo to the guitar"), and a DAW for recording, arranging, mixing and exporting a song. **The agent comes first** (owner, 2026-12-26), on a foundation that both need.

This page holds the direction and the order of phases, nothing else. Plans are specs in `specs/`, work and its status are GitHub issues, reasons are in `kb/`. A phase gets its spec before any code. The roadmap is reviewed at the end of each phase.

Phase 1 is built (2026-12-26, `specs/011-editing-foundation.md`). What only ears or a phone can judge is in #646 and #647. The review changed no phase; the results of both can still move memory work (#180) forward from phase 3.

## Phases

| Phase | What it adds | Done when |
| --- | --- | --- |
| 1. Foundation | One checked set of edit commands for the screen and the agent; several edits as one undo step; pitch shift (#561); WAV export of the mix; a request to the browser to keep project data | A test adds echo, shifts pitch and undoes both in one step without the screen, and the exported file matches the mix |
| 2. Agent for the mix | A chat sheet; tools for effects, volume, mute, solo, pitch, track order, project name and questions; a set of about 40 test requests, built first; a project file, so that a copy can be kept outside the browser | Echo on the guitar and vocals down two semitones work on a phone, each undone with one tap; at least 90 % of the test requests give the expected edit; a project moves from phone to computer as one file and sounds the same |
| 3. Editing by note, and arranging | Notes, phrases and sections that can be picked, removed, moved and changed (`specs/013-clips-and-arranging.md`, #666); repeat, move and fade parts of the song, on notes and beats, at String mode's beam with the song strip on top; memory measured with long projects (#180) | The third note of a solo is removed, and a verse and chorus are built from one recording, by hand and by asking, and survive a reload |
| 4. Takes, files and mixing | Punch-in and several takes on clips (#174, #175); an audio library; time stretch (#562), panning (#168), volume changes over time | A part is recorded again without losing the first take, and one recording is used in two projects |
| 5. Reach, chosen later | MIDI instruments (#182), drum machine (#188), installable web app (#184), accounts and cloud storage | Set when the phase is chosen; the drum machine is the first candidate, as it was part of the owner's early plans |

## Working assumptions

These hold until the owner decides otherwise.

- **Scope of the DAW:** everything needed to record, arrange, mix and export a song. Ease wins over professional depth (`kb/product.md`), so plug-ins and notation stay out. The note is the unit of editing inside a recording (owner, 2026-12-27; this replaces "tracks are handled as a whole"). Notes within a chord, and hits that sound together, are one unit until separation is good enough.
- **Editing happens at the beam (phase 3).** The owner compared three prototypes on 2026-12-27 and chose String mode as it is, with the whole song as a strip on top, over the earlier idea of the focused track expanded below.
- **Editing by touch comes before phase 4** (`specs/014-editing-by-touch.md`, proposed 2026-12-28): the owner chose a prototype in which zooming selects and holding changes, with gestures that belong to an open drawer. It replaces the buttons of phase 3 and adds effects on parts and on the mix.
- **Panning needs a place in the picture.** String mode has none for stereo position, so the phase 4 spec settles that before the control is built.
- **Punch-in waits for clips.** #525 and #526 record over the original audio. With clips, punch-in is a new clip on top and the old take stays.
- **The agent has one small server.** Calling Claude from the live site needs a place to hold the key: a Netlify function behind a sign-in for invited people (OAuth), limited to $10 a month (owner, 2026-12-27; spec 012). Any further server part needs its own approval.
- **Storage is local, plus project files.** The project file comes in phase 2 (owner, 2026-12-26), because Safari may delete projects that are not visited. Accounts and cloud storage are phase 5 at the earliest.

## Earlier plans

`FUTURE_PLANS.md` (February 2026) is replaced by this page. Its remaining ideas are the open issues labeled `future-plan`. Specs and `kb/` still cite it as a source; read it with `git show ed95e4e:FUTURE_PLANS.md`.
