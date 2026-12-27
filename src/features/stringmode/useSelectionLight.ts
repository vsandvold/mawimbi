import { useEffect } from 'react';
import {
  getSelectedNotes,
  type SelectedNotes,
} from '../workstation/selectedNotes';
import { type FlowEngine } from './useFlowEngine';

const NO_LANE = -1;

/** Lights up in the picture what the edit sheet has selected. */
export function useSelectionLight({ scene, updates }: FlowEngine): void {
  useEffect(() => {
    let shown: SelectedNotes | null = null;
    let shownLane = NO_LANE;
    const update = () => {
      const selected = getSelectedNotes();
      const track = selected?.trackId
        ? scene.getTrack(selected.trackId)
        : undefined;
      const lane = track?.lane ?? NO_LANE;
      if (selected === shown && lane === shownLane) return;
      shown = selected;
      shownLane = lane;
      scene.setSelection(
        selected?.isLit && track
          ? { lane, start: selected.start, end: selected.end }
          : null,
      );
    };
    updates.add(update);
    return () => {
      updates.delete(update);
      scene.setSelection(null);
    };
  }, [scene, updates]);
}
