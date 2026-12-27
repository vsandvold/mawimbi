import type ProjectHistory from '../project/ProjectHistory';
import {
  RENAME_PROJECT,
  SET_TRACK_ECHO_SYNC,
  SET_TRACK_EFFECT,
  SET_TRACK_MUTE_SOLO,
  SET_TRACK_ORDER,
  SET_TRACK_PITCH,
  SET_TRACK_VOLUME,
  type EditCommand,
} from '../project/projectPageReducer';
import { type TrackId } from '../tracks/types';
import { findChanges, type ProjectChange } from './projectChanges';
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
  requestId: string,
): EditToolResult {
  const edits = isObject(input) ? input.edits : undefined;
  if (!Array.isArray(edits)) return refuse('"edits" must be a list');

  const commands: EditCommand[] = [];
  for (const [index, edit] of edits.entries()) {
    const command = toCommand(edit, trackNames);
    if (typeof command === 'string') return refuseEdit(index, command);
    commands.push(command);
  }

  const before = project.getState();
  const result = project.edit(commands, requestId);
  if (!result.ok) return refuseEdit(result.commandIndex, result.reason);
  return {
    message: result.changed
      ? 'Done.'
      : 'Nothing changed: the project was like that already.',
    isError: false,
    changes: findChanges(before, project.getState()),
  };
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
