// String mode, drawn in one instanced WebGL2 call.
//
// The playhead is a welding beam. It strikes each ribbon as strongly as it
// sounds, and what was struck runs out to the left as it cools. Distance on
// the left is delay, so what moves is the disturbance, never the ribbon or its
// texture. Right of the beam is cold wire, level and moving with it.
//
// Analysis reaches the GPU a page at a time, so cost does not grow with the
// length of the song. Each frame sends uniforms and draws once. The picture is
// a pure function of (features, T, params): no state survives a frame, so seek,
// scrub and dropped frames are safe.
//
// Both themes show the same picture. It is worked out as light, and only the
// last lines of the fragment shader turn that into ink on paper. Whatever
// changes the picture belongs above them, so that it changes in both.

import { beatLight } from './beatLight';
import {
  AXIS_HIGH_MIDI,
  AXIS_LOW_MIDI,
  CHANNELS,
  COARSENING,
  type FlowLine,
  smoothstep,
} from './flowLine';
import { type FlowParams, historyOf } from './flowParams';
import { type Rgb, type StagePalette } from './stagePalette';

export type FlowLayer = {
  line: FlowLine;
  /** 0 = unpitched, 1 = ribbon, 2 = echo of a past pitch. */
  kind: 0 | 1 | 2;
  /** OKLCH hue in degrees: track identity. */
  hue: number;
  /** Seconds the track starts at on the project timeline. */
  startTime: number;
  /** Loudness factor for the fader: 2^(dB / 10). */
  gain: number;
  /** Selective attention: the timeline's own opacity tier. */
  opacity: number;
  lane: number;
  laneCount: number;
  laneLow: number;
  laneHigh: number;
};

/** What is lit: a part of one track, in seconds of the song. */
export type FlowSelection = { lane: number; start: number; end: number };

export type FlowView = { width: number; height: number; scale: number };

/** s. Between two frames of a line, as the analysis makes them. */
const HOP = 0.025;
/** One page of a line is one texture row: 25.6 s. */
const FRAMES_PER_ROW = 1024;
/** Pages kept per line: the ones in view, and the next one ready ahead. */
const PAGES = 3;
/** An echo is only read at the present. */
const ECHO_PAGES = 2;
/** The line itself, and the coarser ones for looking further back. */
const LEVELS = 3;
const ECHO = 2;
const FLOATS_PER_ROW = FRAMES_PER_ROW * CHANNELS;
/** s. What smoothing reaches beyond the left end. */
const SMOOTHING_REACH = 0.3;
/**
 * s. The newest frame of a coarser line is not over yet and would tell what is
 * to come, so the line itself stands in for it. This is as far as it has to.
 */
const NEWEST_REACH = 4;
/** s. How early the next page is fetched. */
const LOOK_AHEAD = 5;
/**
 * s. The most that the pages of the coarsest line are sure to hold: all but
 * one, which may have just begun.
 */
export const LONGEST_HISTORY =
  (PAGES - 1) * FRAMES_PER_ROW * HOP * COARSENING ** (LEVELS - 1);
const INSTANCE_FLOATS = 12;
const NO_LANE = -1;
const PAST_HIT = 3;
/** Of what a hit has at the beam. They are many, and lie behind the ribbons. */
const PAST_HIT_LIGHT = 0.5;
/** How far a passing bend is rounded at the present, in half screens. */
const ROUNDING = 0.09;

const VERTEX = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uData;
uniform vec2 uSize;        // css px
uniform float uT, uColumns;
uniform vec4 uString;      // now px, travel s, bend at the present squared, and not
uniform vec3 uPast;        // looking back, level of the line, s per column
uniform float uWire;       // light of the wire
uniform vec4 uMotion;      // damping, dispersion, pulse, focus
uniform vec4 uShape;       // excursion, lanes, thickness, glow
uniform vec4 uTone;        // lightMin, lightMax, chroma, focusGain
uniform vec4 uPlace;       // burst px, echo, beam reach px, ripple
uniform vec3 uSelection;   // lane or -1, from and to in s of the song
layout(location=0) in vec4 aSeries;  // first row, frame count, hop, start
layout(location=1) in vec4 aTrack;   // hue, gain, opacity, kind
layout(location=2) in vec4 aLane;    // lane, lane count, low, high
out vec3 vPosition;        // centre y, half-width, place across a hit | softness
out vec4 vSound;           // loudness, tonalness, attack, sharpness
out vec2 vTimbre;          // brilliance, roughness
out vec4 vFade;            // detail, energy, focus, slope cosine
flat out float vKind;
out float vThread;
out vec3 vColor;
out vec3 vCore;
out vec3 vInk;              // colour of the track on paper

const float LOW = ${AXIS_LOW_MIDI}.0, HIGH = ${AXIS_HIGH_MIDI}.0;

