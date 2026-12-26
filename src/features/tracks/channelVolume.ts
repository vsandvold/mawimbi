import { sliderToDb } from './sliderDb';

/** `Tone.Channel` mixes everything down to one channel unless told otherwise. */
export const TRACK_CHANNEL_COUNT = 2;

/**
 * Web Audio's panner plays a one-channel sound in the middle 3 dB down on each
 * side, but leaves two channels as they are. Tracks were in one channel once,
 * and saved volumes date from then. A mono file needs this as well: the
 * two-channel panner gets it as two equal sides.
 */
export const STEREO_GAIN_DB = 20 * Math.log10(Math.SQRT1_2);

/** Volume of a track's `Tone.Channel` for a fader position from 0 to 100. */
export function getChannelVolumeDb(
  sliderVolume: number,
  normalizationGainDb: number,
): number {
  return sliderToDb(sliderVolume) + normalizationGainDb + STEREO_GAIN_DB;
}
