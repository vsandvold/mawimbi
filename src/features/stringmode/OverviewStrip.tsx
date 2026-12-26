import { useEffect, useRef } from 'react';
import { drawOverview } from './overview';
import { type FlowEngine } from './useFlowEngine';

/** Long enough after a scrub to see where it ended. */
const LINGER_MS = 500;

type OverviewStripProps = {
  engine: FlowEngine;
  getTime: () => number;
  isScrubbing: () => boolean;
  totalTime: number;
};

/**
 * The whole song in one thin strip, there only while a finger or a wheel moves
 * through it. String mode itself shows less than a second.
 *
 * Runs with the frames of the stage and sets no React state, because the
 * timeline must not render while it is being scrubbed.
 */
const OverviewStrip = (props: OverviewStripProps) => {
  const stripRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef(props);
  latestRef.current = props;
  const { scene, updates } = props.engine;

  useEffect(() => {
    const strip = stripRef.current!;
    const canvas = canvasRef.current!;
    const marker = markerRef.current!;
    const drawn = { version: -1, totalTime: 0, width: 0 };
    let hideAt = 0;
    let width = 0;

    const observer = new ResizeObserver(([{ contentRect }]) => {
      width = contentRect.width;
    });
    observer.observe(strip);

    const draw = (totalTime: number) => {
      const { version } = scene;
      const isDrawn =
        drawn.version === version &&
        drawn.totalTime === totalTime &&
        drawn.width === width;
      if (isDrawn) return;
      Object.assign(drawn, { version, totalTime, width });
      const scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      const context = canvas.getContext('2d');
      if (context) drawOverview(context, scene.layers, totalTime);
    };

    const update = () => {
      const { getTime, isScrubbing, totalTime } = latestRef.current;
      const now = performance.now();
      if (isScrubbing()) hideAt = now + LINGER_MS;
      const isShown = now < hideAt && totalTime > 0;
      if (strip.classList.contains('overview-strip--shown') !== isShown) {
        strip.classList.toggle('overview-strip--shown', isShown);
      }
      if (!isShown) return;
      draw(totalTime);
      const share = Math.min(1, getTime() / totalTime);
      marker.style.transform = `translateX(${share * width}px)`;
    };
    updates.add(update);
    return () => {
      updates.delete(update);
      observer.disconnect();
    };
  }, [scene, updates]);

  return (
    <div ref={stripRef} className="overview-strip" aria-hidden="true">
      <canvas ref={canvasRef} className="overview-strip__tracks" />
      <div ref={markerRef} className="overview-strip__now" />
    </div>
  );
};

export default OverviewStrip;
