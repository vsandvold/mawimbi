import classNames from 'classnames';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '../../shared/ui/button';
import { Slider } from '../../shared/ui/slider';
import { formatBpm, selectConfidentTempo } from '../rhythm/tempo';
import {
  EFFECT_ORDER,
  MAX_EFFECT_AMOUNT,
  MIN_EFFECT_AMOUNT,
  type EffectAmounts,
  type EffectId,
} from '../tracks/EffectsChain';
import { ECHO_SUBDIVISIONS, type EchoSubdivision } from '../tracks/echoSync';
import { MAX_SEMITONES, MIN_SEMITONES, ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track, type TrackId } from '../tracks/types';
import BottomSheet from '../../shared/bottomSheet/BottomSheet';
import {
  getInstrumentDisplayName,
  getInstrumentIcon,
} from '../classification/instrumentIcons';
import { useEffectControls } from './useEffectControls';
import { useMixEffectControls } from './useMixEffectControls';
import { usePitchControl } from './usePitchControl';
import {
  type FocusStop,
  getNeighbourStop,
  stepFocus,
  WHOLE_MIX,
} from '../selection/trackInFocus';
import { useTrackInFocus } from '../selection/useTrackInFocus';
import { EFFECT_LABELS, SUBDIVISION_LABELS } from '../tracks/effectLabels';
import './EffectsBottomSheet.css';

// Five rows, which the drawer clips if they do not fit. Measured in
// `e2e/effects-drawer.spec.ts`.
const SMALL_SNAP_POINT_PX = 196;

type EffectsBottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  tracks: Track[];
};

const EffectsBottomSheet = ({
  isOpen,
  onOpenChange,
  onHeightChange,
  tracks,
}: EffectsBottomSheetProps) => (
  <BottomSheet
    isOpen={isOpen}
    onOpenChange={onOpenChange}
    onHeightChange={onHeightChange}
    title="Effects"
    smallSnapPoint={SMALL_SNAP_POINT_PX}
  >
    <EffectsBottomSheetContent tracks={tracks} />
  </BottomSheet>
);

type EffectsBottomSheetContentProps = {
  tracks: Track[];
};

const EffectsBottomSheetContent = ({
  tracks,
}: EffectsBottomSheetContentProps) => {
  const { trackInFocus, isMixInFocus } = useTrackInFocus();
  const activeTrack = tracks.find(({ trackId }) => trackId === trackInFocus);

  if (!activeTrack) return null;

  return (
    <div className="effects-bottom-sheet">
      <div className="effects-bottom-sheet__header">
        {isMixInFocus ? (
          <div className="effects-bottom-sheet__identity">
            <span className="effects-bottom-sheet__color effects-bottom-sheet__color--mix" />
            <span className="effects-bottom-sheet__filename">
              The whole mix
            </span>
          </div>
        ) : (
          <TrackIdentity track={activeTrack} />
        )}
        <StopButtons tracks={tracks} />
      </div>
      {isMixInFocus ? (
        <MixEffects />
      ) : (
        <TrackEffects key={activeTrack.trackId} track={activeTrack} />
      )}
    </div>
  );
};

const TrackIdentity = ({ track }: { track: Track }) => {
  const { r, g, b } = track.color;
  // Absent, not disabled, when the estimate isn't trustworthy: a track with
  // no confident tempo shows nothing rather than a greyed-out mystery (spec
  // 007 Decision 4). Showing the number when there *is* one also keeps an
  // octave error (2×/½×, endemic to tempo estimators) visible.
  const tempo = selectConfidentTempo(track.tempo);
  return (
    <div className="effects-bottom-sheet__identity">
      <span
        className="effects-bottom-sheet__color"
        style={{ backgroundColor: `rgb(${r},${g},${b})` }}
      />
      <span
        className="effects-bottom-sheet__instrument"
        title={
          track.instrument
            ? getInstrumentDisplayName(track.instrument)
            : undefined
        }
      >
        {getInstrumentIcon(track.instrument)}
      </span>
      <span className="effects-bottom-sheet__filename">{track.fileName}</span>
      {tempo && (
        <span className="effects-bottom-sheet__tempo" title="Estimated tempo">
          {formatBpm(tempo.bpm)}
        </span>
      )}
    </div>
  );
};

