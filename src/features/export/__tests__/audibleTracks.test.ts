import { expect, it } from 'vitest';
import { mockTrack } from '../../../testUtils';
import { getAudibleTracks } from '../audibleTracks';

const audibleIds = (tracks: { mute?: boolean; solo?: boolean }[]) =>
  getAudibleTracks(
    tracks.map((track, i) => mockTrack({ trackId: `${i}`, ...track })),
  ).map(({ trackId }) => trackId);

it('leaves out muted tracks', () => {
  expect(audibleIds([{}, { mute: true }, { mute: false }])).toEqual(['0', '2']);
});

it('leaves out all but the soloed tracks', () => {
  expect(audibleIds([{}, { solo: true }, { solo: true }])).toEqual(['1', '2']);
});

it('leaves out a track that is soloed and muted', () => {
  expect(audibleIds([{}, { solo: true, mute: true }])).toEqual([]);
});
