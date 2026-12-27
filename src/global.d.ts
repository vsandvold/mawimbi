import type TrackAnalysisCache from './features/analysis/TrackAnalysisCache';
import type ProjectHistory from './features/project/ProjectHistory';
import type PlaybackService from './features/playback/PlaybackService';
import type { StageState } from './features/stringmode/FlowStage';
import type { hasActivePreviewOverlay } from './features/analysis/previewOverlayRegistry';

declare global {
  interface Window {
    TONE_SILENCE_LOGGING: boolean;
    webkitOfflineAudioContext: OfflineAudioContext;
    /**
     * Dev-only e2e verification bridge (mawimbi#480) — read-only access to
     * service state that e2e tests cannot otherwise observe (worker-produced
     * data with no DOM/CSS surface, e.g. transcribed melody notes; the real
     * Tone.Transport position, which a pinch-zoom test would otherwise have
     * to re-derive from scrollTop/pixelsPerSecond — exactly the kind of
     * pixel-math proxy this bridge exists to avoid, mawimbi#476). Never set
     * outside `import.meta.env.DEV`, so it does not exist on deployed
     * builds; e2e always runs against `npm start` (playwright.config.ts).
     *
     * `previewOverlay` (mawimbi#543, spec 006 milestone 6) reports whether
     * a track currently has a live effects-preview overlay showing — the
     * overlay itself lives in React state local to each `StringTrack`, with
     * no other DOM/CSS surface an e2e test could poll.
     *
     * `debugGetGlobalContextName` (mawimbi#554) reports the process-global
     * Tone context's class name — the only way an e2e test can observe
     * whether something stranded it on a defunct `OfflineContext` (see
     * `renderTrackOffline.ts`'s module comment) instead of the real,
     * always-`'Context'` live app context.
     *
     * `getRhythm` (mawimbi#567, spec 008 milestone 1) exposes worker-produced
     * rhythm data (beat ticks, tempo, confidence, onsets) the same way
     * `getMelody` exposes transcribed notes — no DOM/CSS surface an e2e test
     * could otherwise read this from.
     *
     * `getPercepts` (spec 010, M2) does the same for what String mode draws
     * from.
     *
     * `stringMode` (spec 010, M3) reports the last picture String mode drew:
     * its time, parameters and layers. Present only while it is mounted,
     * which makes it the test for "String mode is the view" as well.
     *
     * `project` (spec 011) edits the open project without touching a control.
     * Present only while a project is open.
     */
    __mawimbi?: {
      trackAnalysis: Pick<
        TrackAnalysisCache,
        'get' | 'getMelody' | 'getRhythm' | 'getPercepts'
      >;
      playback: Pick<
        PlaybackService,
        'getEngineTime' | 'getHeardTime' | 'seekTo' | 'setTotalTime'
      >;
      previewOverlay: { hasOverlay: typeof hasActivePreviewOverlay };
      debugGetGlobalContextName: () => string;
      project?: Pick<ProjectHistory, 'getState' | 'edit' | 'undo' | 'redo'> & {
        exportMix: () => Promise<void>;
      };
      stringMode?: { getState: () => StageState };
    };
  }
}

export {};
