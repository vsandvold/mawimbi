import { Copy, Maximize2, Minus, X } from 'lucide-react';
import { useState } from 'react';
import useMessage from '../../shared/message';
import { Button } from '../../shared/ui/button';
import { Slider } from '../../shared/ui/slider';
import { FLOW_KNOB_GROUPS, FLOW_KNOBS, type FlowKnobGroup } from './flowKnobs';
import { type FlowParamKey, type FlowParams } from './flowParams';
import { useFlowTuning } from './useFlowTuning';
import '../workstation/scrubber/TuningOverlay.css';
import './FlowTuningOverlay.css';

/** Enough for every slider's step, and hides the noise of binary fractions. */
const EXPORT_PRECISION = 4;

/**
 * The app's tuning overlay with the parameters of String mode (spec 010,
 * decision 13). The view reads the values itself, before every frame.
 */
const FlowTuningOverlay = () => {
  const { params, close, setValue } = useFlowTuning();
  const [isMinimised, setIsMinimised] = useState(false);
  const message = useMessage();
  if (!params) return null;

  const copySettings = async () => {
    try {
      await navigator.clipboard.writeText(serializeSettings(params));
      message('Settings copied to clipboard', { type: 'success' });
    } catch {
      message('Could not copy settings to clipboard', { type: 'error' });
    }
  };

  return (
    <div className="tuning-overlay flow-tuning-overlay">
      <div className="tuning-overlay__header">
        <span className="tuning-overlay__title">Tuning</span>
        <span>
          <Button
            variant="ghost"
            size="icon-sm"
            title={`${isMinimised ? 'Restore' : 'Minimise'} tuning overlay`}
            onClick={() => setIsMinimised(!isMinimised)}
          >
            {isMinimised ? <Maximize2 /> : <Minus />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Close tuning overlay"
            onClick={close}
          >
            <X />
          </Button>
        </span>
      </div>
      {!isMinimised && (
        <>
          <div className="flow-tuning-overlay__groups">
            {FLOW_KNOB_GROUPS.map((group, i) => (
              <KnobGroup
                key={group.title}
                group={group}
                isOpenAtFirst={i === 0}
                params={params}
                setValue={setValue}
              />
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="tuning-overlay__copy"
            onClick={copySettings}
          >
            <Copy />
            Copy settings
          </Button>
        </>
      )}
    </div>
  );
};

type KnobGroupProps = {
  group: FlowKnobGroup;
  isOpenAtFirst: boolean;
  params: FlowParams;
  setValue: (key: FlowParamKey, value: number) => void;
};

const KnobGroup = ({
  group: { title, keys },
  isOpenAtFirst,
  params,
  setValue,
}: KnobGroupProps) => {
  const [isOpen, setIsOpen] = useState(isOpenAtFirst);
  return (
    <details
      open={isOpen}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
    >
      <summary className="flow-tuning-overlay__summary">{title}</summary>
      {keys.map((key) => {
        const { label, min, max, step, unit = '' } = FLOW_KNOBS[key];
        return (
          <div key={key} className="tuning-overlay__knob">
            <span className="tuning-overlay__knob-label">
              {label}
              <span className="tuning-overlay__knob-value">
                {`${roundForExport(params[key])}${unit}`}
              </span>
            </span>
            <Slider
              aria-label={label}
              value={[params[key]]}
              min={min}
              max={max}
              step={step}
              onValueChange={([value]) => setValue(key, value)}
            />
          </div>
        );
      })}
    </details>
  );
};

/** Ready to paste into `flowParams.ts`. */
function serializeSettings(params: FlowParams): string {
  const fields = Object.entries(params)
    .map(([key, value]) => `  ${key}: ${roundForExport(value)},`)
    .join('\n');
  return `export const STRING_MODE: FlowParams = {\n${fields}\n};`;
}

function roundForExport(value: number): number {
  return Number(value.toFixed(EXPORT_PRECISION));
}

export default FlowTuningOverlay;
