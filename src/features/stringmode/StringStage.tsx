import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useStretchWithPanel } from '../../shared/bottomSheet/panelMotion';
import { usePlaybackService } from '../playback/usePlaybackService';
import { getPartFinder } from '../selection/partFinder';
import {
  isZoomedByUser,
  setHistoryInView,
  setWidestZoom,
} from '../timeline/zoomSignals';
import { useZoom } from '../timeline/useZoom';
import { type FlowScene } from './FlowScene';
import { FlowStage } from './FlowStage';
import {
  type FlowParams,
  historyOf,
  lookBack,
  zoomForHistory,
} from './flowParams';
import { LONGEST_HISTORY } from './flowRenderer';
import { frameStats } from './frameStats';
import { type FlowEngine } from './useFlowEngine';

/** What smoothing reaches beyond the left end, and just ahead of the beam. */
const WINDOW_MARGIN_S = 0.3;
const WINDOW_LEAD_S = 0.1;
/**
 * The most that counts as on the screen. Effects are previewed within it, and
 * a minute of sound would take too long to follow a slider.
 */
const LONGEST_WINDOW_S = 3;
/** Beyond the song, so that its first moment does not stick to the edge. */
const SONG_MARGIN = 1.03;

type StringStageProps = {
  engine: FlowEngine;
  getTime: () => number;
  /** As far as the zoom alone decides. How far back it goes depends on the size. */
  params: FlowParams;
  isPlaying: () => boolean;
  /** What the panel leaves of the screen. The canvas stretches along with it. */
  drawerHeight: number;
  style?: CSSProperties;
};

/** The canvas. Everything it shows arrives through the engine and the props. */
const StringStage = ({
  style,
  params,
  drawerHeight,
  ...props
}: StringStageProps) => {
  const [width, setWidth] = useState(0);
  const { pixelsPerSecond } = useZoom();
  // One object until one of them changes: the stage compares by reference.
  const shownParams = useMemo(
    () => lookBack(params, pixelsPerSecond, width),
    [params, pixelsPerSecond, width],
  );
  const lastZoomRef = useRef(pixelsPerSecond);
  useLayoutEffect(() => {
    const history = historyOf(shownParams);
    setHistoryInView(history);
    // Another width shows more or less as well, but nobody asked for that.
    const isZoomed = lastZoomRef.current !== pixelsPerSecond;
    lastZoomRef.current = pixelsPerSecond;
    if (isZoomed && isZoomedByUser()) getPartFinder()?.onZoom(history);
  }, [shownParams, pixelsPerSecond]);
  const { totalTime } = usePlaybackService();
  useEffect(() => {
    if (width === 0 || totalTime === 0) return;
    const everything = Math.min(SONG_MARGIN * totalTime, LONGEST_HISTORY);
    setWidestZoom(zoomForHistory(everything, width));
  }, [totalTime, width]);

  const stageRef = useRef<HTMLDivElement>(null);
  useStretchWithPanel(stageRef, drawerHeight);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = { ...props, params: shownParams };
  const latestRef = useRef(latest);
  latestRef.current = latest;
  const [canDraw, setCanDraw] = useState(true);

  useEffect(() => {
    const box = stageRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const { scene, windows, updates } = latestRef.current.engine;

    const stage = new FlowStage(canvas, {
      scene,
      getTime: () => latestRef.current.getTime(),
      getParams: () => latestRef.current.params,
      isPlaying: () => latestRef.current.isPlaying(),
      onDrawn: (time, params) => {
        blendWithPage(box, scene);
        const shown = historyOf(params) + WINDOW_MARGIN_S;
        const start = time - Math.min(shown, LONGEST_WINDOW_S);
        const end = time + WINDOW_LEAD_S;
        for (const report of windows.values()) report(start, end);
      },
    });
    if (!stage.isUsable) {
      setCanDraw(false);
      return;
    }

    frameStats.reset();
    let frame = requestAnimationFrame(function drawFrame() {
      frame = requestAnimationFrame(drawFrame);
      updates.forEach((update) => update());
      stage.draw();
    });
    // The size comes from here, so that no frame has to read layout.
    const observer = new ResizeObserver(([{ contentRect }]) => {
      stage.resize(contentRect.width, contentRect.height);
      setWidth(contentRect.width);
    });
    observer.observe(box);
    if (import.meta.env.DEV && window.__mawimbi) {
      window.__mawimbi.stringMode = { getState: () => stage.state };
    }

    return () => {
      if (window.__mawimbi) delete window.__mawimbi.stringMode;
      observer.disconnect();
      cancelAnimationFrame(frame);
      stage.dispose();
    };
  }, []);

  return (
    <div ref={stageRef} className="string-mode__stage" style={style}>
      {canDraw ? (
        <canvas ref={canvasRef} className="string-mode__canvas" />
      ) : (
        <p className="string-mode__notice" role="status">
          This browser cannot draw the timeline, because it has no WebGL 2.
          Sound, mixer, effects and recording work as usual.
        </p>
      )}
    </div>
  );
};

/**
 * Over a tint, the page does with the background what the renderer does with
 * tracks: light adds up, and ink lets through what is below. In the same frame
 * as the picture without a background of its own.
 */
function blendWithPage(box: HTMLElement, scene: FlowScene): void {
  const mode = scene.palette.isPaper ? 'multiply' : 'screen';
  box.style.mixBlendMode = scene.isOverTint ? mode : '';
}

export default StringStage;
