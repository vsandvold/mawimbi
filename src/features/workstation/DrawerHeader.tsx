import { Redo, Undo } from 'lucide-react';
import { type ReactNode } from 'react';
import { getInstrumentDisplayName } from '../classification/instrumentIcons';
import { type Track } from '../tracks/types';
import { IconButton } from './EditButtons';

export const MIX_NAME = 'The whole mix';

/** Whose sound the drawer changes, and a line about it. */
export const DrawerTitle = ({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) => (
  <>
    <span className="part-drawer__title">{name}</span>
    {children}
  </>
);

export type HistoryButtonsProps = {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

/** Those of the toolbar are behind the drawer. */
export const HistoryButtons = ({
  undo,
  redo,
  canUndo,
  canRedo,
}: HistoryButtonsProps) => (
  <div className="part-drawer__history">
    <IconButton title="Undo" onClick={undo} disabled={!canUndo}>
      <Undo />
    </IconButton>
    <IconButton title="Redo" onClick={redo} disabled={!canRedo}>
      <Redo />
    </IconButton>
  </div>
);

export function hasInstrument({ instrument }: Track): boolean {
  return instrument !== undefined && instrument !== 'unknown';
}

export function getTrackName(track: Track): string {
  return track.instrument && hasInstrument(track)
    ? getInstrumentDisplayName(track.instrument)
    : track.fileName;
}
