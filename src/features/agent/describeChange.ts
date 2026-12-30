import { type ProjectState } from '../project/projectPageReducer';
import { EFFECT_LABELS, SUBDIVISION_LABELS } from '../tracks/effectLabels';
import { EFFECT_ORDER, type EffectId } from '../tracks/EffectsChain';
import { type EchoSubdivision } from '../tracks/echoSync';
import { type Clip, getClips } from '../tracks/clips';
import { type Curves } from '../tracks/curves';
import { type Track, type TrackColor } from '../tracks/types';
import { getInstrumentDisplayName } from '../classification/instrumentIcons';
import { describeClipChange } from './describeClipChange';
import { type ProjectChange } from './projectChanges';

/** A change as the chat shows it: "Guitar · Echo", "0 → 25". */
export type DescribedChange = {
  key: string;
  name: string;
  /** Empty if the name says it all */
  values: string;
  color: TrackColor | null;
};

const SETTING_NAMES: Record<string, string> = {
  title: 'Title',
  order: 'New track order',
  volume: 'Volume',
  mute: 'Mute',
  solo: 'Solo',
  echoSync: 'Echo sync',
  semitones: 'Pitch',
  curves: 'Fade',
  ...EFFECT_LABELS,
};

/** What all tracks have in common is one line. */
export function describeChanges(
  allChanges: readonly ProjectChange[],
  project: ProjectState,
): DescribedChange[] {
  const changes = allChanges.filter(
    (change) => !isMovedFade(change, allChanges),
  );
  const { tracks } = project;
  const clipChanges = changes.filter(({ setting }) => setting === 'clips');
  const [first, ...others] = clipChanges.map((change) =>
    describeClips(change, tracks),
  );
  const isSame =
    tracks.length > 1 &&
    clipChanges.length === tracks.length &&
    others.every(
      ({ name, values }) => name === first.name && values === first.values,
    );
  const described = changes
    .filter((change) => !isSame || !clipChanges.includes(change))
    .map((change) => describeChange(change, project));
  if (!isSame) return described;
  const { name, values } = first;
  const all = { key: 'all-clips', name: `All tracks · ${name}`, values };
  return [{ ...all, color: null }, ...described];
}

/** One that only went along with what it lies in is not worth a line. */
function isMovedFade(
  { setting, trackId, from, to }: ProjectChange,
  changes: readonly ProjectChange[],
): boolean {
  if (setting !== 'curves' || countFades(from) !== countFades(to)) return false;
  return changes.some(
    (change) =>
      change.setting === 'clips' &&
      (trackId === undefined || change.trackId === trackId),
  );
}

function countFades(curves: ProjectChange['to']): number {
  const { volume = [], partVolume = [] } = (curves as Curves | null) ?? {};
  return volume.length + partVolume.length;
}

export function describeChange(
  change: ProjectChange,
  { tracks }: ProjectState,
): DescribedChange {
  const { trackId, setting, from, to } = change;
  const track = tracks.find((t) => t.trackId === trackId);
  const color = track?.color ?? null;
  if (track && setting === 'clips') {
    const { name, values } = describeClips(change, tracks);
    return {
      key: `${trackId}-${setting}`,
      name: `${nameTrack(track, tracks)} · ${name}`,
      values,
      color,
    };
  }
  const settingName = SETTING_NAMES[setting] ?? setting;
  const isOfMix =
    trackId === undefined && (isEffect(setting) || setting === 'curves');
  const owner = isOfMix ? 'Whole mix' : track && nameTrack(track, tracks);
  return {
    key: `${trackId ?? 'project'}-${setting}`,
    name: owner ? `${owner} · ${settingName}` : settingName,
    // The order is a list of ids.
    values:
      setting === 'order' || setting === 'curves'
        ? ''
        : `${formatValue(setting, from)} → ${formatValue(setting, to)}`,
    color,
  };
}

function describeClips({ trackId, from, to }: ProjectChange, tracks: Track[]) {
  const track = tracks.find((t) => t.trackId === trackId);
  // A track that was deleted since has no recording to compare with.
  if (!track) return { name: 'Arrangement', values: '' };
  const [before, after] = [from, to].map((clips) =>
    getClips({ ...track, clips: (clips as Clip[] | null) ?? undefined }),
  );
  return describeClipChange(before, after);
}

/** The instrument, unless another track has the same or it is not known. */
export function nameTrack(track: Track, tracks: Track[]): string {
  const { instrument, fileName } = track;
  const isKnown = instrument !== undefined && instrument !== 'unknown';
  const isOnlyOne =
    tracks.filter((other) => other.instrument === instrument).length === 1;
  return isKnown && isOnlyOne ? getInstrumentDisplayName(instrument) : fileName;
}

function formatValue(setting: string, value: ProjectChange['to']): string {
  if (setting === 'semitones') return formatSemitones(value as number);
  if (setting === 'echoSync') {
    return value === null
      ? 'off'
      : SUBDIVISION_LABELS[value as EchoSubdivision].name;
  }
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  const isAmount = setting === 'volume' || isEffect(setting);
  return isAmount ? String(Math.round(value as number)) : String(value);
}

function isEffect(setting: string): boolean {
  return EFFECT_ORDER.includes(setting as EffectId);
}

function formatSemitones(semitones: number): string {
  if (semitones === 0) return '0';
  return semitones > 0 ? `+${semitones}` : `−${-semitones}`;
}
