// How strongly each track shows, and why: an open sheet, mixer focus, mute and
// the reorder drag (spec 010, decision 10).

import { type Track, type TrackId } from '../tracks/types';

type TimelineTrackTier =
  | 'base'
  | 'foreground'
  | 'background'
  | 'drag-target'
  | 'muted'
  | 'edit-active'
  | 'edit-background';

export const TIER_OPACITY: Record<TimelineTrackTier, number> = {
  base: 0.9,
  foreground: 0.9,
  background: 0.5,
  'drag-target': 0.75,
  muted: 0,
  'edit-active': 0.9,
  'edit-background': 0.5,
};

/** A sheet that is about the track in focus. */
export type FocusSheet = 'effects' | 'edit' | null;

type TimelineFocus = {
  mutedTracks: TrackId[];
  /** Touched in the mixer. */
  focusedTracks: TrackId[];
  dragTargetTrackId: TrackId | null;
  /** Set as long as the sheet is open, but for the whole mix. */
  editedTrackId: TrackId | null;
  sheet: FocusSheet;
};

export function getTimelineTrackTier(
  { trackId }: Track,
  {
    mutedTracks,
    focusedTracks,
    dragTargetTrackId,
    editedTrackId,
    sheet,
  }: TimelineFocus,
): TimelineTrackTier {
  const isEdited = sheet !== null && trackId === editedTrackId;
  if (isEdited && sheet === 'effects') return 'edit-active';

  // Lift wins over mute, but only for the track actually being
  // manipulated: touching or dragging a muted channel reveals its track
  // for the interaction — otherwise the timeline dims with nothing lifted
  // to explain it. A track merely passed over during someone else's drag
  // isn't being interacted with, so a muted one stays hidden rather than
  // flickering into view for each row the drag transits.
  if (focusedTracks.includes(trackId)) return 'foreground';
  // What is edited has to be seen, also while it is silent.
  if (mutedTracks.includes(trackId) && !isEdited) return 'muted';
  const isOtherEdited = sheet !== null && editedTrackId !== null;
  if (isOtherEdited && sheet === 'effects') return 'edit-background';
  // Reorder drag's live "over" target — an intermediate lift between
  // foreground and background so the pending-swap preview reads as
  // moving between tracks, not a single static highlight for the whole
  // drag (the dragged track alone would fully occlude a same-tier swap).
  if (trackId === dragTargetTrackId) return 'drag-target';
  return focusedTracks.length > 0 ? 'background' : 'base';
}