void frame(int i, out vec4 a, out vec4 b) {
  i = clamp(i, 0, int(aSeries.y) - 1);
  int pages = abs(aTrack.w - ${ECHO}.0) < 0.5 ? ${ECHO_PAGES} : ${PAGES};
  ivec2 at = ivec2((i % ${FRAMES_PER_ROW}) * 2, int(aSeries.x) + (i / ${FRAMES_PER_ROW}) % pages);
  a = texelFetch(uData, at, 0);
  b = texelFetch(uData, at + ivec2(1, 0), 0);
}
// Frames are centred on (i + 1) * hop, the CQT's own convention.
void sampleAt(float t, out vec4 a, out vec4 b) {
  float p = (t - aSeries.w) / aSeries.z - 1.0;
  float inside = step(-1.0, p) * step(p, aSeries.y);
  int i = int(floor(p));
  vec4 a0, b0, a1, b1;
  frame(i, a0, b0); frame(i + 1, a1, b1);
  a = mix(a0, a1, fract(p)); b = mix(b0, b1, fract(p));
  a.y *= inside; b.w *= inside;
}
// A coarser frame stands for "many" frames. While the beam is still within it,
// it knows what is to come, so the line itself is read instead.
void coarseFrame(int i, int level, float many, float t, out vec4 a, out vec4 b) {
  i = clamp(i, 0, int(ceil(aSeries.y / many)) - 1);
  float heard = (uT - aSeries.w) / aSeries.z + 0.01;
  if (float(i + 1) * many > heard) { sampleAt(min(t, uT), a, b); return; }
  int row = int(aSeries.x) + level * ${PAGES} + (i / ${FRAMES_PER_ROW}) % ${PAGES};
  ivec2 at = ivec2((i % ${FRAMES_PER_ROW}) * 2, row);
  a = texelFetch(uData, at, 0);
  b = texelFetch(uData, at + ivec2(1, 0), 0);
}
void levelAt(int level, float t, out vec4 a, out vec4 b) {
  if (level == 0) { sampleAt(t, a, b); return; }
  float many = level == 1 ? ${COARSENING}.0 : ${COARSENING ** 2}.0;
  float p = ((t - aSeries.w) / aSeries.z - 0.5 * (many + 1.0)) / many;
  float inside = step(-0.5, p) * step(p, aSeries.y / many - 0.5);
  int i = int(floor(p));
  vec4 a0, b0, a1, b1;
  coarseFrame(i, level, many, t, a0, b0); coarseFrame(i + 1, level, many, t, a1, b1);
  a = mix(a0, a1, fract(p)); b = mix(b0, b1, fract(p));
  a.y *= inside; b.w *= inside;
}
// Blends two levels, so that zooming never jumps from one to the next.
void pastAt(float t, out vec4 a, out vec4 b) {
  int level = int(uPast.y);
  float next = fract(uPast.y);
  levelAt(level, t, a, b);
  if (next > 0.0) {
    vec4 c, d;
    levelAt(level + 1, t, c, d);
    a = mix(a, c, next); b = mix(b, d, next);
  }
}
// Distance from the present. Left: in half screens, so moving the present
// never stretches or speeds up what was heard. Right: 1 at the right edge.
float along(float x) {
  float side = x < uString.x ? 0.5 * uSize.x : uSize.x - uString.x;
  return abs(x - uString.x) / max(side, 1.0);
}
// Rounded at the present, so a bend passes as a curve and not as a spike.
float rounded(float q) { return sqrt(q * q + uString.z) - uString.w; }
float yAt(float midi) {
  float shared = (midi - LOW) / (HIGH - LOW) - 0.5;
  float own = clamp((midi - aLane.z) / (aLane.w - aLane.z), 0.0, 1.0) - 0.5;
  float middle = uSize.y * 0.5;
  float laneHeight = uSize.y / abs(aLane.y);
  float y0 = middle - shared * uShape.x * uSize.y;
  float y1 = (aLane.x + 0.5) * laneHeight - own * laneHeight * 0.62;
  return mix(y0, y1, uShape.y);
}
void smoothed(float t, float radius, out vec4 a, out vec4 b) {
  a = vec4(0.0); b = vec4(0.0);
  float total = 0.0, loudest = 0.0;
  vec4 heardA = vec4(0.0), heardB = vec4(0.0);
  for (int j = -2; j <= 2; j++) {
    vec4 c, d;
    float w = 1.0 - abs(float(j)) / 3.0;
    float at = t + float(j) * 0.5 * radius;
    if (uPast.x > 0.0) pastAt(min(at, uT + 0.012), c, d);
    else sampleAt(at, c, d);
    loudest = max(loudest, c.y);
    heardA += w * c.y * c;
    heardB += w * c.y * d;
    // Pitch is averaged by what is audible, so rests do not drag it.
    a += w * vec4(c.x * (c.y + 0.02), c.yzw);
    b += w * d;
    total += w;
  }
  a.x /= a.y + 0.02 * total;
  float audible = max(a.y, 1e-4);
  a.yzw /= total; b /= total;
  // Looking back, many moments share a column. A short one must neither drown
  // in the silence around it nor take on its colour.
  if (uPast.x > 0.0) {
    a.yzw = mix(a.yzw, vec3(loudest, heardA.zw / audible), uPast.x);
    b = mix(b, heardB / audible, uPast.x);
  }
}
// The ribbon at x. Left of the present: what was heard, on its way out.
// Right of it the wire is stiff: all of it moves with the beam.
void heardAt(float x, out vec4 a, out vec4 b) {
  float delay = x <= uString.x ? rounded(along(x)) * uString.y : 0.0;
  smoothed(uT - delay, 0.012 + uMotion.y * delay + uPast.z, a, b);
}
vec3 linearRgb(float L, float C, vec2 h) {
  float l = L + C * (0.3963377774 * h.x + 0.2158037573 * h.y);
  float m = L - C * (0.1055613458 * h.x + 0.0638541728 * h.y);
  float s = L - C * (0.0894841775 * h.x + 1.2914855480 * h.y);
  l = l*l*l; m = m*m*m; s = s*s*s;
  return vec3( 4.0767416621*l - 3.3077115913*m + 0.2309699292*s,
              -1.2684380046*l + 2.6097574011*m - 0.3413193965*s,
              -0.0041960863*l - 0.7034186147*m + 1.7076147010*s);
}
bool shown(vec3 c) {
  return min(c.r, min(c.g, c.b)) > -0.002 && max(c.r, max(c.g, c.b)) < 1.002;
}
// Out of gamut, chroma gives way and lightness never does: lightness carries
// timbre. Bisected, because a coarse search shows as steps along a ribbon.
vec3 oklch(float L, float C, float hue) {
  vec2 h = vec2(cos(radians(hue)), sin(radians(hue)));
  vec3 rgb = linearRgb(L, C, h);
  if (!shown(rgb)) {
    float low = 0.0, high = C;
    for (int i = 0; i < 9; i++) {
      float mid = 0.5 * (low + high);
      if (shown(linearRgb(L, mid, h))) low = mid; else high = mid;
    }
    rgb = linearRgb(L, low, h);
  }
  rgb = clamp(rgb, 0.0, 1.0);
  return mix(12.92 * rgb, 1.055 * pow(rgb, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, rgb));
}

