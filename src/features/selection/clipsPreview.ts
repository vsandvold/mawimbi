// What tracks would play after a change that is still under the finger. Only
// the picture follows it. The project and the sound do when it is let go.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type Clip } from '../tracks/clips';
import { type Curves } from '../tracks/curves';
import { type TrackId } from '../tracks/types';
import { type FocusStop } from './trackInFocus';

export type ClipsPreview = ReadonlyMap<TrackId, Clip[]>;

/** Their fades, and those of the whole mix. `null` is without any. */
export type CurvesPreview = ReadonlyMap<FocusStop, Curves | null>;

const NO_CLIPS: ClipsPreview = new Map();
const NO_CURVES: CurvesPreview = new Map();

const _clipsPreview = signal<ClipsPreview>(NO_CLIPS);
const _curvesPreview = signal<CurvesPreview>(NO_CURVES);

// Narrow channel for reactive consumers (hooks)
export const signals = {
  clipsPreview: _clipsPreview as ReadonlySignal<ClipsPreview>,
  curvesPreview: _curvesPreview as ReadonlySignal<CurvesPreview>,
};

export function previewClips(preview: ClipsPreview | null): void {
  _clipsPreview.value = preview ?? NO_CLIPS;
}

export function previewCurves(preview: CurvesPreview | null): void {
  _curvesPreview.value = preview ?? NO_CURVES;
}
