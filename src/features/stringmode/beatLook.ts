import { type FlowParams } from './flowParams';

type BeatLook = Pick<FlowParams, 'beatBeam' | 'beatWave'>;

const LOOKS: Record<string, BeatLook> = {
  off: { beatBeam: 0, beatWave: 0 },
  beam: { beatBeam: 1, beatWave: 0 },
  wave: { beatBeam: 0, beatWave: 1 },
  both: { beatBeam: 1, beatWave: 1 },
};

/**
 * TEMPORARY, for the owner to compare looks on a phone: open the app with
 * `?beat=off`, `beam`, `wave` or `both`. Delete this file once one is chosen
 * and `STRING_MODE` holds it. Read once, because navigation drops the query.
 */
export const BEAT_LOOK: BeatLook | undefined =
  LOOKS[new URLSearchParams(window.location.search).get('beat') ?? ''];