// The selected sound keeps its hue, but glows nearly white.
void light(float t) {
  float lane = 1.0 - step(0.5, abs(aLane.x - uSelection.x));
  float soft = 0.01 + 0.5 * uPast.z;
  float inside = smoothstep(uSelection.y - soft, uSelection.y, t)
    * (1.0 - smoothstep(uSelection.z, uSelection.z + soft, t));
  float amount = lane * inside;
  vColor = mix(vColor, vec3(1.0), 0.45 * amount);
  vCore = mix(vCore, vec3(1.0), 0.9 * amount);
}

void place(float x, float y) {
  gl_Position = vec4(x / uSize.x * 2.0 - 1.0, 1.0 - y / uSize.y * 2.0, 0.0, 1.0);
}
void finish(float kind, float sharp, float loud, float focus, vec2 timbre) {
  vKind = kind;
  vTimbre = timbre;
  // Lightness = sharpness. Chroma = loudness. Hue = who.
  float light = mix(uTone.x, uTone.y, smoothstep(0.05, 0.95, sharp));
  // Yellow is only yellow while it is light.
  float yellow = (aTrack.x - 105.0) / 32.0;
  vInk = kind > 4.5 ? vec3(0.4) : oklch(0.52 + 0.2 * light + 0.12 * exp(-yellow * yellow), 0.27, aTrack.x);
  float chroma = uTone.z * mix(0.45, 1.0, sqrt(loud));
  float burn = focus * uTone.w * sqrt(loud);
  vColor = oklch(light, chroma, aTrack.x);
  vCore = oklch(mix(light, 0.97, 0.35 + 0.6 * burn), chroma * (1.0 - 0.75 * burn), aTrack.x);
}

