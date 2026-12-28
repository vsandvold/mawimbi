import { expect, it } from 'vitest';
import { type FocusSheet, getTimelineTrackTier } from '../timelineTrackTier';

const track = {
  trackId: 'this',
  color: { r: 0, g: 0, b: 0 },
  fileName: 'test.wav',
  index: 0,
  startTime: 0,
};
const nothing = {
  mutedTracks: [] as string[],
  focusedTracks: [] as string[],
  dragTargetTrackId: null as string | null,
  editedTrackId: null as string | null,
  sheet: null as FocusSheet,
};

it.each([
  ['is plain when nothing happens', {}, 'base'],
  ['is lifted when focused', { focusedTracks: ['this'] }, 'foreground'],
  ['steps back for another one', { focusedTracks: ['other'] }, 'background'],
  [
    'comes halfway forward as the target of a drag',
    { focusedTracks: ['other'], dragTargetTrackId: 'this' },
    'drag-target',
  ],
  [
    'is lifted rather than a target, if ever both',
    { focusedTracks: ['this'], dragTargetTrackId: 'this' },
    'foreground',
  ],
  ['is hidden when muted', { mutedTracks: ['this'] }, 'muted'],
  [
    'shows while touched, even if muted',
    { mutedTracks: ['this'], focusedTracks: ['this'] },
    'foreground',
  ],
  [
    'stays hidden when a drag only crosses it',
    {
      mutedTracks: ['this'],
      focusedTracks: ['other'],
      dragTargetTrackId: 'this',
    },
    'muted',
  ],
  [
    'stays hidden, not dimmed, beside a focused one',
    { mutedTracks: ['this'], focusedTracks: ['other'] },
    'muted',
  ],
  [
    'is plain while in focus without a sheet',
    { editedTrackId: 'this' },
    'base',
  ],
  [
    'is lifted by the effects, whatever else happens',
    { mutedTracks: ['this'], editedTrackId: 'this', sheet: 'effects' },
    'edit-active',
  ],
  [
    'stays as it is for the effects of the whole mix',
    { editedTrackId: null, sheet: 'effects' },
    'base',
  ],
  [
    'steps back for the one whose effects are changed',
    { editedTrackId: 'other', sheet: 'effects' },
    'edit-background',
  ],
  [
    'stays hidden beside it when muted, because it is silent',
    { mutedTracks: ['this'], editedTrackId: 'other', sheet: 'effects' },
    'muted',
  ],
  [
    'looks as always beside the one whose notes are edited',
    { editedTrackId: 'other', sheet: 'edit' },
    'base',
  ],
  [
    'shows while its notes are edited, even if muted',
    { mutedTracks: ['this'], editedTrackId: 'this', sheet: 'edit' },
    'base',
  ],
] as const)('%s', (_, state, tier) => {
  expect(
    getTimelineTrackTier(track, { ...nothing, ...(state as object) }),
  ).toBe(tier);
});
