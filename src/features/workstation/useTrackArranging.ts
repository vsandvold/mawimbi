import { useState } from 'react';
import { getTiming, type Part, type Span } from '../arrange/arrangeParts';
import {
  placeSelection,
  repeatNotes,
  type Selection,
  trimEnd,
  trimStart,
} from '../arrange/arrangeTrack';
import {
  fadeParts,
  type FadeKind,
  isFaded,
  unfadeParts,
} from '../arrange/fades';
import { type TrackWidth } from '../arrange/noteSelection';
import {
  findBeatIndex,
  findNearestBeat,
  getBeatLength,
  getPeriod,
} from '../arrange/songBeats';
import { usePlaybackPosition } from '../playback/usePlaybackPosition';
import { usePlaybackService } from '../playback/usePlaybackService';
import { type Clip } from '../tracks/clips';

/** Off the beat, ‹ and › move by this much. */
export const FINE_STEP_S = 0.1;

type TrackArrangingOptions = {
  part: Part;
  selection: Selection;
  /** What is selected, as it is heard. */
  span: Span;
  width: TrackWidth;
  /** If the selection was counted in beats, how long they are. */
  counted: Span | null;
  beats: readonly number[];
  isOnBeat: boolean;
  /** Stores the clips. The selection is then `shift` later than it was. */
  onEdit: (clips: Clip[] | null, shift: number, selection: Selection) => void;
  onSeekTo: (time: number) => void;
};

/** What is about to be moved or copied. It stays while the beam moves on. */
type Placing = {
  isCopy: boolean;
  selection: Selection;
  span: Span;
  width: TrackWidth;
  clips: readonly Clip[];
};

/** Repeats, places, trims and fades what is selected in a track. */
export function useTrackArranging({
  part,
  selection,
  span,
  width,
  counted,
  beats,
  isOnBeat,
  onEdit,
  onSeekTo,
}: TrackArrangingOptions) {
  const playback = usePlaybackService();
  const [asked, setAsked] = useState<Placing | null>(null);
  // An undo takes away what was to be placed.
  const placing = asked?.clips === part.clips ? asked : null;
  const timing = getTiming(getBeatLength(beats, span.start), isOnBeat);

  const placeStart = placing?.span.start ?? 0;
  const shift = usePlaybackPosition((time) => {
    if (!placing) return 0;
    const target = isOnBeat ? beats[findBeatIndex(beats, time)] : time;
    // It keeps its place within the beat.
    const anchor = isOnBeat ? findNearestBeat(beats, placeStart)! : placeStart;
    return Math.max(target - anchor, -placeStart);
  });

  const getRepeatPeriod = () => {
    const { start, end } = counted ?? span;
    const isExact = counted !== null || !isOnBeat;
    const stepBeats = width === 'note' ? 0.5 : 1;
    const length = isExact
      ? end - start
      : getPeriod(beats, start, end - start, stepBeats);
    return { start, length };
  };

  const repeat = () => {
    const period = getRepeatPeriod();
    const clips = repeatNotes(part, selection, period, 1, timing);
    // On to the copy, so that the next tap adds one more.
    onEdit(clips, period.length, selection);
  };

  const place = () => {
    if (!placing) return;
    const { isCopy, selection } = placing;
    const isAdded = placing.width === 'note';
    const options = { shift, isCopy, isAdded };
    const clips = placeSelection(part, selection, options, timing);
    setAsked(null);
    onEdit(clips, shift, selection);
  };

  const getTimeHere = () => {
    const { transportTime: time } = playback;
    return isOnBeat ? findNearestBeat(beats, time)! : time;
  };

  const toggleFade = (kind: FadeKind) => {
    const change = isFaded([part], span, kind, timing)
      ? unfadeParts
      : fadeParts;
    const [clips] = change([part], span, kind, timing);
    onEdit(clips, 0, selection);
  };

  return {
    placing: placing && {
      isCopy: placing.isCopy,
      span: { start: placeStart + shift, end: placing.span.end + shift },
    },
    startPlacing: (isCopy: boolean) =>
      setAsked({ isCopy, selection, span, width, clips: part.clips }),
    cancelPlacing: () => setAsked(null),
    place,
    /** To the beat before or after, while something is to be placed. */
    stepPlace: (direction: -1 | 1) => {
      const { transportTime: time } = playback;
      const index = findBeatIndex(beats, time) + direction;
      const target = isOnBeat ? beats[index] : time + direction * FINE_STEP_S;
      if (target === undefined) return;
      playback.pause();
      onSeekTo(Math.max(0, target));
    },
    repeat,
    isFadedIn: isFaded([part], span, 'in', timing),
    isFadedOut: isFaded([part], span, 'out', timing),
    toggleFade,
    startHere: () =>
      onEdit(trimStart(part, getTimeHere(), timing), 0, selection),
    endHere: () => onEdit(trimEnd(part, getTimeHere(), timing), 0, selection),
  };
}
