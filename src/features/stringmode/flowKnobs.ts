// Slider definitions for tuning String mode live: the prototype's panel.
import { type FlowParamKey } from './flowParams';

export type FlowKnob = {
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
};

export type FlowKnobGroup = { title: string; keys: readonly FlowParamKey[] };

const amount = (label: string, max = 1, step = 0.01): FlowKnob => ({
  label,
  min: 0,
  max,
  step,
});

/** Safe range of every parameter. A missing one is a type error. */
export const FLOW_KNOBS: Record<FlowParamKey, FlowKnob> = {
  travel: { label: 'Pulse travel', min: 0.05, max: 2, step: 0.01, unit: 's' },
  pulse: amount('Pulse swell', 3, 0.05),
  ripple: amount('Vibrato as light', 2, 0.05),
  damping: amount('Loss on the way', 4, 0.05),
  dispersion: amount('Widening on the way', 0.6),
  echo: amount('Echoes'),
  echoTime: { label: 'Echo time', min: 0.2, max: 4, step: 0.1, unit: 's' },

  now: { label: 'Playhead position', min: 0.1, max: 0.9, step: 0.01 },
  wire: amount('Wire light'),
  weld: amount('Welding beam', 2, 0.05),
  weldReach: { label: 'Beam reach', min: 20, max: 300, step: 5, unit: 'px' },
  focusGain: amount('Focus brightness'),
  focus: { label: 'Focus width', min: 0.02, max: 0.6, step: 0.01 },
  flare: amount('Attack light', 2, 0.05),

  haze: amount('Drum strength', 2, 0.05),
  burst: { label: 'Drum width', min: 6, max: 90, step: 1, unit: 'px' },
  grain: amount('Drum grain'),

  beam: amount('Beam (brilliance)'),
  surface: amount('Grain (roughness)'),
  edge: amount('Edge (both)'),
  textureScale: { label: 'Grain size', min: 0.5, max: 3, step: 0.05 },
  simmer: { label: 'Grain change', min: 0, max: 15, step: 0.5, unit: '/s' },

  thickness: { label: 'Thickness', min: 4, max: 90, step: 1, unit: 'px' },
  body: amount('Body'),
  contour: amount('Contour line'),
  glow: amount('Glow', 1.5, 0.05),
  excursion: { label: 'Pitch height', min: 0.3, max: 1, step: 0.01 },
  lanes: amount('Layered to lanes'),

  chroma: amount('Chroma', 0.3),
  lightMin: { label: 'Lightness, dull', min: 0.2, max: 0.9, step: 0.01 },
  lightMax: { label: 'Lightness, bright', min: 0.4, max: 1, step: 0.01 },
};

/** Order of the panel. */
export const FLOW_KNOB_GROUPS: readonly FlowKnobGroup[] = [
  {
    title: 'What was heard',
    keys: [
      'travel',
      'pulse',
      'ripple',
      'damping',
      'dispersion',
      'echo',
      'echoTime',
    ],
  },
  {
    title: 'Now',
    keys: ['now', 'wire', 'weld', 'weldReach', 'focusGain', 'focus', 'flare'],
  },
  { title: 'Drums', keys: ['haze', 'burst', 'grain'] },
  {
    title: 'Timbre',
    keys: ['beam', 'surface', 'edge', 'textureScale', 'simmer'],
  },
  {
    title: 'Ribbon',
    keys: ['thickness', 'body', 'contour', 'glow', 'excursion', 'lanes'],
  },
  { title: 'Colour', keys: ['chroma', 'lightMin', 'lightMax'] },
];
