import { getClips } from '../tracks/clips';
import { type Track } from '../tracks/types';
import { type TranscriptionSegment } from '../transcription/types';
import { arrangeLyrics } from './arrangeTimes';

export type Voice = {
  track: Track;
  /** In seconds of the recording. */
  segments: readonly TranscriptionSegment[];
};
export type SungLine = TranscriptionSegment & { track: Track };

/**
 * What all of them sing, in seconds of the song, line for line in the order in
 * which the lines begin. Of two that begin together, the first track's is first.
 */
export function interleaveLyrics(voices: readonly Voice[]): SungLine[] {
  return voices
    .flatMap(({ track, segments }) =>
      arrangeLyrics(segments, getClips(track), track.duration).map((line) => ({
        ...line,
        track,
      })),
    )
    .sort((a, b) => a.start - b.start);
}
