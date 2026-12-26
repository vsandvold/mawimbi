import { type CSSProperties, useEffect, useRef, useState } from 'react';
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
  params: FlowParams;
  isPlaying: () => boolean;
  style?: CSSProperties;
};

/** The canvas. Everything it shows arrives through the engine and the props. */
const StringStage = ({ style, ...props }: StringStageProps) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latestRef = useRef(props);
  latestRef.current = props;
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
        const start = time - 2 * params.now * params.travel - WINDOW_MARGIN_S;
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

export default StringStage;
