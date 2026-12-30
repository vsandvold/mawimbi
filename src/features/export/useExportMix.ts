import { useCallback, useEffect, useRef, useState } from 'react';
import * as Tone from 'tone';
import useMessage, { dismissMessage } from '../../shared/message';
import { useAudioService } from '../audio/useAudioService';
import { type ProjectState } from '../project/projectPageReducer';
import { getChannelVolumeDb } from '../tracks/channelVolume';
import { getClips } from '../tracks/clips';
import { getMixCurvePoints, getTrackCurvePoints } from '../arrange/curves';
import { DEFAULT_EFFECT_AMOUNTS } from '../tracks/EffectsChain';
import { resolveEchoSync } from '../tracks/echoSync';
import type TrackService from '../tracks/TrackService';
import { DEFAULT_VOLUME, type Track } from '../tracks/types';
import { getAudibleTracks } from './audibleTracks';
import encodeWav from '../../shared/encodeWav';
import renderMix, { type MixTrack } from './renderMix';
import { saveFile, toFileName } from '../../shared/saveFile';

const MESSAGE_KEY = 'export-mix';
const WAV_TYPE = 'audio/wav';
const WAV_EXTENSION = 'wav';
/** Less than this is not worth a word. */
const MIN_REPORTED_DB = 0.1;

/** Saves what the open project sounds like as a WAV file. */
export const useExportMix = (getState: () => ProjectState) => {
  const { trackService, recordingService } = useAudioService();
  const message = useMessage();
  const [isExporting, setIsExporting] = useState(false);
  // The state is only visible after the next render, too late for two calls
  // in a row.
  const isBusyRef = useRef(false);
  const isClosedRef = useRef(false);

  // Whoever leaves the project does not expect a file any more.
  useEffect(() => {
    isClosedRef.current = false;
    return () => {
      isClosedRef.current = true;
      dismissMessage(MESSAGE_KEY);
    };
  }, []);

  const exportMix = useCallback(async () => {
    if (isBusyRef.current || recordingService.isTransportLocked()) return;
    isBusyRef.current = true;
    setIsExporting(true);
    message('Exporting the mix', { type: 'loading', key: MESSAGE_KEY });
    try {
      const { title, tracks, mixEffects, mixCurves } = await waitForSound(
        getState,
        trackService,
      );
      const mixTracks = toMixTracks(tracks, trackService);
      if (isClosedRef.current) return;
      if (mixTracks.length === 0) {
        message('There is nothing to export', {
          type: 'info',
          key: MESSAGE_KEY,
        });
        return;
      }
      const { sampleRate } = Tone.getContext();
      const mix = await renderMix(
        mixTracks,
        mixEffects ?? DEFAULT_EFFECT_AMOUNTS,
        getMixCurvePoints(mixCurves, tracks),
        sampleRate,
      );
      if (isClosedRef.current) return;

      const fileName = toFileName(title, WAV_EXTENSION);
      const wav = encodeWav(mix.channels, mix.sampleRate);
      saveFile(new Blob([wav], { type: WAV_TYPE }), fileName);
      message(describeResult(fileName, mix.reductionDb), {
        type: 'success',
        key: MESSAGE_KEY,
      });
    } catch (error) {
      console.warn('[export] Could not export the mix', error);
      if (isClosedRef.current) return;
      message('Could not export the mix', { type: 'error', key: MESSAGE_KEY });
    } finally {
      isBusyRef.current = false;
      setIsExporting(false);
    }
  }, [getState, message, recordingService, trackService]);

  return { exportMix, isExporting };
};

/** The project once every track in the mix sounds as it was set to. */
async function waitForSound(
  getState: () => ProjectState,
  trackService: TrackService,
): Promise<ProjectState> {
  let state: ProjectState;
  do {
    // An edit reaches the tracks' sound with the next render of the page.
    await new Promise((resolve) => setTimeout(resolve));
    state = getState();
    await trackService.whenSoundReady(
      getAudibleTracks(state.tracks).map(({ trackId }) => trackId),
    );
  } while (state !== getState());
  return state;
}

/** A track whose sound could not be loaded is left out, as in playback. */
function toMixTracks(tracks: Track[], trackService: TrackService): MixTrack[] {
  return getAudibleTracks(tracks).flatMap((track) => {
    const sound = trackService.retrieveSound(track.trackId);
    const clips = getClips(track);
    if (!sound || clips.length === 0) return [];
    return {
      sound,
      clips,
      volumeDb: getChannelVolumeDb(
        track.volume ?? DEFAULT_VOLUME,
        trackService.retrieveNormalizationGainDb(track.trackId),
      ),
      curves: getTrackCurvePoints(track),
      effects: track.effects ?? DEFAULT_EFFECT_AMOUNTS,
      echoSync: resolveEchoSync(track.echoSync, track.tempo),
    };
  });
}

function describeResult(fileName: string, reductionDb: number): string {
  const saved = `Exported ${fileName}`;
  return reductionDb < MIN_REPORTED_DB
    ? saved
    : `${saved}. It was too loud, so it was turned down by ${reductionDb.toFixed(1)} dB.`;
}
