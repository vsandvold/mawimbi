import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type ReactNode } from 'react';
import { formatBpm, selectConfidentTempo } from '../rhythm/tempo';
import {
  EFFECT_ORDER,
  MAX_EFFECT_AMOUNT,
  MIN_EFFECT_AMOUNT,
} from '../tracks/EffectsChain';
import { ECHO_SUBDIVISIONS, type EchoSubdivision } from '../tracks/echoSync';
import { type Track } from '../tracks/types';
import BottomSheet from '../../shared/bottomSheet/BottomSheet';
import {
  DrawerTitle,
  getTrackName,
  hasInstrument,
  HistoryButtons,
  type HistoryButtonsProps,
  MIX_NAME,
} from './DrawerHeader';
import DrawerSlider, { type SliderScale } from './DrawerSlider';
import { IconButton } from './EditButtons';
import PartDrawer, {
  type DrawerName,
  PART_DRAWER_HEIGHT_PX,
  PART_DRAWER_SMALL_HEIGHT_PX,
  SliderGrid,
} from './PartDrawer';
import { type useAmountDrag } from './useAmountDrag';
import { useEffectControls } from './useEffectControls';
import { useMixEffectControls } from './useMixEffectControls';
import {
  type FocusStop,
  getNeighbourStop,
  stepFocus,
  WHOLE_MIX,
} from '../selection/trackInFocus';
import { useTrackInFocus } from '../selection/useTrackInFocus';
import { EFFECT_LABELS, SUBDIVISION_LABELS } from '../tracks/effectLabels';
import './EffectsBottomSheet.css';

const AMOUNT_SCALE: SliderScale = {
  min: MIN_EFFECT_AMOUNT,
  max: MAX_EFFECT_AMOUNT,
  zero: MIN_EFFECT_AMOUNT,
  snap: Math.round,
};

type EffectsBottomSheetProps = HistoryButtonsProps & {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  onDrawerChange: (drawer: DrawerName) => void;
  tracks: Track[];
};

/** Effects of the whole mix, or of one track. */
const EffectsBottomSheet = ({
  isOpen,
  onOpenChange,
  onHeightChange,
  onDrawerChange,
  tracks,
  ...history
}: EffectsBottomSheetProps) => {
  const { trackInFocus, isMixInFocus } = useTrackInFocus();
  const track = tracks.find(({ trackId }) => trackId === trackInFocus);
  const drawer = { tracks, onDrawerChange };
  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onHeightChange={onHeightChange}
      title={
        isMixInFocus || !track ? (
          <DrawerTitle name={isMixInFocus ? MIX_NAME : 'Effects'}>
            <span className="part-drawer__subtitle">
              {isMixInFocus && 'All tracks together'}
            </span>
          </DrawerTitle>
        ) : (
          <TrackTitle track={track} />
        )
      }
      snapPoint={PART_DRAWER_HEIGHT_PX}
      smallSnapPoint={PART_DRAWER_SMALL_HEIGHT_PX}
      actions={<HistoryButtons {...history} />}
    >
      {track && isMixInFocus && <MixEffects {...drawer} />}
      {track && !isMixInFocus && (
        <TrackEffects key={track.trackId} track={track} {...drawer} />
      )}
    </BottomSheet>
  );
};

const TrackTitle = ({ track }: { track: Track }) => {
  // Absent, not disabled, when the estimate isn't trustworthy: a track with
  // no confident tempo shows nothing rather than a greyed-out mystery (spec
  // 007 Decision 4). Showing the number when there *is* one also keeps an
  // octave error (2×/½×, endemic to tempo estimators) visible.
  const tempo = selectConfidentTempo(track.tempo);
  return (
    <DrawerTitle name={getTrackName(track)}>
      <span className="part-drawer__subtitle effects-drawer__about">
        {tempo && <span title="Estimated tempo">{formatBpm(tempo.bpm)}</span>}
        {hasInstrument(track) && <span>{track.fileName}</span>}
      </span>
    </DrawerTitle>
  );
};

