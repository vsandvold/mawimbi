// What tracks would play after a change that is still under the finger. Only
// the picture follows it. The project and the sound do when it is let go.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type Clip } from '../tracks/clips';
import { type TrackId } from '../tracks/types';

export type ClipsPreview = ReadonlyMap<TrackId, Clip[]>;

const NOTHING: ClipsPreview = new Map();

const _clipsPreview = signal<ClipsPreview>(NOTHING);

// Narrow channel for reactive consumers (hooks)
export const signals = {
  clipsPreview: _clipsPreview as ReadonlySignal<ClipsPreview>,
};

export function previewClips(preview: ClipsPreview | null): void {
  _clipsPreview.value = preview ?? NOTHING;
}
