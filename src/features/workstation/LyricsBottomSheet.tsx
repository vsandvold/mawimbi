import { useCallback, useEffect, useMemo, useRef } from 'react';
import { LoaderCircle } from 'lucide-react';
import { arrangeLyrics } from '../arrange/arrangeTimes';
import { useClassificationService } from '../classification/useClassificationService';
import { resolveInstrument } from '../classification/resolveInstrument';
import { usePlaybackService } from '../playback/usePlaybackService';
import { useClips } from '../tracks/useClips';
import { useTrackService } from '../tracks/useTrackService';
import { useTranscriptionService } from '../transcription/useTranscriptionService';
import { type Track, type TrackId } from '../tracks/types';
import type {
  TranscriptionSegment,
  TranscriptionWord,
} from '../transcription/types';
import type { TranscriptionState } from '../transcription/TranscriptionService';
import type { TrackColor } from '../tracks/types';
import { Button } from '../../shared/ui/button';
import { Progress } from '../../shared/ui/progress';
import BottomSheet, {
  type HistoryControls,
} from '../../shared/bottomSheet/BottomSheet';
import './LyricsBottomSheet.css';

const VOCALS_LABEL = 'vocals';

type LyricsBottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  history: HistoryControls;
  onSeekTo: (time: number) => void;
  tracks: Track[];
};

