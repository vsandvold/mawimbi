import { type CSSProperties } from 'react';
import {
  GripVertical,
  Headphones,
  Loader2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Slider, type SliderScale } from '../../shared/ui/slider';
import { Button } from '../../shared/ui/button';
import { inkOn, mixOver } from '../../shared/ink';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../shared/ui/dropdown-menu';
import classNames from 'classnames';
import { useClassificationService } from '../classification/useClassificationService';
import {
  FALLBACK_LABEL,
  type InstrumentLabel,
} from '../classification/instrumentLabels';
import { resolveInstrument } from '../classification/resolveInstrument';
import { getTrackName } from '../classification/trackName';
import { type Track } from '../tracks/types';
import { CHOOSE_INSTRUMENT } from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import './Channel.css';
import {
  getInstrumentDisplayName,
  getInstrumentIcon,
  SELECTABLE_INSTRUMENTS,
} from '../classification/instrumentIcons';
import { useChannelControls } from './useChannelControls';

type ChannelProps = {
  dragHandleProps?: Record<string, unknown>;
  isInstrumentDropdownOpen?: boolean;
  isMuted: boolean;
  onInstrumentDropdownOpenChange?: (open: boolean) => void;
  track: Track;
};

const PERCENT_DIVISOR = 100;
const VOLUME_SCALE: SliderScale = { min: 0, max: 100, zero: 0, step: 1 };
const formatVolume = String;
const PRIMARY_POINTER_BUTTON = 0;
/** `--row` in both themes, 0 to 255. */
const LIGHT_ROW = 0.9 * 255;
const DARK_ROW = 0.13 * 255;

const Channel = ({
  isMuted,
  isInstrumentDropdownOpen,
  onInstrumentDropdownOpenChange,
  track,
  dragHandleProps = {},
}: ChannelProps) => {
  const { trackId, color } = track;
  const edit = useProjectEdit();

  const {
    volume,
    mute,
    solo,
    startFocus,
    endFocus,
    updateVolume,
    commitVolume,
    cycleState,
  } = useChannelControls(trackId);

  const { getClassification, getClassificationState, downloadProgress } =
    useClassificationService();
  const classificationState = getClassificationState(trackId);
  const instrument =
    resolveInstrument(track, getClassification(trackId)) ??
    (classificationState === 'error' ? FALLBACK_LABEL : undefined);
  const isDownloading =
    classificationState === 'classifying' && downloadProgress !== null;
  const isClassifying = classificationState === 'classifying';

  const handleSelectInstrument = (label: InstrumentLabel) => {
    edit([[CHOOSE_INSTRUMENT, { trackId, instrument: label }]]);
  };

  const handleFocusPointerDown = (event: React.PointerEvent) => {
    // Non-primary presses (right/middle click) open the context menu,
    // which swallows the matching pointerup — never start a focus that
    // nothing can end.
    if (event.button !== PRIMARY_POINTER_BUTTON) return;
    startFocus();
  };

  const { r, g, b } = color;
  const channelOpacity = isMuted || mute ? 0 : convertToOpacity(volume);
  const hasWhiteInk = (row: number) =>
    inkOn(mixOver(color, channelOpacity, row)) === 'white';

  return (
    <div
      className={classNames('channel', {
        'channel--white-on-light': hasWhiteInk(LIGHT_ROW),
        'channel--white-on-dark': hasWhiteInk(DARK_ROW),
      })}
      style={
        {
          '--track': `rgb(${r}, ${g}, ${b})`,
          '--shown': `${PERCENT_DIVISOR * channelOpacity}%`,
        } as CSSProperties
      }
    >
      <DropdownMenu
        modal={false}
        open={isInstrumentDropdownOpen}
        onOpenChange={onInstrumentDropdownOpenChange}
      >
        <DropdownMenuTrigger asChild disabled={isClassifying}>
          <Button
            variant="ghost"
            size="icon"
            className="channel__instrument"
            title={
              isDownloading
                ? `Downloading model: ${downloadProgress}%`
                : instrument
                  ? getInstrumentDisplayName(instrument)
                  : undefined
            }
          >
            {isClassifying ? (
              isDownloading ? (
                <span className="channel__download-progress">
                  {downloadProgress}%
                </span>
              ) : (
                <Loader2 className="animate-spin" />
              )
            ) : (
              instrument !== undefined && getInstrumentIcon(instrument)
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start">
          {SELECTABLE_INSTRUMENTS.map((label) => (
            <DropdownMenuItem
              key={label}
              className={classNames('channel__instrument-option', {
                'channel__instrument-option--selected': instrument === label,
              })}
              onSelect={() => handleSelectInstrument(label)}
            >
              {getInstrumentIcon(label)}
              <span>{getInstrumentDisplayName(label)}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="tinted"
        size="icon"
        aria-pressed={mute || solo}
        title={getChannelStateTitle(mute, solo)}
        onClick={cycleState}
      >
        {getChannelStateIcon(mute, solo)}
      </Button>
      {/* Focus follows the pointer lifecycle, not slider value events —
          why: see useChannelControls. The terminal events bubble here from
          the slider; lostpointercapture covers interruptions
          (OS focus steal) that deliver neither up nor cancel. */}
      <div
        className="channel__volume"
        onPointerDown={handleFocusPointerDown}
        onPointerUp={endFocus}
        onPointerCancel={endFocus}
        onLostPointerCapture={endFocus}
      >
        <Slider
          className="channel__slider"
          label={`Volume of ${getTrackName(track)}`}
          value={volume}
          scale={VOLUME_SCALE}
          format={formatVolume}
          onChange={updateVolume}
          onCommit={commitVolume}
          onCancel={updateVolume}
        />
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="channel__move"
        title="Move"
        {...dragHandleProps}
      >
        <GripVertical />
      </Button>
    </div>
  );
};

function getChannelStateIcon(mute: boolean, solo: boolean) {
  if (solo) return <Headphones />;
  if (mute) return <VolumeX />;
  return <Volume2 />;
}

function getChannelStateTitle(mute: boolean, solo: boolean) {
  if (solo) return 'Solo';
  if (mute) return 'Muted';
  return 'On';
}

function convertToOpacity(value: number): number {
  return parseFloat((value / PERCENT_DIVISOR).toFixed(2));
}

export default Channel;
