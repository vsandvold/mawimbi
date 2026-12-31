import {
  ArrowUpDown,
  CopyPlus,
  MoveHorizontal,
  TrendingDown,
  TrendingUp,
  UnfoldHorizontal,
  Volume1,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { type EditMode } from './partChanges';

/** In the order of their buttons. */
export const EDIT_MODES: readonly {
  mode: EditMode;
  label: string;
  icon: ReactNode;
}[] = [
  { mode: 'volume', label: 'Volume', icon: <Volume1 /> },
  { mode: 'pitch', label: 'Pitch', icon: <ArrowUpDown /> },
  { mode: 'time', label: 'Move', icon: <MoveHorizontal /> },
  { mode: 'length', label: 'Stretch', icon: <UnfoldHorizontal /> },
  { mode: 'fadeIn', label: 'Fade in', icon: <TrendingUp /> },
  { mode: 'fadeOut', label: 'Fade out', icon: <TrendingDown /> },
  { mode: 'clone', label: 'Clone', icon: <CopyPlus /> },
];
