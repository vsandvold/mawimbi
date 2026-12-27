import { type ProjectState } from '../project/projectPageReducer';
import { EFFECT_LABELS, SUBDIVISION_LABELS } from '../tracks/effectLabels';
import { EFFECT_ORDER, type EffectId } from '../tracks/EffectsChain';
import { type EchoSubdivision } from '../tracks/echoSync';
import { type Track, type TrackColor } from '../tracks/types';
import { getInstrumentDisplayName } from '../workstation/instrumentIcons';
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
  ...EFFECT_LABELS,
};

export function describeChange(
  { trackId, setting, from, to }: ProjectChange,
  { tracks }: ProjectState,
): DescribedChange {
  const track = tracks.find((t) => t.trackId === trackId);
  const settingName = SETTING_NAMES[setting] ?? setting;
  return {
    key: `${trackId ?? 'project'}-${setting}`,
    name: track ? `${nameTrack(track, tracks)} · ${settingName}` : settingName,
    // The order is a list of ids.
    values:
      setting === 'order'
        ? ''
        : `${formatValue(setting, from)} → ${formatValue(setting, to)}`,
    color: track?.color ?? null,
  };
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
  const isAmount =
    setting === 'volume' || EFFECT_ORDER.includes(setting as EffectId);
  return isAmount ? String(Math.round(value as number)) : String(value);
}

function formatSemitones(semitones: number): string {
  if (semitones === 0) return '0';
  return semitones > 0 ? `+${semitones}` : `−${-semitones}`;
}
