import { type EffectId } from './EffectsChain';
import { type EchoSubdivision } from './echoSync';

export const EFFECT_LABELS: Record<EffectId, string> = {
  crush: 'Crush',
  space: 'Space',
  echo: 'Echo',
  tone: 'Tone',
};

// Note glyphs, not DSP vocabulary — the Chrome Music Lab / Learning Music
// bar the spec calibrates its controls against (spec 007 Grounding). The
// spelled-out `name` carries the same thing for the accessible title, since
// a screen reader reading "♩." is not informative.
export const SUBDIVISION_LABELS: Record<
  EchoSubdivision,
  { glyph: string; name: string }
> = {
  quarter: { glyph: '♩', name: 'quarter notes' },
  dottedEighth: { glyph: '♪.', name: 'dotted eighth notes' },
  eighth: { glyph: '♪', name: 'eighth notes' },
  eighthTriplet: { glyph: '♪³', name: 'eighth-note triplets' },
};
