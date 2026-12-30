// Every tunable of String mode, with what it controls perceptually.

import {
  DEFAULT_PIXELS_PER_SECOND,
  MAX_PIXELS_PER_SECOND,
} from '../timeline/zoomSignals';
import { smoothstep } from './flowLine';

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
  /**
   * 0..1. How far the picture has gone from what sounds now to what was heard
   * before. 0 is String mode as it was tuned. At 1, sound of every kind stays
   * visible all the way back, and what describes the present is gone.
   */
  lookingBack: number;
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
  lookingBack: 0,
  wire: 0.38,
  focusGain: 0.7,
  focus: 0.16,
  weld: 1.2,
  weldReach: 120,
  beatBeam: 1,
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
 * The look at a zoom relative to the default, 0.25 to 4. The root keeps
 * the ribbons from turning into a scrolling timeline. Zoomed out, `lookBack`
 * goes on from here.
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
  };
}

/** From here on out, a pixel of the finger is a pixel of the picture. */
const IN_PROPORTION_PPS = 50;
/** Halving this often finds a zoom exactly to a pixel. */
const ZOOM_SEARCH_STEPS = 24;
/** s of history within which the present gives way to what was before. */
const PRESENT_FADES = { from: 1.5, to: 4.5 };
/** The look of a picture that is all about what was heard. */
const PAST = { damping: 0.2, thickness: 18 };

/** Seconds from the left end to the present. */
export function historyOf({ now, travel }: FlowParams): number {
  return 2 * now * travel;
}

/**
 * Looks further back than `atZoom` does, zoomed out beyond the default: the
 * history bends from the root to full proportion, so that in the end it holds
 * as many seconds as `width` pixels stand for. From the default zoom inwards,
 * nothing changes.
 */
export function lookBack(
  params: FlowParams,
  pixelsPerSecond: number,
  width: number,
): FlowParams {
  const bend = smoothstep(
    Math.log(DEFAULT_PIXELS_PER_SECOND),
    Math.log(IN_PROPORTION_PPS),
    Math.log(pixelsPerSecond),
  );
  if (bend === 0 || width === 0) return params;
  const { travel } = params;
  const proportional = Math.max(travel, width / 2 / pixelsPerSecond);
  // With reduced motion there is no history close up, and so no root to bend.
  const bent =
    travel === 0
      ? proportional * bend
      : travel * (proportional / travel) ** bend;
  const stretched = { ...params, travel: bent };
  const lookingBack = smoothstep(
    PRESENT_FADES.from,
    PRESENT_FADES.to,
    historyOf(stretched),
  );
  return fadePresent(stretched, lookingBack);
}

/** The look at a zoom, for a picture of any width. */
export function getZoomedParams(
  pixelsPerSecond: number,
  isReduced: boolean,
): FlowParams {
  const zoomed = atZoom(
    STRING_MODE,
    pixelsPerSecond / DEFAULT_PIXELS_PER_SECOND,
  );
  return isReduced ? reducedMotion(zoomed) : zoomed;
}

/** Seconds of history in a picture of this width. */
export function historyAt(
  pixelsPerSecond: number,
  width: number,
  isReduced: boolean,
): number {
  const params = getZoomedParams(pixelsPerSecond, isReduced);
  return historyOf(lookBack(params, pixelsPerSecond, width));
}

/** The closest zoom at which the picture holds this many seconds of history. */
export function findZoomFor(
  seconds: number,
  width: number,
  isReduced: boolean,
): number {
  let wide = Math.min(IN_PROPORTION_PPS, zoomForHistory(seconds, width));
  let close = MAX_PIXELS_PER_SECOND;
  if (historyAt(close, width, isReduced) >= seconds) return close;
  for (let step = 0; step < ZOOM_SEARCH_STEPS; step++) {
    const middle = Math.sqrt(wide * close);
    if (historyAt(middle, width, isReduced) >= seconds) wide = middle;
    else close = middle;
  }
  return wide;
}

/** The zoom at which `width` pixels hold this many seconds of history. */
export function zoomForHistory(seconds: number, width: number): number {
  return (STRING_MODE.now * width) / seconds;
}

/**
 * Pulses, echoes and grain describe the present. Further back they would only
 * be in the way, and everything should be equally easy to see.
 */
function fadePresent(params: FlowParams, lookingBack: number): FlowParams {
  if (lookingBack === 0) return params;
  const present = 1 - lookingBack;
  const mix = (from: number, to: number) => from + (to - from) * lookingBack;
  return {
    ...params,
    lookingBack,
    pulse: params.pulse * present,
    ripple: params.ripple * present,
    flare: params.flare * present,
    echo: params.echo * present,
    surface: params.surface * present,
    grain: params.grain * present,
    // As a share of the distance, a minute would be blurred by seconds.
    dispersion: params.dispersion * present,
    damping: mix(params.damping, PAST.damping),
    thickness: mix(params.thickness, PAST.thickness),
  };
}
