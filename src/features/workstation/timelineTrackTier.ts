// How strongly each track shows, and why: edit mode, mixer focus, mute and the
// reorder drag. One decision for both views. The runway takes the class name,
// String mode the opacity (spec 010, decision 10).

import classNames from 'classnames';
import { type Track, type TrackId } from '../tracks/types';

type TimelineTrackTier =
  | 'base'
  | 'foreground'
  | 'background'
  | 'drag-target'
  | 'muted'
  | 'edit-active'
  | 'edit-background';

/** `Timeline.css` holds the same numbers; a unit test compares the two. */
export const TIER_OPACITY: Record<TimelineTrackTier, number> = {
  base: 0.9,
  foreground: 0.9,
  background: 0.5,
  'drag-target': 0.75,
  muted: 0,
  'edit-active': 0.9,
  'edit-background': 0.5,
};

export function getTimelineTrackClass(
  track: Track,
  mutedTracks: TrackId[],
  focusedTracks: TrackId[],
  dragTargetTrackId: TrackId | null,
  activeEditTrackId: TrackId | null,
): string {
  const tier = getTimelineTrackTier(
    track,
    mutedTracks,
    focusedTracks,
    dragTargetTrackId,
    activeEditTrackId,
  );
  return classNames('timeline__track', {
    [`timeline__track--${tier}`]: tier !== 'base',
  });
}

export function getTimelineTrackTier(
  track: Track,
  mutedTracks: TrackId[],
  focusedTracks: TrackId[],
  dragTargetTrackId: TrackId | null,
  activeEditTrackId: TrackId | null,
): TimelineTrackTier {
  // Edit-mode classes replace focus and mute classes entirely (spec 004,
  // Goal 1) — every track stays visible while cycling the active layer.
  // Muting is temporarily bypassed sonically as well (TrackService's edit
  // focus), so a muted track renders dimmed like any other background
  // track rather than hidden.
  if (activeEditTrackId !== null) {
    return track.trackId === activeEditTrackId
      ? 'edit-active'
      : 'edit-background';
  }

  // Lift wins over mute, but only for the track actually being
  // manipulated: touching or dragging a muted channel reveals its track
  // for the interaction (same principle as edit mode) — otherwise the
  // timeline dims with nothing lifted to explain it. A track merely
  // passed over during someone else's drag isn't being interacted with,
  // so a muted one stays hidden rather than flickering into view for
  // each row the drag transits.
  if (focusedTracks.includes(track.trackId)) return 'foreground';
  if (mutedTracks.includes(track.trackId)) return 'muted';
  // Reorder drag's live "over" target — an intermediate lift between
  // foreground and background so the pending-swap preview reads as
  // moving between tracks, not a single static highlight for the whole
  // drag (the dragged track alone would fully occlude a same-tier swap).
  if (track.trackId === dragTargetTrackId) return 'drag-target';
  return focusedTracks.length > 0 ? 'background' : 'base';
}
