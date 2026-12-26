import { type CSSProperties, useEffect, useRef } from 'react';
import { timelineRenderLoop } from '../spectrogram/TimelineRenderLoop';
import { FlowStage } from './FlowStage';
import { type FlowParams } from './flowParams';
import { frameStats } from './frameStats';
import { type FlowEngine } from './useFlowEngine';

/** What smoothing reaches beyond the left end, and just ahead of the beam. */
const WINDOW_MARGIN_S = 0.3;
const WINDOW_LEAD_S = 0.1;

type StringStageProps = {
  engine: FlowEngine;
  getTime: () => number;
  getParams: () => FlowParams;
  isPlaying: () => boolean;
  /** Called when the browser refuses to draw, so the runway can take over. */
  onUnavailable: () => void;
  style?: CSSProperties;
};

/** The canvas. Everything it shows arrives through the engine and getters. */
const StringStage = ({ style, ...props }: StringStageProps) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latestRef = useRef(props);
  latestRef.current = props;

  useEffect(() => {
    const box = stageRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const { scene, windows } = latestRef.current.engine;

    const stage = new FlowStage(canvas, {
      scene,
      getTime: () => latestRef.current.getTime(),
      getParams: () => latestRef.current.getParams(),
      isPlaying: () => latestRef.current.isPlaying(),
      onDrawn: (time, params) => {
        const start = time - 2 * params.now * params.travel - WINDOW_MARGIN_S;
        const end = time + WINDOW_LEAD_S;
        for (const report of windows.values()) report(start, end);
      },
    });
    if (!stage.isUsable) {
      latestRef.current.onUnavailable();
      return;
    }

    frameStats.reset();
    const unregister = timelineRenderLoop.register({
      ignoresWindow: true,
      peekDirty: () => stage.isDirty(),
      measure: () => {},
      write: () => stage.draw(),
    });
    // The size comes from here, so that no frame has to read layout.
    const observer = new ResizeObserver(([{ contentRect }]) =>
      stage.resize(contentRect.width, contentRect.height),
    );
    observer.observe(box);
    if (import.meta.env.DEV && window.__mawimbi) {
      window.__mawimbi.stringMode = { getState: () => stage.state };
    }

    return () => {
      if (window.__mawimbi) delete window.__mawimbi.stringMode;
      observer.disconnect();
      unregister();
      stage.dispose();
    };
  }, []);

  return (
    <div ref={stageRef} className="string-mode__stage" style={style}>
      <canvas ref={canvasRef} className="string-mode__canvas" />
    </div>
  );
};

export default StringStage;
