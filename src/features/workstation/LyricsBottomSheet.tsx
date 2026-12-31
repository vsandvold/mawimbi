import { Fragment, memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Toolbar } from 'radix-ui';
import { interleaveLyrics, type SungLine } from '../arrange/interleaveLyrics';
import { useVocalTracks } from '../classification/useVocalTracks';
import { usePlaybackPosition } from '../playback/usePlaybackPosition';
import { type Track, type TrackColor } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';
import type { TranscriptionState } from '../transcription/TranscriptionService';
import type { TranscriptionWord } from '../transcription/types';
import { useTranscriptionService } from '../transcription/useTranscriptionService';
import BottomSheet, {
  type HistoryControls,
} from '../../shared/bottomSheet/BottomSheet';
import { inkOn } from '../../shared/ink';
import { Button } from '../../shared/ui/button';
import { Progress } from '../../shared/ui/progress';
import './LyricsBottomSheet.css';

/** Without anybody singing. A verse ends there, and a gap shows it. */
const VERSE_PAUSE_S = 1;

type LyricsBottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  history: HistoryControls;
  onSeekTo: (time: number) => void;
  tracks: Track[];
};

const LyricsBottomSheet = ({
  onSeekTo,
  tracks,
  ...sheetProps
}: LyricsBottomSheetProps) => (
  <BottomSheet title="Lyrics" {...sheetProps}>
    <Lyrics tracks={tracks} onSeekTo={onSeekTo} />
  </BottomSheet>
);

type LyricsProps = Pick<LyricsBottomSheetProps, 'onSeekTo' | 'tracks'>;

const Lyrics = ({ tracks, onSeekTo }: LyricsProps) => {
  const { transcriptions, downloadProgress, transcribe } =
    useTranscriptionService();
  const { retrieveAudioBuffer } = useTrackService();
  const vocalTracks = useVocalTracks(tracks);
  const lines = useMemo(
    () =>
      interleaveLyrics(
        vocalTracks.map((track) => ({
          track,
          segments: transcriptions.get(track.trackId)?.result?.segments ?? [],
        })),
      ),
    [vocalTracks, transcriptions],
  );

  if (vocalTracks.length === 0)
    return (
      <p className="lyrics-bottom-sheet__empty">No vocal tracks detected</p>
    );

  const voices = vocalTracks.map((track) => {
    const { state = 'idle', result } = transcriptions.get(track.trackId) ?? {};
    const isHeard = lines.some((line) => line.track === track);
    const hasSpeech = result !== undefined && result.segments.length > 0;
    return { track, state, isHeard, hasSpeech };
  });
  const isTranscribing = voices.some(({ state }) => state === 'transcribing');
  const retry = ({ trackId }: Track) => {
    const audioBuffer = retrieveAudioBuffer(trackId);
    if (audioBuffer) void transcribe(trackId, audioBuffer);
  };

  return (
    <>
      <ul className="lyrics-bottom-sheet__voices">
        {voices.map((voice) => (
          <Voice key={voice.track.trackId} {...voice} onRetry={retry} />
        ))}
      </ul>
      {isTranscribing && <TranscriptionProgress download={downloadProgress} />}
      <Lines
        lines={lines}
        hasManyVoices={vocalTracks.length > 1}
        onSeekTo={onSeekTo}
      />
    </>
  );
};

type VoiceProps = {
  track: Track;
  state: TranscriptionState;
  /** Whether any of its words are in the song. */
  isHeard: boolean;
  /** Whether there are any in the recording. */
  hasSpeech: boolean;
  onRetry: (track: Track) => void;
};

const Voice = ({ track, state, isHeard, hasSpeech, onRetry }: VoiceProps) => (
  <li className="lyrics-bottom-sheet__voice">
    <VoiceColor color={track.color} />
    <span className="lyrics-bottom-sheet__filename">{track.fileName}</span>
    {state === 'transcribing' && (
      <LoaderCircle
        className="lyrics-bottom-sheet__spinner"
        size={16}
        aria-label="Transcribing"
      />
    )}
    {state === 'done' && !isHeard && (
      <span className="lyrics-bottom-sheet__note">
        {hasSpeech ? 'All words are cut out' : 'No words found'}
      </span>
    )}
    {state === 'error' && (
      <>
        <span className="lyrics-bottom-sheet__error">Transcription failed</span>
        <Button variant="secondary" onClick={() => onRetry(track)}>
          Retry
        </Button>
      </>
    )}
  </li>
);