/** Goes through the same as a swipe right of the beam: the mix, and each track. */
const StopButtons = ({ tracks }: { tracks: Track[] }) => {
  const stops: FocusStop[] = [
    WHOLE_MIX,
    ...tracks.map(({ trackId }) => trackId),
  ];
  const previous = getNeighbourStop(stops, 'previous');
  return (
    <div className="effects-bottom-sheet__nav">
      <Button
        variant="outline"
        size="icon"
        title={previous === WHOLE_MIX ? 'The whole mix' : 'Previous track'}
        onClick={() => stepFocus(stops, 'previous')}
        disabled={previous === null}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="outline"
        size="icon"
        title="Next track"
        onClick={() => stepFocus(stops, 'next')}
        disabled={getNeighbourStop(stops, 'next') === null}
      >
        <ChevronRight />
      </Button>
    </div>
  );
};

const MixEffects = () => <EffectSliders {...useMixEffectControls()} />;

const TrackEffects = ({ track }: { track: Track }) => {
  const { trackId, tempo, echoSync, pitchSemitones = ORIGINAL_PITCH } = track;
  const { setEchoSubdivision, endDrag, ...controls } = useEffectControls(
    trackId,
    tempo,
    echoSync,
  );
  return (
    <>
      <EffectSliders
        {...controls}
        onDragEnd={endDrag}
        // Same gate as the BPM badge above — no confident tempo means the
        // subdivision control is *absent*, not disabled: there is nothing to
        // sync to, and a dead control would be a mystery rather than an
        // explanation (spec 007 Goal 5).
        echoControl={
          selectConfidentTempo(tempo) && (
            <EchoSubdivisions
              selected={echoSync ?? null}
              onSelect={setEchoSubdivision}
            />
          )
        }
      />
      <PitchStepper trackId={trackId} semitones={pitchSemitones} />
    </>
  );
};

type EffectSlidersProps = {
  amounts: EffectAmounts;
  updateAmount: (effectId: EffectId, amount: number) => void;
  commitAmount: (effectId: EffectId, amount: number) => void;
  onDragEnd?: () => void;
  /** Shares the row of Echo. */
  echoControl?: ReactNode;
};

const EffectSliders = ({
  amounts,
  updateAmount,
  commitAmount,
  onDragEnd,
  echoControl = null,
}: EffectSlidersProps) => {
  const canShowSync = echoControl !== null;
  const [isDragging, setIsDragging] = useState(false);
  const [canSync, setCanSync] = useState(canShowSync);

  // Mounting the control narrows the Echo slider, and Radix caches the
  // slider's bounding rect at slide *start*, clearing it only at slide end —
  // so an estimate landing mid-drag would leave the rest of that gesture
  // mapping pointer→value through the stale, wider rect, committing ~66 when
  // the user releases at the visible right end. Analysis takes tens of
  // seconds after upload, so "the estimate arrives while the user is already
  // fiddling with Echo" is an ordinary first-minute sequence rather than a
  // contrived one. Holding the layout until the gesture ends costs nothing:
  // the control appears a fraction of a second later than it could have
  // (`/code-review` on PR #582).
  useEffect(() => {
    if (!isDragging) setCanSync(canShowSync);
  }, [canShowSync, isDragging]);

  const isSyncRow = (effectId: EffectId) => effectId === 'echo' && canSync;

  // Primary button only: a right-click's pointerup is swallowed by the
  // context menu, so the drag would never be marked finished (CLAUDE.md's
  // pointer-lifecycle pattern, as in useChannelControls).
  const startDrag = (event: React.PointerEvent) => {
    if (event.button === 0) setIsDragging(true);
  };

  const finishDrag = () => {
    setIsDragging(false);
    onDragEnd?.();
  };

  return (
    // Preview-overlay teardown follows the pointer lifecycle, not slider
    // value events — same reason as Channel.tsx's volume-fader focus:
    // Radix's onValueCommit doesn't fire when a drag releases back at the
    // value it started from (useEffectControls.ts, endDrag). One wrapper
    // for every slider is enough since only one can be dragged by a given
    // pointer at a time.
    <div
      className="effects-bottom-sheet__sliders"
      onPointerDown={startDrag}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onLostPointerCapture={finishDrag}
    >
      {EFFECT_ORDER.map((effectId) => (
        // A `<div>`, not a `<label>`: a `<button>` is labelable, so a label
        // wrapping this row resolves its *control* to the first subdivision
        // button, and a click anywhere in the label that isn't interactive
        // content then fires a synthetic click on it. Radix's slider root is
        // a `<span role="slider">` — not interactive content — so every Echo
        // slider click and drag toggled sync (`/code-review` on PR #582,
        // reproduced in Chromium). Nothing is lost: a label never associated
        // with the slider either, for the same reason a span isn't labelable,
        // so it was decorative before it was harmful. Each Slider carries its
        // own `aria-label`.
        <div
          key={effectId}
          className={classNames('effects-bottom-sheet__effect', {
            'effects-bottom-sheet__effect--synced': isSyncRow(effectId),
          })}
        >
          <span className="effects-bottom-sheet__effect-label">
            {EFFECT_LABELS[effectId]}
          </span>
          <Slider
            aria-label={`${EFFECT_LABELS[effectId]} amount`}
            value={[amounts[effectId]]}
            min={MIN_EFFECT_AMOUNT}
            max={MAX_EFFECT_AMOUNT}
            onValueChange={(values) => updateAmount(effectId, values[0])}
            onValueCommit={(values) => commitAmount(effectId, values[0])}
          />
          {isSyncRow(effectId) && echoControl}
        </div>
      ))}
    </div>
  );
};

