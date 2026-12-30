import { type ProjectState } from '../../src/features/project/projectPageReducer';
import { type ArrangementCheck } from './arrangement';

type Value = string | number | boolean | null;

/** One value, a range with both ends allowed, or one of several values. */
export type Allowed = Value | { from: number; to: number } | { oneOf: Value[] };

/** Settings by name, such as `guitar.echo`. All others must stay the same. */
export type Outcome = Record<string, Allowed>;

/** One of several outcomes, or a project that is just as before, or a new
 * arrangement and nothing else. */
export type Expected = Outcome[] | 'unchanged' | ArrangementCheck;

/**
 * What is wrong with `after`, or nothing. For several outcomes, it is what is
 * wrong with the one that comes closest.
 */
export function judgeProject(
  before: ProjectState,
  after: ProjectState,
  expected: Expected,
): string[] {
  const settingsBefore = readSettings(before);
  const settingsAfter = readSettings(after);
  if (expected === 'unchanged') {
    return findProblems(settingsBefore, settingsAfter, {});
  }
  if (typeof expected === 'function') {
    const isOther = ([name]: [string, Value]) => !name.endsWith(CLIPS);
    const others = findProblems(
      new Map([...settingsBefore].filter(isOther)),
      new Map([...settingsAfter].filter(isOther)),
      {},
    );
    return [...others, ...expected(after, before)];
  }
  // Some ranges hold the value from before, since only one of several tracks
  // has to change.
  if (isSame(settingsBefore, settingsAfter)) return ['nothing was changed'];
  return expected
    .map((outcome) => findProblems(settingsBefore, settingsAfter, outcome))
    .reduce((best, problems) =>
      problems.length < best.length ? problems : best,
    );
}

type Settings = Map<string, Value>;

const CLIPS = '.clips';

function findProblems(
  before: Settings,
  after: Settings,
  outcome: Outcome,
): string[] {
  for (const name of Object.keys(outcome)) {
    if (!before.has(name)) throw new Error(`There is no setting ${name}`);
  }
  const names = new Set([...before.keys(), ...after.keys()]);
  return [...names].flatMap((name) => {
    const valueBefore = before.get(name) ?? null;
    const value = after.get(name) ?? null;
    const allowed = name in outcome ? outcome[name] : valueBefore;
    return isAllowed(value, allowed)
      ? []
      : [`${name}: ${valueBefore} → ${value}, not ${describe(allowed)}`];
  });
}

// Reads the state on its own and not with `findChanges`, which would hide its
// own mistakes here.
function readSettings({
  title,
  tracks,
  mixEffects,
  mixCurves,
  ...rest
}: ProjectState): Settings {
  const topToBottom = tracks.toReversed().map((track) => track.trackId);
  const settings: Settings = new Map<string, Value>([
    ['title', title],
    ['order', topToBottom.join()],
    ['other', JSON.stringify(rest)],
    ['mix.clips', JSON.stringify(mixCurves)],
    ['mix.crush', mixEffects?.crush ?? 0],
    ['mix.tone', mixEffects?.tone ?? 0],
    ['mix.echo', mixEffects?.echo ?? 0],
    ['mix.space', mixEffects?.space ?? 0],
  ]);
  for (const track of tracks) {
    const {
      trackId,
      volume,
      mute,
      solo,
      effects,
      echoSync,
      pitchSemitones,
      clips,
      curves,
      ...other
    } = track;
    const trackSettings: Record<string, Value | undefined> = {
      volume,
      mute,
      solo,
      ...effects,
      echoSync,
      pitch: pitchSemitones ?? 0,
      // With its fades: `arrangement.ts` judges both.
      clips: JSON.stringify([clips, curves]),
      // The order says it already.
      other: JSON.stringify({ ...other, index: undefined }),
    };
    for (const [name, value] of Object.entries(trackSettings)) {
      settings.set(`${trackId}.${name}`, value ?? null);
    }
  }
  return settings;
}

function isSame(a: Settings, b: Settings): boolean {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

function isAllowed(value: Value, allowed: Allowed): boolean {
  if (allowed === null || typeof allowed !== 'object') return value === allowed;
  if ('oneOf' in allowed) return allowed.oneOf.includes(value);
  return (
    typeof value === 'number' && value >= allowed.from && value <= allowed.to
  );
}

function describe(allowed: Allowed): string {
  if (allowed === null || typeof allowed !== 'object') return String(allowed);
  if ('oneOf' in allowed) return allowed.oneOf.join(' or ');
  return `${round(allowed.from)}–${round(allowed.to)}`;
}

const round = (value: number) => Math.round(value * 10) / 10;
