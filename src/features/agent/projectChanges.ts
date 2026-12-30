import { type ProjectState } from '../project/projectPageReducer';
import {
  DEFAULT_EFFECT_AMOUNTS,
  EFFECT_ORDER,
  type EffectAmounts,
} from '../tracks/EffectsChain';
import { type Curves } from '../tracks/curves';
import { type Clip } from '../tracks/clips';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { DEFAULT_VOLUME, type Track, type TrackId } from '../tracks/types';

type SettingValue = string | number | boolean | null | readonly Clip[] | Curves;

/** One setting, before and after. Without a `trackId`, it is the project's. */
export type ProjectChange = {
  trackId?: TrackId;
  setting: string;
  from: SettingValue;
  to: SettingValue;
};

/**
 * What an edit changed, read from the project itself and not from what the
 * model says it did (spec 012, goal 4). The tracks have to be the same: the
 * agent neither adds nor deletes any.
 */
export function findChanges(
  before: ProjectState,
  after: ProjectState,
): ProjectChange[] {
  const changes = [
    ...compareSettings(getProjectSettings(before), getProjectSettings(after)),
  ];
  for (const track of after.tracks) {
    const trackBefore = before.tracks.find((t) => t.trackId === track.trackId);
    if (!trackBefore) continue;
    const trackChanges = compareSettings(
      getTrackSettings(trackBefore),
      getTrackSettings(track),
    );
    for (const change of trackChanges) {
      changes.push({ trackId: track.trackId, ...change });
    }
  }
  return changes;
}

/** Adds the changes of a later edit. What was changed back is left out. */
export function joinChanges(
  earlier: ProjectChange[],
  later: ProjectChange[],
): ProjectChange[] {
  const joined = [...earlier];
  for (const change of later) {
    const index = joined.findIndex(
      ({ trackId, setting }) =>
        trackId === change.trackId && setting === change.setting,
    );
    if (index === -1) joined.push(change);
    else joined[index] = { ...joined[index], to: change.to };
  }
  return joined.filter(({ from, to }) => from !== to);
}

type Settings = Record<string, SettingValue>;

function getProjectSettings({
  title,
  tracks,
  mixEffects = DEFAULT_EFFECT_AMOUNTS,
  mixCurves,
}: ProjectState): Settings {
  const order = tracks.map((track) => track.trackId).join();
  return {
    title,
    order,
    ...getEffectSettings(mixEffects),
    curves: mixCurves ?? null,
  };
}

function getTrackSettings(track: Track): Settings {
  return {
    volume: track.volume ?? DEFAULT_VOLUME,
    mute: track.mute ?? false,
    solo: track.solo ?? false,
    ...getEffectSettings(track.effects ?? DEFAULT_EFFECT_AMOUNTS),
    echoSync: track.echoSync ?? null,
    semitones: track.pitchSemitones ?? ORIGINAL_PITCH,
    clips: track.clips ?? null,
    curves: track.curves ?? null,
  };
}

function getEffectSettings(effects: EffectAmounts): Settings {
  return Object.fromEntries(EFFECT_ORDER.map((id) => [id, effects[id]]));
}

function compareSettings(before: Settings, after: Settings): ProjectChange[] {
  return Object.keys(after)
    .filter((setting) => before[setting] !== after[setting])
    .map((setting) => ({
      setting,
      from: before[setting],
      to: after[setting],
    }));
}
