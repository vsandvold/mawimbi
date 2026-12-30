import { type CSSProperties, useEffect, useRef } from 'react';
import { useStretchWithPanel } from '../../shared/bottomSheet/panelMotion';
import { AXIS_HIGH_MIDI, AXIS_LOW_MIDI } from './flowLine';
import { STRING_MODE } from './flowParams';
import { type FlowEngine } from './useFlowEngine';

const MIDDLE_MIDI = (AXIS_HIGH_MIDI + AXIS_LOW_MIDI) / 2;

/** Where a selected note is silent. `midi` is null for one without a pitch. */
export type SilentNote = { midi: number | null };

type RemovedNoteProps = {
  engine: FlowEngine;
  getSilentNote: () => SilentNote | null;
  drawerHeight: number;
  style?: CSSProperties;
};

/**
 * An outline at the beam in place of a removed note, which has no light of its
 * own to show that it is selected.
 */
const RemovedNote = ({
  engine,
  getSilentNote,
  drawerHeight,
  style,
}: RemovedNoteProps) => {
  const ref = useRef<HTMLDivElement>(null);
  useStretchWithPanel(ref, drawerHeight);
  const outlineRef = useRef<HTMLDivElement>(null);
  const getSilentNoteRef = useRef(getSilentNote);
  getSilentNoteRef.current = getSilentNote;

  useEffect(() => {
    let shown: SilentNote | null = null;
    const update = () => {
      const note = getSilentNoteRef.current();
      if (note === shown) return;
      shown = note;
      const outline = outlineRef.current!;
      outline.hidden = note === null;
      if (note) outline.style.top = `${100 * getHeight(note.midi)}%`;
    };
    engine.updates.add(update);
    return () => {
      engine.updates.delete(update);
    };
  }, [engine]);

  return (
    <div ref={ref} className="removed-note" style={style} aria-hidden="true">
      <div
        ref={outlineRef}
        className="removed-note__outline"
        style={{ right: `${100 * (1 - STRING_MODE.now)}%` }}
        hidden
      />
    </div>
  );
};

/** As a share of the stage from its top, as in `flowRenderer`'s `yAt`. */
function getHeight(midi: number | null): number {
  const pitch = midi ?? MIDDLE_MIDI;
  const share = (pitch - MIDDLE_MIDI) / (AXIS_HIGH_MIDI - AXIS_LOW_MIDI);
  return 0.5 - share * STRING_MODE.excursion;
}

export default RemovedNote;
