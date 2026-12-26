// Every tunable of String mode, with what it controls perceptually.

export type FlowParams = {
  // --- Left of the present: what was just heard runs out along the ribbon ---
  /** Where the present is, fraction of width. Drums sit here too. */
  now: number;
  /**
   * Seconds a pulse takes to cross half a screen. Shorter than a
   * typical note, the ribbon comes to rest between events and reads as an
   * object. Longer, it becomes a strip of history sliding past.
   */
  travel: number;
  /** How much of a pulse is lost on the way to the end. */
  damping: number;
  /** How much a pulse widens on the way, seconds per second of travel. */
  dispersion: number;
  /** 0..3. How far an attack swells the ribbon as it passes. */
  pulse: number;
  /** 0..2. How strongly vibrato, tremolo and swell travel as light. */
  ripple: number;
  /** 0..2. Light carried by an attack. */
  flare: number;
  /** 0..1. The ribbon's last few positions, left behind and fading. */
  echo: number;
  /** s. How long an echo lasts. */
  echoTime: number;
  // --- Right of the present: cold wire, moving with the beam ---
  /** 0..1. Light of the wire, relative to the present. */
  wire: number;
  // --- Present ---
  /** 0..1. How much brighter and whiter the present burns. */
  focusGain: number;
  /** Width of that focus, in half screens. */
  focus: number;
  /**
   * 0..2. The playhead as a welding beam. It strikes each ribbon at its
   * pitch, as strongly as that ribbon sounds. In silence only a faint line
   * is left.
   */
  weld: number;
  /** px. How far the beam's light reaches from a loud contact. */
  weldReach: number;
  // --- Beat: the pulse a listener taps, felt at the present ---
  /** 0..2. How much the beam brightens on the beat, and its contacts with it. */
  beatBeam: number;
  /** 0..2. How strongly the beat runs out along all ribbons as one light. */
  beatWave: number;
  /** s. How long a beat takes to fade. Shorter than the fastest beat. */
  beatDecay: number;
  // --- Pitch and loudness ---
  /** Fraction of the height the pitch axis spans. */
  excursion: number;
  /** 0 = one shared pitch axis, 1 = one lane per track. */
  lanes: number;
  /** px. Half-width of the loudest moment. */
  thickness: number;
  // --- Timbre as one quality of the light ---
  // Brilliance and roughness of the sound set the look; these say how much
  // of each treatment to use. They can be mixed.
  /** 0..1. Dull light is diffuse, brilliant light gathers into a core. */
  beam: number;
  /** 0..1. Grain in the light: finer with brilliance, stronger with roughness. */
  surface: number;
  /** 0..1. Outline: dull is feathered, brilliant crisp, rough frayed. */
  edge: number;
  /** Multiplies the size of grain and fraying. */
  textureScale: number;
  /** Changes per second of the grain, in place. It never travels. */
  simmer: number;
  // --- Ribbon ---
  /** 0..1. Fill of the ribbon. */
  body: number;
  /** 0..1. The contour line itself. */
  contour: number;
  // --- Unpitched sound: only at the present, only while it sounds ---
  /** 0..2. Strength. */
  haze: number;
  /** px. How far a hit reaches left of the beam. */
  burst: number;
  /** 0..1. Grain of the hit: incoherent phase. */
  grain: number;
  // --- Colour ---
  glow: number;
  lightMin: number;
  lightMax: number;
  chroma: number;
};

/** The look the owner settled on: Open ribbons, a welding beam, a plain wire. */
export const STRING_MODE: FlowParams = {
  now: 0.75,
  travel: 0.5,
  damping: 1.4,
  dispersion: 0.12,
  pulse: 1.1,
  ripple: 0.8,
  flare: 0.8,
  echo: 0.45,
  echoTime: 1.4,
  wire: 0.38,
  focusGain: 0.7,
  focus: 0.16,
  weld: 1.2,
  weldReach: 120,
  beatBeam: 1,
  beatWave: 0,
  beatDecay: 0.12,
  excursion: 0.84,
  lanes: 0,
  thickness: 28,
  beam: 1,
  surface: 1,
  edge: 0,
  textureScale: 1,
  simmer: 5,
  body: 0.75,
  contour: 0.75,
  haze: 1.1,
  burst: 36,
  grain: 0.45,
  glow: 0.4,
  lightMin: 0.58,
  lightMax: 0.92,
  chroma: 0.2,
};

/**
 * The look at a zoom relative to the default, 0.25 to 4. The root keeps the
 * widest zoom from turning the ribbons into a scrolling timeline.
 */
export function atZoom(params: FlowParams, zoom: number): FlowParams {
  return { ...params, travel: params.travel / Math.sqrt(zoom) };
}

/**
 * For `prefers-reduced-motion`: nothing travels, swells or simmers. Ribbons
 * lie level, move only when the pitch does, and still follow loudness.
 */
export function reducedMotion(params: FlowParams): FlowParams {
  return {
    ...params,
    travel: 0,
    flare: 0,
    pulse: 0,
    ripple: 0,
    simmer: 0,
    beatBeam: 0,
    beatWave: 0,
  };
}