const LyricsBottomSheet = ({
  isOpen,
  onOpenChange,
  onHeightChange,
  history,
  onSeekTo,
  tracks,
}: LyricsBottomSheetProps) => {
  const classification = useClassificationService();
  const playback = usePlaybackService();
  const trackService = useTrackService();
  const transcription = useTranscriptionService();
  const vocalTracks = tracks.filter(
    (track) =>
      resolveInstrument(
        track,
        classification.getClassification(track.trackId),
      ) === VOCALS_LABEL,
  );
  const vocalTrackIds = vocalTracks.map((track) => track.trackId).join(',');

  const handleTranscribe = useCallback(
    (trackId: TrackId) => {
      const audioBuffer = trackService.retrieveAudioBuffer(trackId);
      if (!audioBuffer) return;
      // Fire-and-forget — state is tracked via signals
      transcription.transcribe(trackId, audioBuffer);
    },
    // trackService and transcription are stable refs from context
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Load cached transcriptions from IndexedDB for the tracks on screen.
  //
  // Keyed on which tracks are vocal, not just on `isOpen`: a track becomes
  // vocal the moment its classification lands, which on a fresh load routinely
  // happens *after* the sheet was opened. Loading only on open left those
  // tracks showing a Transcribe button with their persisted lyrics still in
  // IndexedDB. `vocalTrackIds` is a joined string so the dep is stable across
  // the renders where the set hasn't changed.
  useEffect(() => {
    if (!isOpen) return;
    for (const track of vocalTracks) {
      if (transcription.getTranscriptionState(track.trackId) === 'idle') {
        transcription.loadCachedTranscription(track.trackId);
      }
    }
    // vocalTracks is derived from vocalTrackIds; transcription is a stable ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, vocalTrackIds]);

  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onHeightChange={onHeightChange}
      title="Lyrics"
      history={history}
    >
      {vocalTracks.length === 0 ? (
        <p className="lyrics-bottom-sheet__empty">No vocal tracks detected</p>
      ) : (
        <ul className="lyrics-bottom-sheet__list">
          {vocalTracks.map((track) => (
            <TrackTranscription
              key={track.trackId}
              track={track}
              state={transcription.getTranscriptionState(track.trackId)}
              segments={transcription.getTranscription(track.trackId)?.segments}
              downloadProgress={transcription.downloadProgress}
              transportTime={playback.transportTime}
              onTranscribe={handleTranscribe}
              onSeekTo={onSeekTo}
            />
          ))}
        </ul>
      )}
    </BottomSheet>
  );
};

// --- Per-track transcription row ---

type TrackTranscriptionProps = {
  track: Track;
  state: TranscriptionState;
  segments: TranscriptionSegment[] | undefined;
  downloadProgress: number | null;
  transportTime: number;
  onTranscribe: (trackId: TrackId) => void;
  onSeekTo: (time: number) => void;
};

const TrackTranscription = ({
  track,
  state,
  segments,
  downloadProgress,
  transportTime,
  onTranscribe,
  onSeekTo,
}: TrackTranscriptionProps) => {
  const handleClick = useCallback(() => {
    onTranscribe(track.trackId);
  }, [onTranscribe, track.trackId]);

  const clips = useClips(track);
  const lines = useMemo(
    () => segments && arrangeLyrics(segments, clips, track.duration),
    [segments, clips, track.duration],
  );

  return (
    <li className="lyrics-bottom-sheet__item">
      <div className="lyrics-bottom-sheet__header">
        <span
          className="lyrics-bottom-sheet__color"
          style={{
            backgroundColor: `rgb(${track.color.r},${track.color.g},${track.color.b})`,
          }}
        />
        <span className="lyrics-bottom-sheet__filename">{track.fileName}</span>
        <TrackAction state={state} onClick={handleClick} />
      </div>
      <TrackContent
        state={state}
        hasSpeech={segments !== undefined && segments.length > 0}
        lines={lines}
        downloadProgress={downloadProgress}
        transportTime={transportTime}
        trackColor={track.color}
        onSeekTo={onSeekTo}
      />
    </li>
  );
};

// --- Action button per state ---

type TrackActionProps = {
  state: TranscriptionState;
  onClick: () => void;
};

const TrackAction = ({ state, onClick }: TrackActionProps) => {
  if (state === 'transcribing') {
    return (
      <LoaderCircle
        className="lyrics-bottom-sheet__spinner"
        size={16}
        aria-label="Transcribing"
      />
    );
  }

  if (state === 'error') {
    return (
      <Button variant="outline" size="sm" onClick={onClick}>
        Retry
      </Button>
    );
  }

  if (state === 'done') {
    return null;
  }

  // idle
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      Transcribe
    </Button>
  );
};

// --- Content area per state ---

type TrackContentProps = {
  state: TranscriptionState;
  /** In the recording, whether or not it is still played. */
  hasSpeech: boolean;
  /** What is sung, in seconds of the song. */
  lines: TranscriptionSegment[] | undefined;
  downloadProgress: number | null;
  transportTime: number;
  trackColor: TrackColor;
  onSeekTo: (time: number) => void;
};

const TrackContent = ({
  state,
  hasSpeech,
  lines,
  downloadProgress,
  transportTime,
  trackColor,
  onSeekTo,
}: TrackContentProps) => {
  if (state === 'transcribing') {
    const showProgress = downloadProgress !== null;
    return (
      <div className="lyrics-bottom-sheet__status">
        {showProgress ? (
          <>
            <span className="lyrics-bottom-sheet__status-text">
              Downloading model… {Math.round(downloadProgress)}%
            </span>
            <Progress value={downloadProgress} />
          </>
        ) : (
          <span className="lyrics-bottom-sheet__status-text">
            Transcribing…
          </span>
        )}
      </div>
    );
  }

  if (state === 'error') {
    return (
      <p className="lyrics-bottom-sheet__error">
        Transcription failed. Click Retry to try again.
      </p>
    );
  }

  if (state === 'done' && lines) {
    if (lines.length === 0) {
      return (
        <p className="lyrics-bottom-sheet__no-speech">
          {hasSpeech ? 'All words are cut out' : 'No speech detected'}
        </p>
      );
    }
    return (
      <div className="lyrics-bottom-sheet__segments">
        {lines.map((segment, index) => (
          <SegmentPhrases
            key={index}
            segment={segment}
            transportTime={transportTime}
            trackColor={trackColor}
            onSeekTo={onSeekTo}
          />
        ))}
      </div>
    );
  }

  // idle
  return null;
};

// --- Segment with phrase line breaks ---

// Gap between words (in seconds) that indicates a new phrase
const PHRASE_GAP_THRESHOLD_SECONDS = 0.3;

function groupWordsIntoPhrases(
  words: TranscriptionWord[],
): TranscriptionWord[][] {
  if (words.length === 0) return [];

  const phrases: TranscriptionWord[][] = [];
  let currentPhrase: TranscriptionWord[] = [words[0]];

  for (let i = 1; i < words.length; i++) {
    const gap = words[i].start - words[i - 1].end;

    if (gap >= PHRASE_GAP_THRESHOLD_SECONDS) {
      phrases.push(currentPhrase);
      currentPhrase = [];
    }

    currentPhrase.push(words[i]);
  }

  if (currentPhrase.length > 0) {
    phrases.push(currentPhrase);
  }

  return phrases;
}

function wordClassName(word: TranscriptionWord, transportTime: number): string {
  const base = 'lyrics-bottom-sheet__word';
  const isActive = transportTime >= word.start && transportTime < word.end;
  const isPlayed = transportTime > word.start;

  if (isActive) return `${base} ${base}--active`;
  if (isPlayed) return `${base} ${base}--played`;
  return base;
}

type SegmentPhrasesProps = {
  segment: TranscriptionSegment;
  transportTime: number;
  trackColor: TrackColor;
  onSeekTo: (time: number) => void;
};

const SegmentPhrases = ({
  segment,
  transportTime,
  trackColor,
  onSeekTo,
}: SegmentPhrasesProps) => {
  const activeWordRef = useRef<HTMLSpanElement>(null);

  // Auto-scroll to keep the active word centered in the bottom sheet
  useEffect(() => {
    if (activeWordRef.current?.scrollIntoView) {
      activeWordRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [transportTime]);

  // Fall back to full text when word-level timestamps are unavailable
  if (segment.words.length === 0) {
    return <p className="lyrics-bottom-sheet__segment">{segment.text}</p>;
  }

  const phrases = groupWordsIntoPhrases(segment.words);

  return (
    <div className="lyrics-bottom-sheet__segment">
      {phrases.map((phrase, phraseIndex) => (
        <p key={phraseIndex} className="lyrics-bottom-sheet__phrase">
          {phrase.map((word, wordIndex) => {
            const isActive =
              transportTime >= word.start && transportTime < word.end;
            const style = isActive
              ? {
                  color: `rgb(${trackColor.r},${trackColor.g},${trackColor.b})`,
                }
              : undefined;
            return (
              <span
                key={wordIndex}
                ref={isActive ? activeWordRef : undefined}
                role="button"
                className={wordClassName(word, transportTime)}
                style={style}
                onClick={() => onSeekTo(word.start)}
              >
                {wordIndex > 0 ? ' ' : ''}
                {word.text}
              </span>
            );
          })}
        </p>
      ))}
    </div>
  );
};

export default LyricsBottomSheet;