type EffectsProps = {
  tracks: Track[];
  onDrawerChange: (drawer: DrawerName) => void;
};

const MixEffects = (props: EffectsProps) => (
  <EffectsDrawer
    {...props}
    controls={useMixEffectControls()}
    whose={
      <>
        <span className="effects-drawer__color effects-drawer__color--mix" />
        Mix
      </>
    }
  />
);

const TrackEffects = ({ track, ...props }: EffectsProps & { track: Track }) => {
  const { trackId, tempo, echoSync } = track;
  const { setEchoSubdivision, ...controls } = useEffectControls(
    trackId,
    tempo,
    echoSync,
  );
  const { r, g, b } = track.color;
  return (
    <EffectsDrawer
      {...props}
      controls={controls}
      whose={
        <>
          <span
            className="effects-drawer__color"
            style={{ backgroundColor: `rgb(${r},${g},${b})` }}
          />
          Track {props.tracks.indexOf(track) + 1} of {props.tracks.length}
        </>
      }
      // Same gate as the tempo in the title: without one there is nothing to
      // sync to, and a dead control would be a mystery rather than an
      // explanation (spec 007 Goal 5).
      actions={
        selectConfidentTempo(tempo) && (
          <EchoSubdivisions
            selected={echoSync ?? null}
            onSelect={setEchoSubdivision}
          />
        )
      }
    />
  );
};

type EffectsDrawerProps = EffectsProps & {
  controls: ReturnType<typeof useAmountDrag>;
  whose: ReactNode;
  actions?: ReactNode;
};

const EffectsDrawer = ({
  tracks,
  onDrawerChange,
  controls,
  whose,
  actions,
}: EffectsDrawerProps) => (
  <PartDrawer
    className="effects-drawer"
    drawer="effects"
    onDrawerChange={onDrawerChange}
    path={<StopPath tracks={tracks}>{whose}</StopPath>}
    actions={actions}
  >
    <SliderGrid>
      {EFFECT_ORDER.map((effectId) => (
        <DrawerSlider
          key={effectId}
          label={EFFECT_LABELS[effectId]}
          value={controls.amounts[effectId]}
          scale={AMOUNT_SCALE}
          format={(amount) => String(Math.round(amount))}
          onChange={(amount) => controls.drag(effectId, amount)}
          onCommit={() => controls.commit(effectId)}
          onCancel={() => controls.cancel(effectId)}
          onStep={(direction) => controls.step(effectId, direction)}
        />
      ))}
    </SliderGrid>
  </PartDrawer>
);

type StopPathProps = { tracks: Track[]; children: ReactNode };

/** Goes through the same as a swipe right of the beam: the mix, and each track. */
const StopPath = ({ tracks, children }: StopPathProps) => {
  const stops: FocusStop[] = [
    WHOLE_MIX,
    ...tracks.map(({ trackId }) => trackId),
  ];
  const previous = getNeighbourStop(stops, 'previous');
  return (
    <>
      <IconButton
        title={previous === WHOLE_MIX ? MIX_NAME : 'Previous track'}
        onClick={() => stepFocus(stops, 'previous')}
        disabled={previous === null}
      >
        <ChevronLeft />
      </IconButton>
      <div className="effects-drawer__whose">{children}</div>
      <IconButton
        title="Next track"
        onClick={() => stepFocus(stops, 'next')}
        disabled={getNeighbourStop(stops, 'next') === null}
      >
        <ChevronRight />
      </IconButton>
    </>
  );
};

type EchoSubdivisionsProps = {
  selected: EchoSubdivision | null;
  onSelect: (subdivision: EchoSubdivision | null) => void;
};

const EchoSubdivisions = ({ selected, onSelect }: EchoSubdivisionsProps) => (
  <div className="effects-drawer__sync" role="group" aria-label="Echo sync">
    <span className="effects-drawer__sync-label">Echo</span>
    {ECHO_SUBDIVISIONS.map((subdivision) => {
      const isSelected = subdivision === selected;
      return (
        <button
          key={subdivision}
          type="button"
          className="part-drawer__button part-drawer__button--icon"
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
