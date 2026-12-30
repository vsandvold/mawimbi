import { type Curves, MAX_RAMPS, type Ramp } from '../tracks/curves';

// Typed so that a new field has to be added.
const RAMP_FIELDS: Record<keyof Ramp, true> = {
  id: true,
  start: true,
  end: true,
  from: true,
  to: true,
};
const SETTINGS: Record<keyof Curves, true> = { volume: true, partVolume: true };
const MIX_SETTINGS = { volume: true };
const FULL_LEVEL = 1;

/** Why these cannot be the curves of a track, or `null` if they can. */
export function checkTrackCurves(curves: unknown): string | null {
  return checkCurves(curves, SETTINGS);
}

/** Its parts fade like all of it, because its echo is shared. */
export function checkMixCurves(curves: unknown): string | null {
  return checkCurves(curves, MIX_SETTINGS);
}

function checkCurves(curves: unknown, settings: object): string | null {
  if (!isObject(curves)) return 'curves must be an object';
  const unknown = findUnknown(curves, settings);
  if (unknown) return `There is no curve for ${unknown}`;
  for (const [setting, ramps] of Object.entries(curves)) {
    const reason = ramps === undefined ? null : checkRamps(setting, ramps);
    if (reason !== null) return reason;
  }
  return null;
}

function checkRamps(setting: string, volume: unknown): string | null {
  if (!Array.isArray(volume)) return `${setting} must be a list of ramps`;
  if (volume.length > MAX_RAMPS) return `There can be ${MAX_RAMPS} fades`;
  const ids = new Set<unknown>();
  for (const [index, ramp] of volume.entries()) {
    const reason = checkRamp(ramp);
    if (reason !== null) return `Fade ${index + 1}: ${reason}`;
    if (ids.has(ramp.id)) return `Fade ${index + 1}: id is taken`;
    ids.add(ramp.id);
  }
  return null;
}

function checkRamp(ramp: unknown): string | null {
  if (!isObject(ramp)) return 'must be an object';
  const unknown = findUnknown(ramp, RAMP_FIELDS);
  if (unknown) return `${unknown} is not known`;
  const { id, start, end, from, to } = ramp;
  if (typeof id !== 'string' || id === '') return 'id must be a text';
  if (!isWithin(start, Infinity)) return 'start must be a number from 0';
  if (!isWithin(end, Infinity) || (end as number) <= (start as number)) {
    return 'end must be after start';
  }
  return isWithin(from, FULL_LEVEL) && isWithin(to, FULL_LEVEL)
    ? null
    : `from and to must be numbers from 0 to ${FULL_LEVEL}`;
}

function isWithin(value: unknown, max: number): boolean {
  return Number.isFinite(value) && Number(value) >= 0 && Number(value) <= max;
}

/** Ignored, it would sound different from what was asked for. */
function findUnknown(value: object, known: object): string | undefined {
  return Object.keys(value).find((key) => !Object.hasOwn(known, key));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
