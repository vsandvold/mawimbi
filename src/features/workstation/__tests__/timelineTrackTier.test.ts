import { expect, it } from 'vitest';
import { getTimelineTrackTier } from '../timelineTrackTier';

const track = {
  trackId: 'this',
  color: { r: 0, g: 0, b: 0 },
  fileName: 'test.wav',
  index: 0,
  startTime: 0,
};
const nothing = {
  muted: [] as string[],
  focused: [] as string[],
  dragTarget: null as string | null,
  edited: null as string | null,
};

it.each([
  ['is plain when nothing happens', {}, 'base'],
  ['is lifted when focused', { focused: ['this'] }, 'foreground'],
  ['steps back for another one', { focused: ['other'] }, 'background'],
  [
    'comes halfway forward as the target of a drag',
    { focused: ['other'], dragTarget: 'this' },
    'drag-target',
  ],
  [
    'is lifted rather than a target, if ever both',
    { focused: ['this'], dragTarget: 'this' },
    'foreground',
  ],
  ['is hidden when muted', { muted: ['this'] }, 'muted'],
  [
    'shows while touched, even if muted',
    { muted: ['this'], focused: ['this'] },
    'foreground',
  ],
  [
    'stays hidden when a drag only crosses it',
    { muted: ['this'], focused: ['other'], dragTarget: 'this' },
    'muted',
  ],
  [
    'stays hidden, not dimmed, beside a focused one',
    { muted: ['this'], focused: ['other'] },
    'muted',
  ],
  [
    'is the edited one, whatever else happens',
    { muted: ['this'], focused: ['this'], dragTarget: 'this', edited: 'this' },
    'edit-active',
  ],
  [
    'stays visible beside the edited one, even if muted',
    { muted: ['this'], edited: 'other' },
    'edit-background',
  ],
])('%s', (_, state, tier) => {
  const { muted, focused, dragTarget, edited } = { ...nothing, ...state };
  expect(getTimelineTrackTier(track, muted, focused, dragTarget, edited)).toBe(
    tier,
  );
});
