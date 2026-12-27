# Evaluation of the notes that are found

How well does Mawimbi find notes in real recordings? People wrote down the notes of 20 recordings, and this compares. The code that finds them is the app's own, in a real browser. A note is right if it begins within 50 ms and has the right pitch; a beginning only has to be on time. These are the rules of `mir_eval`.

```bash
npm run eval:notes                          # about 4 minutes on 4 cores
NOTES_EVAL_WORSE=1 npm run eval:notes       # misses every fourth sound, and has to fail

node evals/notes/downloadRecordings.ts      # 85 more recordings, 270 MB
NOTES_EVAL_DOWNLOADS=1 npm run eval:notes   # evaluates those as well
```

It fails if a material falls below its limit in `notes.eval.ts`. It is not part of CI, but its scoring is, in `__tests__/`.

- **The instrument is given,** as if it had been recognised. The last column counts recordings whose unit (note, chord or hit) would be wrong without it.
- **The settings were chosen on the recordings in `recordings/`** (and five bass lines and three drum loops of the downloads). The others show what to expect of new music.
- **Bass and drums need the downloads,** because their recordings may not be passed on. Never commit anything from `downloads/`.

## Recordings

Those in `recordings/` are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They were made smaller (Opus, 32 kbit/s), and their notes were put into `notes.json` as beginning, end and MIDI pitch.

| Files                 | From                                                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `vocadito_*`          | [vocadito](https://zenodo.org/records/5578807) by Rachel Bittner, Katherine Pasalo, Juan José Bosch, Gabriel Meseguer Brocal and David Rubinstein, notes of the first annotator (A1) |
| `*_solo` and `*_comp` | [GuitarSet](https://zenodo.org/records/3371780) by Qingyang Xi, Rachel M. Bittner, Johan Pauwels, Xuzhou Ye and Juan P. Bello, microphone recordings                                 |
| Downloaded: `bass_*`  | [IDMT-SMT-Bass-Single-Track](https://zenodo.org/records/7544099), CC BY-NC-ND 4.0                                                                                                    |
| Downloaded: `*Drum*`  | [IDMT-SMT-Drums](https://zenodo.org/records/7544164), CC BY-NC-ND 4.0                                                                                                                |