type PitchStepperProps = {
  trackId: TrackId;
  semitones: number;
};

const PitchStepper = ({ trackId, semitones }: PitchStepperProps) => {
  const { isRendering, setSemitones } = usePitchControl(trackId);
  return (
    <div
      className="effects-bottom-sheet__pitch"
      role="group"
      aria-label="Pitch"
      aria-busy={isRendering}
    >
      <span className="effects-bottom-sheet__effect-label">Pitch</span>
      <button
        type="button"
        className="effects-bottom-sheet__pitch-button"
        title="Lower pitch"
        disabled={semitones <= MIN_SEMITONES}
        onClick={() => setSemitones(semitones - 1)}
      >
        <Minus size={16} />
      </button>
      <button
        type="button"
        className="effects-bottom-sheet__pitch-button effects-bottom-sheet__pitch-value"
        title="Reset pitch"
        onClick={() => setSemitones(ORIGINAL_PITCH)}
      >
        {formatSemitones(semitones)}
      </button>
      <button
        type="button"
        className="effects-bottom-sheet__pitch-button"
        title="Raise pitch"
        disabled={semitones >= MAX_SEMITONES}
        onClick={() => setSemitones(semitones + 1)}
      >
        <Plus size={16} />
      </button>
      {isRendering && (
        <span className="effects-bottom-sheet__pitch-progress" role="status">
          Shifting…
        </span>
      )}
    </div>
  );
};

function formatSemitones(semitones: number): string {
  if (semitones === ORIGINAL_PITCH) return '0';
  return semitones > 0 ? `+${semitones}` : `−${-semitones}`;
}

type EchoSubdivisionsProps = {
  selected: EchoSubdivision | null;
  onSelect: (subdivision: EchoSubdivision | null) => void;
};

// Shares the Echo row rather than taking a row of its own: `.bottom-sheet`
// clips instead of scrolling, and four macro rows plus the header already
// fill the 160px small snap — a fifth row disappeared off the bottom the
// last time one was added (`/code-review` on PR #578; the invariant is
// measured in `e2e/track-effects.spec.ts`).
const EchoSubdivisions = ({ selected, onSelect }: EchoSubdivisionsProps) => (
  <div
    className="effects-bottom-sheet__sync"
    role="group"
    aria-label="Echo sync"
  >
    {ECHO_SUBDIVISIONS.map((subdivision) => {
      const isSelected = subdivision === selected;
      return (
        <button
          key={subdivision}
          type="button"
          className="effects-bottom-sheet__sync-option"
          aria-pressed={isSelected}
          title={`Echo in ${SUBDIVISION_LABELS[subdivision].name}`}
          // Tapping the selected one turns sync off — the control is its own
          // on/off, so there is no separate toggle to keep in step with it.
          onClick={() => onSelect(isSelected ? null : subdivision)}
        >
          {SUBDIVISION_LABELS[subdivision].glyph}
        </button>
      );
    })}
  </div>
);

export default EffectsBottomSheet;
