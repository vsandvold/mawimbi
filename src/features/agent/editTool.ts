import type ProjectHistory from '../project/ProjectHistory';
import {
  RENAME_PROJECT,
  SET_MIX_CURVES,
  SET_MIX_EFFECT,
  SET_TRACK_CLIPS,
  SET_TRACK_CURVES,
  SET_TRACK_ECHO_SYNC,
  SET_TRACK_EFFECT,
  SET_TRACK_MUTE_SOLO,
  SET_TRACK_ORDER,
  SET_TRACK_PITCH,
  SET_TRACK_VOLUME,
  type EditCommand,
} from '../project/projectPageReducer';
import { type TrackId } from '../tracks/types';
import {
  applyArrangingEdit,
  isArrangingEdit,
  WHOLE_SONG,
} from './arrangingEdits';
import {
  describeArrangement,
  describeNoteCount,
  describeSong,
} from './describeSong';
import { findChanges, type ProjectChange } from './projectChanges';
import SongDraft from './SongDraft';
import { type SongKnowledge } from './SongKnowledge';
import type TrackNames from './TrackNames';

export const EDIT_TOOL_NAME = 'edit_project';
export const ECHO_SYNC_OFF = 'off';

/** The part of `ProjectHistory` that the agent may use. */
export type EditableProject = Pick<ProjectHistory, 'getState' | 'edit'>;

export type EditToolResult = {
  /** For the model */
  message: string;
  isError: boolean;
  changes: ProjectChange[];
};

/** Applies the edits of one tool call to the project, or none of them. */
export function runEditTool(
  project: EditableProject,
  input: unknown,
  trackNames: TrackNames,
  knowledge: SongKnowledge,
  requestId: string,
): EditToolResult {
  const edits = isObject(input) ? input.edits : undefined;
  if (!Array.isArray(edits)) return refuse('"edits" must be a list');

  const before = project.getState();
  const draft = new SongDraft(before.tracks, knowledge, before.mixCurves);
  const arranged = new Set<TrackId>();
  const steps: { index: number; command: EditCommand }[] = [];
  for (const [index, edit] of edits.entries()) {
    const commands = toCommands(edit, trackNames, draft);
    if (typeof commands === 'string') return refuseEdit(index, commands);
    for (const command of commands) {
      steps.push({ index, command });
      if (command[0] === SET_TRACK_CLIPS) arranged.add(command[1].trackId);
    }
  }

  const commands = steps.map(({ command }) => command);
  const result = project.edit(commands, requestId);
  if (!result.ok) {
    return refuseEdit(steps[result.commandIndex].index, result.reason);
  }
  return {
    message: result.changed
      ? `Done.${describeArranged(draft, [...arranged], trackNames)}`
      : 'Nothing changed: the project was like that already.',
    isError: false,
    changes: findChanges(before, project.getState()),
  };
}

/** So that a further call need not guess what is where now. */
function describeArranged(
  draft: SongDraft,
  trackIds: TrackId[],
  trackNames: TrackNames,
): string {
  if (trackIds.length === 0) return '';
  const tracks = trackIds.map((trackId) => ({
    track: trackNames.getName(trackId),
    ...describeNoteCount(draft, trackId),
    ...describeArrangement(draft, trackId),
  }));
  return ` Now: ${JSON.stringify({ song: describeSong(draft), tracks })}`;
}

function refuseEdit(index: number, reason: string): EditToolResult {
  return refuse(`edit ${index + 1}: ${reason}`);
}

function refuse(reason: string): EditToolResult {
  return {
    message: `Refused, and nothing was changed. Reason: ${reason}`,
    isError: true,
    changes: [],
  };
}

function toCommands(
  edit: unknown,
  trackNames: TrackNames,
  draft: SongDraft,
): EditCommand[] | string {
  if (!isObject(edit) || !isArrangingEdit(edit.type)) {
    const command = toCommand(edit, trackNames);
    return typeof command === 'string' ? command : [command];
  }
  const trackIds = applyArrangingEdit(draft, edit, trackNames);
  if (typeof trackIds === 'string') return trackIds;
  const ofTracks = trackIds.flatMap((trackId): EditCommand[] => {
    const { clips = null, curves = null } = draft.getTrack(trackId);
    return [
      [SET_TRACK_CLIPS, { trackId, clips }],
      [SET_TRACK_CURVES, { trackId, curves }],
    ];
  });
  return [...ofTracks, [SET_MIX_CURVES, { curves: draft.mixCurves }]];
}

/**
 * The command for an edit, or the reason why there is none. Only the shape is
 * handled here. The values pass through as they are, whatever they are, since
 * `checkEdit` judges them: a second set of rules would drift from it.
 */
function toCommand(
  edit: unknown,
  trackNames: TrackNames,
): EditCommand | string {
  if (!isObject(edit)) return 'An edit must be an object';
  if (edit.type === 'rename_project') {
    return [RENAME_PROJECT, { title: edit.title as string }];
  }
  if (edit.type === 'set_track_order') {
    return toOrderCommand(edit.tracks, trackNames);
  }
  if (edit.type === 'set_effect' && edit.track === WHOLE_SONG) {
    const payload = { effectId: edit.effect, amount: edit.amount };
    return [SET_MIX_EFFECT, payload] as EditCommand;
  }

  const toTrackCommand = TRACK_EDITS.get(edit.type);
  if (!toTrackCommand) return `Unknown type of edit: ${String(edit.type)}`;
  const trackId = trackNames.getTrackId(edit.track);
  if (trackId === undefined) return describeUnknownTrack(edit.track);
  return toTrackCommand(trackId, edit) as EditCommand;
}

const TRACK_EDITS = new Map<
  unknown,
  (trackId: TrackId, edit: Record<string, unknown>) => [string, object]
>([
  [
    'set_volume',
    (trackId, { volume }) => [SET_TRACK_VOLUME, { trackId, volume }],
  ],
  [
    'set_mute_solo',
    (trackId, { mute, solo }) => [SET_TRACK_MUTE_SOLO, { trackId, mute, solo }],
  ],
  [
    'set_effect',
    (trackId, { effect, amount }) => [
      SET_TRACK_EFFECT,
      { trackId, effectId: effect, amount },
    ],
  ],
  [
    'set_echo_sync',
    (trackId, { subdivision }) => [
      SET_TRACK_ECHO_SYNC,
      {
        trackId,
        subdivision: subdivision === ECHO_SYNC_OFF ? null : subdivision,
      },
    ],
  ],
  [
    'set_pitch',
    (trackId, { semitones }) => [SET_TRACK_PITCH, { trackId, semitones }],
  ],
]);

function toOrderCommand(
  tracks: unknown,
  trackNames: TrackNames,
): EditCommand | string {
  if (!Array.isArray(tracks)) return '"tracks" must be a list';
  const trackIds: TrackId[] = [];
  for (const name of tracks) {
    const trackId = trackNames.getTrackId(name);
    if (trackId === undefined) return describeUnknownTrack(name);
    trackIds.push(trackId);
  }
  // The mixer shows the last track at the top.
  return [SET_TRACK_ORDER, { trackIds: trackIds.reverse() }];
}

function describeUnknownTrack(name: unknown): string {
  return `There is no track ${String(name)}`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
