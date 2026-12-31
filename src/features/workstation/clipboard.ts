// What Copy keeps for Paste (spec 016), as it was at that moment. For as long as
// the project is open.

import { type Span } from '../arrange/arrangeParts';
import { type Copied } from '../arrange/arrangeTrack';
import { type TrackWidth } from '../arrange/noteSelection';
import { type Part } from '../arrange/arrangeParts';
import { type Curves } from '../tracks/curves';
import { type TrackId } from '../tracks/types';

/** A part of one track. It can only go there, because clips play its recording. */
export type CopiedPart = Copied & {
  kind: 'track';
  trackId: TrackId;
  curves: Curves | null;
  span: Span;
  width: TrackWidth;
  /** When it begins, and after how long it can begin again. */
  period: { start: number; length: number };
};

/** A part of the whole song. */
export type CopiedTime = {
  kind: 'mix';
  span: Span;
  parts: ReadonlyMap<TrackId, { part: Part; curves: Curves | null }>;
  mixCurves: Curves | null;
};

export type Copy = CopiedPart | CopiedTime;

export type Clipboard = {
  copy: Copy | null;
  onCopy: (copy: Copy) => void;
};
