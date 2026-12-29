// What an edit did to the clips of a track, worked out from the clips
// themselves: the project keeps only the result (spec 013, decision 2).

import { type Clip, CLIP_EFFECTS, getClipEnd } from '../tracks/clips';
import { EFFECT_LABELS } from '../tracks/effectLabels';

type Aspect = [string, (clip: Clip) => unknown];

/** Less than this does not show in minutes and seconds. */
const CUT_S = 1;
const ROUNDING_S = 0.01;
const SECONDS_PER_MINUTE = 60;
/** How the pieces are played, by the field of a clip that says so. */
const ASPECTS: Aspect[] = [
  ['Volume of notes', ({ gainDb = 0 }) => gainDb],
  ['Pitch of notes', ({ semitones = 0 }) => semitones],
  ['Length of notes', ({ stretch = 1 }) => stretch],
  ...CLIP_EFFECTS.map((id): Aspect => [
    `${EFFECT_LABELS[id]} on a part`,
    ({ [id]: amount = 0 }) => amount,
  ]),
];

export function describeClipChange(
  before: readonly Clip[],
  after: readonly Clip[],
): { name: string; values: string } {
  // A fade is made of steps in volume, where it cannot be one piece.
  const isFaded = getFades(before) !== getFades(after);
  const values = [before, after]
    .map((clips) => formatMinutes(getHeardSeconds(clips)))
    .join(' → ');
  const added = getPlayedSeconds(after) - getPlayedSeconds(before);
  if (added <= -CUT_S) return { name: 'Cut', values };
  if (added < -ROUNDING_S) return { name: 'Notes removed', values: '' };
  if (isFaded) return { name: 'Fade', values: '' };
  const changed = ASPECTS.filter(
    ([, read]) => summarize(before, read) !== summarize(after, read),
  ).map(([name]) => name);
  if (changed.length > 0) return { name: changed.join(', '), values: '' };
  return added >= CUT_S
    ? { name: 'Longer', values }
    : { name: 'Moved', values: '' };
}

function getFades(clips: readonly Clip[]): string {
  return clips
    .filter(({ fadeIn, fadeOut }) => fadeIn || fadeOut)
    .map(({ fadeIn = 0, fadeOut = 0 }) => `${fadeIn} ${fadeOut}`)
    .join();
}

/** Which values there are, and how much of the recording has each. */
function summarize(
  clips: readonly Clip[],
  read: (clip: Clip) => unknown,
): string {
  const lengths = new Map<unknown, number>();
  for (const clip of clips) {
    const value = read(clip);
    lengths.set(value, (lengths.get(value) ?? 0) + clip.length);
  }
  // As recorded is no change. How much of that is left is not the question.
  return [...lengths]
    .filter(([value]) => value !== read(PLAIN))
    .map(([value, length]) => `${String(value)} ${length.toFixed(2)}`)
    .sort()
    .join();
}

const PLAIN: Clip = { id: '', start: 0, offset: 0, length: 0 };

/** Of the recording, so a note that was only made shorter is all there. */
function getPlayedSeconds(clips: readonly Clip[]): number {
  return clips.reduce((sum, { length }) => sum + length, 0);
}

/** Where two pieces sound together, that time counts once. */
function getHeardSeconds(clips: readonly Clip[]): number {
  let heard = 0;
  let end = 0;
  for (const clip of clips) {
    const clipEnd = getClipEnd(clip);
    heard += Math.max(0, clipEnd - Math.max(end, clip.start));
    end = Math.max(end, clipEnd);
  }
  return heard;
}

function formatMinutes(seconds: number): string {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE);
  const rest = String(whole % SECONDS_PER_MINUTE).padStart(2, '0');
  return `${minutes}:${rest}`;
}