void main() {
  int column = gl_VertexID / 2;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  float x = float(column) / (uColumns - 1.0) * uSize.x;
  float kind = aTrack.w;
  float hush = step(1e-4, aTrack.y);
  float pxPerSemitone = uShape.x * uSize.y / (HIGH - LOW);
  vec4 a, b;

  if (kind > 3.5) {
    // The playhead: a welding beam. One faint line, and on it the light of
    // every contact. Two columns make the quad, the rest collapse.
    float edge = column == 0 ? -1.0 : 1.0;
    float reach = 16.0, y = 0.5 * uSize.y, tall = y, half_ = 1.0;
    a = vec4(0.0); b = vec4(0.0);
    vFade = vec4(1.0, 1.0, 1.0, 1.0);
    if (kind < 4.5) {
      vec4 sa, sb;
      smoothed(uT, 0.012, a, b);
      smoothed(uT, 0.057, sa, sb);
      a.y = min(1.0, a.y * aTrack.y);
      b.w = 1.6 * sb.w;
      // A hit has no pitch to weld at; it feeds the beam where it sounds.
      float drum = step(aLane.y, -0.5);
      y = yAt(a.x);
      half_ = drum > 0.5
        ? clamp(b.z * pxPerSemitone, 14.0, 0.1 * uSize.y)
        : 1.0 + uShape.z * pow(a.y, 0.85) * (1.0 + uMotion.z * b.w);
      float power = pow(a.y, 0.6) * mix(smoothstep(0.1, 0.55, a.z), 0.75 * smoothstep(0.3, 0.8, 1.0 - a.z), drum);
      tall = uPlace.z * (0.35 + 0.65 * a.y + 0.8 * min(b.w, 1.0)) * mix(1.0, 1.6, drum);
      vFade = vec4(half_, power * aTrack.z * hush, 1.0, 1.0);
      if (power < 0.01) tall = 0.0;
      if (drum > 0.5) b.xy = vec2(0.5, 1.0);
    }
    vPosition = vec3(y, tall, edge * reach);
    vSound = vec4(a.y, a.z, min(b.w, 1.0), a.w);
    vThread = 0.0;
    place(uString.x + edge * reach, y + side * tall);
    finish(kind, a.w, a.y, 1.0, clamp(b.xy, 0.0, 1.0));
    if (kind < 4.5) light(uT);
    return;
  }

  if (kind < 0.5) {
    // Unpitched sound exists only at the present and only while it sounds:
    // a hit has no pitch to hold a string at, and nothing to send along it.
    // It is struck off the finished side of the beam, never onto the wire.
    x = uString.x - (1.0 - float(column) / (uColumns - 1.0)) * uPlace.x * 2.4;
    sampleAt(uT, a, b);
    float loud = min(1.0, a.y * aTrack.y);
    float amount = loud * smoothstep(0.3, 0.8, 1.0 - a.z);
    float half_ = clamp(b.z * pxPerSemitone, 14.0, 0.1 * uSize.y) * mix(0.55, 1.0, sqrt(loud));
    float y = yAt(a.x);
    float reach = half_ * 2.4 * smoothstep(0.004, 0.03, amount);
    vPosition = vec3(y, half_, (x - uString.x) / uPlace.x);
    vSound = vec4(loud, a.z, b.w, a.w);
    vFade = vec4(1.0, aTrack.z * hush, 1.0, 1.0);
    place(x, y + side * reach);
    finish(kind, a.w, loud, 1.0, clamp(b.xy, 0.0, 1.0));
    light(uT);
    return;
  }

  if (kind > 2.5) {
    // Hits of the past, seen only when looking back. Close up they are gone
    // as soon as they were heard.
    x = float(column) / (uColumns - 1.0) * uString.x;
    float ago = along(x), delay = rounded(ago) * uString.y;
    smoothed(uT - delay, 0.012 + uPast.z, a, b);
    float loud = min(1.0, a.y * aTrack.y);
    float amount = loud * smoothstep(0.3, 0.8, 1.0 - a.z);
    float half_ = clamp(b.z * pxPerSemitone, 14.0, 0.1 * uSize.y) * mix(0.55, 1.0, sqrt(loud));
    float y = yAt(a.x);
    float kept = uPast.x * ${PAST_HIT_LIGHT} * exp(-uMotion.x * ago);
    vPosition = vec3(y, half_, 0.0);
    vSound = vec4(loud, a.z, 0.0, a.w);
    vFade = vec4(1.0, kept * aTrack.z * hush, 0.0, 1.0);
    vThread = 0.0;
    place(x, y + side * half_ * 2.4 * smoothstep(0.004, 0.03, amount));
    finish(0.0, a.w, loud, 0.0, clamp(b.xy, 0.0, 1.0));
    light(uT - delay);
    return;
  }

  float q = along(x);
  float right = step(uString.x, x) * step(1e-6, q);
  float e = uSize.x / (uColumns - 1.0);

  if (kind > 1.5) {
    // Echoes lie left of the present and do not move.
    sampleAt(uT, a, b);
    if (a.y < 0.002 || uPlace.y < 0.002) { // nothing here: no work at all
      gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
      return;
    }
    float loud = min(1.0, a.y * aTrack.y);
    float kept = (1.0 - smoothstep(uString.x - 8.0, uString.x, x)) * exp(-uMotion.x * q);
    float y = yAt(a.x);
    vPosition = vec3(y, 1.6, 0.0);
    vSound = vec4(loud, a.z, 0.0, a.w);
    vFade = vec4(0.0, kept * loud * uPlace.y * aTrack.z * hush, 0.0, 1.0);
    vThread = 0.0;
    place(x, y + side * (loud < 0.01 ? 0.0 : 6.2));
    finish(kind, a.w, loud, exp(-0.5 * q * q / (uMotion.w * uMotion.w)), vec2(0.0));
    return;
  }

  vec4 na, nb, sa, sb = vec4(0.0);
  heardAt(x, a, b);
  heardAt(x + e, na, nb);
  // Its light is spread wider than its bend, so a front has no hard edge.
  float delay = right > 0.5 ? 0.0 : rounded(q) * uString.y;
  smoothed(uT - delay, 0.045 + 0.012 + uMotion.y * delay + uPast.z, sa, sb);

  float loud = min(1.0, a.y * aTrack.y);
  float y = yAt(a.x);
  // Steep places keep the stroke's true width, not its vertical extent.
  float slope = (yAt(na.x) - y) / e;
  float cosine = max(1.0 / sqrt(1.0 + slope * slope), 0.2);

  // A pulse swells the ribbon as it passes, and dies on the way out. The
  // wire on the right has no attack and no texture, and is thin and faint.
  float lit = (x - uString.x) / (0.03 * uSize.x);
  float near = right > 0.5 ? exp(-0.5 * lit * lit) : 1.0;
  float carry = right > 0.5 ? mix(uWire * (1.0 - 0.75 * q), 1.0, near) : exp(-uMotion.x * q);
  float attack = 1.6 * sb.w * (right > 0.5 ? near : carry);
  float rippled = uPlace.w * b.z * (right > 0.5 ? near : carry);
  float swell = (1.0 + uMotion.z * attack) * (1.0 + 0.35 * rippled);
  float width = right > 0.5 ? mix(0.45 * (1.0 - 0.6 * q), 1.0, near) : mix(0.35, 1.0, carry);
  float half_ = 1.0 + uShape.z * pow(max(loud, 0.0), 0.85) * width * swell;
  half_ = max(0.8, half_ * mix(cosine, 1.0, 0.35));
  float halo = 14.0 * cosine;
  // The beam lights the ribbon: right of it the wire is cold.
  float focus = right > 0.5 ? near : exp(-0.5 * q * q / (uMotion.w * uMotion.w));
  float energy = carry * max(0.1, 1.0 + 0.75 * rippled);
  float reach = half_ * 2.0 + halo * 2.0 * step(0.001, uShape.w) + 3.0;
  if (loud < 0.01) reach = min(reach, 4.0);
  float soft = right * (1.0 - near) * (0.35 + 0.65 * q) * smoothstep(0.0, 0.06, loud);
  reach += 8.0 * soft;
  vPosition = vec3(y, half_, soft);
  vSound = vec4(loud, a.z, attack, a.w);
  vFade = vec4(right > 0.5 ? near : mix(0.35, 1.0, carry), energy * aTrack.z * hush, focus, cosine);
  vThread = aTrack.z * hush * (right > 0.5 ? mix(uWire * (1.0 - q), 1.0, near) : 1.0);
  place(x, y + side * reach / cosine);
  finish(kind, a.w, loud, focus, clamp(b.xy, 0.0, 1.0));
  if (right < 0.5) light(uT - delay);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 uTexture; // beam, surface, edge
uniform vec4 uFill;   // body, contour, haze, grain
uniform vec3 uLight;  // glow, flare, weld
uniform float uPaper; // 1 in the light theme
uniform float uBeat;  // light of the beat, at the beam only
uniform float uScale, uHeight, uPitch, uClock; // texture px, texture steps
in vec3 vPosition; in vec4 vSound; in vec2 vTimbre;
in vec4 vFade; flat in float vKind; in float vThread; in vec3 vColor; in vec3 vCore; in vec3 vInk;
out vec4 color;

// Integer hash: the same on every GPU, with no stripes at large values.
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n = (n ^ (n >> 15)) * 2246822519u;
  return float((n ^ (n >> 13)) >> 8) / 16777215.0;
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Even texture, about -1..1. "fine" slides between four fixed sizes; scaling
// the coordinates instead would drag the pattern sideways as timbre changes.
// Each size is turned a little, so the noise lattice never lines up.
float field(vec2 p, float fine, float turn) {
  float sum = 0.0, power = 0.0, size = 8.5, angle = 0.5;
  for (int o = 0; o < 4; o++) {
    float d = float(o) - fine * 3.0;
    float w = exp(-d * d * 1.1);
    float c = cos(angle * turn), k = sin(angle * turn);
    vec2 q = vec2(c * p.x - k * p.y, k * p.x + c * p.y) / size;
    sum += w * (noise(q + float(o) * 37.0) * 2.0 - 1.0);
    power += w * w;
    size *= 0.65;
    angle += 0.9;
  }
  return sum / sqrt(power) * 1.5;
}
// Texture belongs to the string, so it stays put while light passes through
// it. It changes in place, blending from one still pattern to the next.
float simmer(vec2 p, float fine) {
  float step_ = floor(uClock), f = uClock - step_;
  f = f * f * (3.0 - 2.0 * f);
  float a = field(p + 61.0 * step_, fine, 1.0), b = field(p + 61.0 * (step_ + 1.0), fine, 1.0);
  return mix(a, b, f) / sqrt(f * f + (1.0 - f) * (1.0 - f));
}
float bell(float d, float w) { d /= w; return exp(-d * d); }

void main() {
  // Distance from the line, taken per pixel: every varying here is constant
  // across the strip, so a sheared quad cannot tear the profile.
  float v = (gl_FragCoord.y / uScale - (uHeight - vPosition.x)) * vFade.w;
  float h = vPosition.y;
  float loud = vSound.x, tonal = vSound.y;
  float detail = vFade.x, energy = vFade.y, focus = vFade.z;
  vec3 light;

  vec2 at = vec2(gl_FragCoord.x / uScale, v) / uPitch;

  if (vKind > 4.5) {
    // The beam at rest: only enough to say where now is.
    float end = 1.0 - abs(v) / h;
    float line = bell(vPosition.z, 1.0) * (0.13 + 0.3 * uBeat) + 0.07 * uBeat * bell(vPosition.z, 6.0);
    light = vec3(0.80, 0.86, 1.0) * line * smoothstep(0.0, 0.25, end) * uLight.z;
  } else if (vKind > 3.5) {
    // A contact. White-hot where the beam meets the ribbon, taking the
    // ribbon's colour further out. Roughness makes it sputter in place.
    float dx = vPosition.z, away = abs(v) / h;
    float fall = (1.0 - away) * (1.0 - away) / (1.0 + 18.0 * away * away);
    float sputter = max(0.0, 1.0 + 0.9 * vTimbre.y * simmer(vec2(0.0, at.y), 0.9));
    float ray = (bell(dx, 1.2) + 0.22 * bell(dx, 6.0)) * fall * sputter;
    float pool = bell(dx, 3.5 + 0.12 * vFade.x) * bell(v, 0.8 * vFade.x + 1.5) * step(0.5, tonal);
    vec3 hot = mix(vColor, vec3(1.0, 0.985, 0.96), exp(-5.0 * away));
    light = (hot * ray * (0.75 + 0.6 * vSound.z) + mix(vCore, vec3(1.0), 0.6) * pool * 0.7) * energy * uLight.z * (1.0 + 0.5 * uBeat);
  } else if (vKind < 0.5) {
    // A hit: a grainy cloud at the present, placed where its energy sits.
    float amount = loud * smoothstep(0.3, 0.8, 1.0 - tonal);
    float cloud = bell(v, h) * bell(vPosition.z, 1.0);
    float grain = max(0.0, 1.0 + uFill.w * simmer(at, 0.55) * 1.1);
    light = mix(vColor, vCore, 0.6 * amount) * cloud * grain * amount * energy * uFill.z;
    light += vCore * vSound.z * cloud * energy * uLight.y * 0.5 * amount;
  } else if (vKind > 1.5) {
    // Where the ribbon was.
    light = vColor * (bell(v, 1.3) + 0.35 * bell(v, 5.0)) * energy;
  } else {
    float voiced = smoothstep(0.1, 0.55, tonal);
    float seen = mix(0.30, 1.0, voiced * smoothstep(0.0, 0.1, loud));
    float strength = mix(0.45, 1.15, pow(max(loud, 0.0), 0.6)) * voiced;
    float brilliance = vTimbre.x, rough = vTimbre.y;
    float beam = uTexture.x, surface = uTexture.y, edge = uTexture.z;
    // Partials fuse, so nothing here is countable. Each treatment is one even
    // quality of the ribbon's light, fixed to the ribbon rather than to the sound.
    float kept = sqrt(detail) * vFade.w;
    float clear = smoothstep(0.02, 0.72, brilliance); // dull 0 .. brilliant 1

    // Edge: feathered, then crisp, then frayed.
    float fill = bell(v, h * 0.9);
    if (edge > 0.0) {
      float y = v > 0.0 ? 11.5 : 73.5; // the two sides fray independently
      float fray = noise(vec2(at.x / 10.0, y)) * 0.6 + noise(vec2(at.x / 4.5, y)) * 0.4;
      fray = (fray * 2.0 - 1.0) * rough * 0.7 * kept;
      float soft = mix(0.7, 0.0, clear);
      float slab = 1.0 - smoothstep(1.0 - soft - 0.8 / h, 1.0 + soft * 0.6 + 0.8 / h, abs(v) / h + fray);
      fill = mix(fill, slab * mix(0.75, 0.85, clear), edge * smoothstep(0.0, 0.35, clear + rough));
    }

    // Surface: grain, finer with brilliance and stronger with roughness.
    float shade = 1.0;
    if (surface > 0.0) {
      float n = simmer(at, 0.15 + 0.75 * brilliance);
      // Too thin to hold a texture: single grains would read as beads.
      float room = smoothstep(3.0, 11.0, h);
      shade = max(0.0, 1.0 + surface * kept * room * n * (0.06 + 0.72 * rough));
    }

    // Beam: the same light, diffuse when dull and gathered when brilliant.
    // The outer width never changes, because that is loudness.
    float bodyGain = mix(1.0, mix(1.05, 0.62, clear), beam);
    light = vColor * fill * uFill.x * bodyGain * shade * strength;
    float core = bell(v, h * mix(0.62, 0.15, clear) + 1.0);
    light += mix(vColor, vCore, 0.25 + 0.75 * clear) * core * mix(0.10, 1.1, clear * clear) * beam * mix(1.0, shade, 0.6) * strength;

    // The wire loses its edge further out, so the eye stays at the beam.
    float soft = vPosition.z;
    float line = bell(v, max(1.1, 0.8 + 0.07 * h) + 4.5 * soft) * (1.0 - 0.45 * soft);
    float lineGain = uFill.y * mix(1.0, mix(0.22, 1.0, clear), beam * detail);
    light += mix(vColor, vCore, 0.5 * focus) * line * lineGain;
    light += vColor * bell(v, h + 14.0 * vFade.w) * uLight.x * 0.5 * strength * loud;
    light += vCore * vSound.z * bell(v, h * 0.7 + 2.0) * uLight.y * loud * detail * voiced;
    // The ribbon is an object: between sounds its thread is still there.
    vec3 thread = vColor * line * 0.26;
    light *= mix(0.6, 1.0, vFade.w) * mix(0.18, 1.0, min(energy, 1.6)) * seen * (1.0 + 0.55 * focus * loud);
    light = max(light, thread * vThread);
  }
  light = clamp(light, 0.0, 1.0);
  if (uPaper > 0.5) {
    // As strong as the light is, there is ink. The curve keeps a ribbon as wide
    // to the eye as in the dark (themes.spec.ts measures it). Where the light turns white, the
    // ink is deeper: at the beam, in a brilliant core, on what is selected.
    float strong = max(light.r, max(light.g, light.b));
    float white = min(light.r, min(light.g, light.b)) / max(strong, 1e-4);
    vec3 pigment = max(mix(vInk, vInk * vInk, white), vec3(0.015));
    light = 1.0 - pow(pigment, vec3(pow(strong, 1.6)));
  }
  float dither = (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  color = vec4(clamp(light + dither, 0.0, 1.0), 1.0);
}`;

export type FlowRenderer = {
  setLayers(layers: readonly FlowLayer[]): void;
  /** Cheap: fader, focus or lane changes without re-uploading analysis. */
  updateLayers(layers: readonly FlowLayer[]): void;
  /**
   * The data of this layer changed in place, as a live take does. Follow with
   * `updateLayers` if its start time or count changed too.
   */
  refresh(layer: number): void;
  render(
    T: number,
    params: FlowParams,
    view: FlowView,
    beats: readonly number[],
    selection: FlowSelection | null,
    backdrop: Backdrop | null,
    palette: StagePalette,
  ): void;
  dispose(): void;
};

export type Backdrop = {
  /** Left of the beam, and right of it. */
  left: Rgb;
  right: Rgb;
};

export function createFlowRenderer(
  canvas: HTMLCanvasElement,
  options: { preserveDrawingBuffer?: boolean } = {},
): FlowRenderer | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
    preserveDrawingBuffer: options.preserveDrawingBuffer ?? false,
  });
  if (!gl) return null;

  const flow = link(gl, VERTEX, FRAGMENT);
  const at = locations(gl, flow);
  const data = gl.createTexture();
  const buffer = gl.createBuffer();
  const array = gl.createVertexArray();
  let instances = new Float32Array(0);
  let lines: readonly FlowLayer[] = [];
  let firstRows: number[] = []; // of each line in the texture
  let loaded = new Int32Array(0); // page in each row, -1 = none
  /** Instances of String mode close up, and with the hits of the past. */
  let count = 0;
  let countLookingBack = 0;

  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, INSTANCE_FLOATS * 4, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }

  /** Lines keep their rows until another kind of line takes their place. */
  function placeLines(): void {
    const rows = [0];
    for (const layer of lines) rows.push(rows.at(-1)! + rowsOf(layer));
    const isSame =
      rows.length === firstRows.length &&
      rows.every((row, i) => row === firstRows[i]);
    if (isSame) return;
    firstRows = rows;
    allocate(rows.at(-1)!);
    instances = new Float32Array((lines.length * 3 + 1) * INSTANCE_FLOATS);
  }

  /** Whether it had to be sent. */
  function loadPage(i: number, level: number, page: number): boolean {
    const row = firstRows[i] + level * PAGES + (page % pagesOf(lines[i]));
    if (loaded[row] === page) return false;
    const data = lineAt(lines[i], level);
    const frames = Math.min(
      FRAMES_PER_ROW,
      data.length / CHANNELS - page * FRAMES_PER_ROW,
    );
    gl!.texSubImage2D(
      gl!.TEXTURE_2D,
      0,
      0,
      row,
      frames * 2,
      1,
      gl!.RGBA,
      gl!.FLOAT,
      data,
      page * FLOATS_PER_ROW,
    );
    loaded[row] = page;
    return true;
  }

  // Only what is in view is on the GPU, so memory and frame time do not depend
  // on how long the song is. The next page is fetched early, one line per
  // frame, so crossing into it costs nothing.
  function loadAround(T: number, history: number, level: number): void {
    let spare = 1;
    for (let i = 0; i < lines.length; i++) {
      const { line, kind } = lines[i];
      if (line.count === 0) continue;
      const levels = kind === ECHO ? 1 : LEVELS;
      for (let l = 0; l < levels; l++) {
        const isInView = level > l - 1 && level < l + 1;
        if (!isInView && l > 0) continue;
        const reach = isInView ? history : Math.min(history, NEWEST_REACH);
        if (loadLevel(i, l, T, reach, spare > 0)) spare--;
      }
    }
  }

  /** Whether the next page was sent as well. */
  function loadLevel(
    i: number,
    level: number,
    T: number,
    reach: number,
    maySpare: boolean,
  ): boolean {
    const last = pageAt(i, level, T + 0.2);
    const first = Math.max(
      pageAt(i, level, T - reach),
      last - pagesOf(lines[i]) + 1,
    );
    for (let page = first; page <= last; page++) loadPage(i, level, page);
    const isInTime = pageAt(i, level, T + LOOK_AHEAD) > last;
    return maySpare && isInTime && loadPage(i, level, last + 1);
  }

  function pageAt(i: number, level: number, t: number): number {
    const { line, startTime } = lines[i];
    const frame = (t - startTime) / line.hop - 1;
    const page = clamp(frame, 0, line.count - 1) / COARSENING ** level;
    return Math.floor(page / FRAMES_PER_ROW);
  }

  function clearTo([red, green, blue]: Readonly<Rgb>): void {
    gl!.clearColor(red, green, blue, 1);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
  }

  function allocate(rows: number): void {
    loaded = new Int32Array(rows).fill(-1);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, data);
    nearest(gl!);
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      gl!.RGBA32F,
      FRAMES_PER_ROW * 2,
      Math.max(1, rows),
      0,
      gl!.RGBA,
      gl!.FLOAT,
      null,
    );
  }

  // Ribbons and hits each get a contact on the beam, drawn after them from
  // the same data. The beam's own line comes last, and after it what only shows
  // when looking back.
  function updateLayers(layers: readonly FlowLayer[]): void {
    lines = layers;
    placeLines();
    let n = 0;
    const add = (
      layer: FlowLayer,
      i: number,
      kind: number,
      laneCount: number,
    ) =>
      instances.set(
        [
          firstRows[i],
          layer.line.count,
          layer.line.hop,
          layer.startTime,
          layer.hue,
          layer.gain,
          layer.opacity,
          kind,
          layer.lane,
          laneCount,
          layer.laneLow,
          layer.laneHigh,
        ],
        n++ * INSTANCE_FLOATS,
      );
    layers.forEach((layer, i) => add(layer, i, layer.kind, layer.laneCount));
    layers.forEach((layer, i) => {
      // A negative lane count marks a hit.
      if (layer.kind === 1) add(layer, i, 4, layer.laneCount);
      if (layer.kind === 0) add(layer, i, 4, -layer.laneCount);
    });
    instances.fill(0, n * INSTANCE_FLOATS);
    instances.set([0, 1, 1, 0, 0, 1, 1, 5, 0, 1, 0, 1], n++ * INSTANCE_FLOATS);
    count = n;
    layers.forEach((layer, i) => {
      if (layer.kind === 0) add(layer, i, PAST_HIT, layer.laneCount);
    });
    countLookingBack = n;
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
    gl!.bufferData(gl!.ARRAY_BUFFER, instances, gl!.DYNAMIC_DRAW);
  }

  return {
    setLayers(layers) {
      firstRows = [];
      updateLayers(layers);
    },
    updateLayers,
    refresh(layer) {
      loaded.fill(-1, firstRows[layer], firstRows[layer + 1]);
    },
    render(T, p, view, beats, selection, backdrop, palette) {
      const width = Math.round(view.width * view.scale);
      const height = Math.round(view.height * view.scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      clearTo(backdrop?.left ?? palette.ground);
      if (backdrop) {
        const beam = Math.round(p.now * width);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(beam, 0, width - beam, height);
        clearTo(backdrop.right);
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.enable(gl.BLEND);
      // Screen: 1 - (1 - a)(1 - b). Light adds and cannot overflow. Ink is the
      // same without the light: each lets through what the others have left.
      gl.blendFunc(palette.isPaper ? gl.ZERO : gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      gl.activeTexture(gl.TEXTURE0);

      if (count > 0) {
        const columns = Math.max(
          160,
          Math.min(640, Math.round(view.width / 1.5)),
        );
        // Tuned on a 390 x 620 stage; larger ones keep the same picture.
        const unit = clamp(
          Math.min(view.width / 390, view.height / 620),
          0.75,
          1.8,
        );
        gl.useProgram(flow);
        gl.bindVertexArray(array);
        gl.bindTexture(gl.TEXTURE_2D, data);
        const isLookingBack = p.lookingBack > 0;
        const perColumn = isLookingBack ? (2 * p.travel) / (columns - 1) : 0;
        const level = isLookingBack ? levelFor(perColumn) : 0;
        const rounding = ROUNDING * (1 - p.lookingBack);
        const reach = historyOf(p) + SMOOTHING_REACH + 2 * perColumn;
        loadAround(T, reach, level);
        gl.uniform1i(at.uData, 0);
        gl.uniform2f(at.uSize, view.width, view.height);
        gl.uniform1f(at.uT, T);
        gl.uniform3f(
          at.uSelection,
          selection?.lane ?? NO_LANE,
          selection?.start ?? 0,
          selection?.end ?? 0,
        );
        gl.uniform1f(at.uColumns, columns);
        gl.uniform1f(at.uScale, view.scale);
        gl.uniform1f(at.uPitch, p.textureScale * unit);
        gl.uniform1f(at.uClock, T * p.simmer);
        gl.uniform1f(at.uHeight, view.height);
        gl.uniform4f(
          at.uString,
          p.now * view.width,
          p.travel,
          rounding * rounding,
          rounding,
        );
        gl.uniform3f(at.uPast, p.lookingBack, level, p.lookingBack * perColumn);
        gl.uniform1f(at.uWire, p.wire);
        gl.uniform1f(at.uPaper, palette.isPaper ? 1 : 0);
        gl.uniform4f(at.uMotion, p.damping, p.dispersion, p.pulse, p.focus);
        gl.uniform4f(
          at.uPlace,
          p.burst * unit,
          p.echo,
          p.weldReach * unit,
          p.ripple,
        );
        gl.uniform4f(
          at.uShape,
          p.excursion,
          p.lanes,
          p.thickness * unit,
          p.glow,
        );
        gl.uniform4f(at.uTone, p.lightMin, p.lightMax, p.chroma, p.focusGain);
        gl.uniform3f(at.uTexture, p.beam, p.surface, p.edge);
        gl.uniform4f(at.uFill, p.body, p.contour, p.haze, p.grain);
        gl.uniform3f(at.uLight, p.glow, p.flare, p.weld);
        gl.uniform1f(at.uBeat, p.beatBeam * beatLight(beats, T, p.beatDecay));
        gl.drawArraysInstanced(
          gl.TRIANGLE_STRIP,
          0,
          columns * 2,
          isLookingBack ? countLookingBack : count,
        );
      }
    },
    dispose() {
      gl.deleteTexture(data);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(array);
      gl.deleteProgram(flow);
    },
  };
}

function pagesOf({ kind }: FlowLayer): number {
  return kind === ECHO ? ECHO_PAGES : PAGES;
}

function rowsOf({ kind }: FlowLayer): number {
  return kind === ECHO ? ECHO_PAGES : PAGES * LEVELS;
}

function lineAt({ line }: FlowLayer, level: number): Float32Array {
  return level === 0 ? line.data : line.coarser![level - 1];
}

/**
 * Which line to read when a column stands for this many seconds: 0 is the line
 * itself. A fraction blends two, within the range where neither skips frames.
 */
function levelFor(perColumn: number): number {
  const ideal = clamp(
    Math.log(perColumn / HOP) / Math.log(COARSENING),
    0,
    LEVELS - 1,
  );
  const finer = Math.floor(ideal);
  return finer + smoothstep(0.1, 0.5, ideal - finer);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function nearest(gl: WebGL2RenderingContext): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

function link(
  gl: WebGL2RenderingContext,
  vs: string,
  fs: string,
): WebGLProgram {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (
      !gl.getShaderParameter(shader, gl.COMPILE_STATUS) &&
      !gl.isContextLost()
    ) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'shader failed');
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');
  }
  return program;
}

function locations(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const out: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const { name } = gl.getActiveUniform(program, i)!;
    out[name] = gl.getUniformLocation(program, name);
  }
  return out;
}