const VoiceColor = ({
  color,
  label,
}: {
  color: TrackColor;
  label?: string;
}) => (
  <span
    className="lyrics-bottom-sheet__color"
    style={{ backgroundColor: toCss(color) }}
    role={label && 'img'}
    aria-label={label}
  />
);

const TranscriptionProgress = ({ download }: { download: number | null }) => (
  <div className="lyrics-bottom-sheet__status">
    {download === null ? (
      'Transcribing…'
    ) : (
      <>
        Downloading model… {download}%
        <Progress value={download} />
      </>
    )}
  </div>
);

type LinesProps = {
  lines: readonly SungLine[];
  hasManyVoices: boolean;
  onSeekTo: (time: number) => void;
};

const Lines = ({ lines, hasManyVoices, onSeekTo }: LinesProps) => {
  const currentRef = useRef<HTMLDivElement>(null);
  const current = usePlaybackPosition(
    useCallback((time: number) => countBegun(lines, time) - 1, [lines]),
  );
  const verseStarts = useMemo(() => findVerseStarts(lines), [lines]);

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({
      behavior: 'smooth',
      block: 'center',
    });
  }, [current]);

  if (lines.length === 0) return null;
  return (
    // One stop for Tab. The arrow keys go from word to word.
    <Toolbar.Root className="lyrics-bottom-sheet__lines" aria-label="Words">
      {lines.map((line, index) => (
        <div
          key={index}
          ref={index === current ? currentRef : undefined}
          className="lyrics-bottom-sheet__line"
          data-verse-start={verseStarts.has(index) || undefined}
        >
          {hasManyVoices && (
            <VoiceColor color={line.track.color} label={line.track.fileName} />
          )}
          <Line line={line} onSeekTo={onSeekTo} />
        </div>
      ))}
    </Toolbar.Root>
  );
};

type LineProps = { line: SungLine; onSeekTo: (time: number) => void };

const Line = memo(({ line, onSeekTo }: LineProps) => {
  const { words, text, track } = line;
  // Two numbers in one, because the position gives plain values only.
  const progress = usePlaybackPosition(
    useCallback((time: number) => getProgress(words, time), [words]),
  );
  const begun = Math.floor(progress / 2);
  const isActive = progress % 2 === 1;

  // Whisper may have no times for the words.
  if (words.length === 0) return <p>{text}</p>;
  return (
    <p>
      {words.map((word, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          <Word
            word={word}
            state={
              index >= begun
                ? 'ahead'
                : isActive && index === begun - 1
                  ? 'active'
                  : 'played'
            }
            activeColor={track.color}
            onSeekTo={onSeekTo}
          />
        </Fragment>
      ))}
    </p>
  );
});

type WordProps = {
  word: TranscriptionWord;
  state: 'ahead' | 'active' | 'played';
  activeColor: TrackColor;
  onSeekTo: (time: number) => void;
};

const Word = memo(({ word, state, activeColor, onSeekTo }: WordProps) => {
  const isActive = state === 'active';
  return (
    <Toolbar.Button
      className={`lyrics-bottom-sheet__word lyrics-bottom-sheet__word--${state}`}
      data-ground={isActive ? inkOn(activeColor) : undefined}
      style={isActive ? { color: toCss(activeColor) } : undefined}
      onClick={() => onSeekTo(word.start)}
    >
      {word.text.trim()}
    </Toolbar.Button>
  );
});

/** They are in the order in which they begin. */
function countBegun(items: readonly { start: number }[], time: number): number {
  const ahead = items.findIndex(({ start }) => start > time);
  return ahead < 0 ? items.length : ahead;
}

/** Twice the number of words that have begun, and one more while the last goes on. */
function getProgress(words: readonly TranscriptionWord[], time: number) {
  const begun = countBegun(words, time);
  const isActive = begun > 0 && time < words[begun - 1].end;
  return begun * 2 + (isActive ? 1 : 0);
}

function findVerseStarts(lines: readonly SungLine[]): Set<number> {
  const starts = new Set<number>();
  let end = Infinity;
  for (const [index, line] of lines.entries()) {
    if (line.start - end >= VERSE_PAUSE_S) starts.add(index);
    end = index === 0 ? line.end : Math.max(end, line.end);
  }
  return starts;
}

function toCss({ r, g, b }: TrackColor): string {
  return `rgb(${r},${g},${b})`;
}

export default LyricsBottomSheet;
