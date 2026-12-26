import { useEffect, useRef } from 'react';
import { STRING_MODE } from './flowParams';
import { paintOverview } from './overview';
import { type FlowEngine } from './useFlowEngine';

/** Long enough after a scrub to see where it ended. */
const LINGER_MS = 500;
/** Per frame, so that drawing the strip does not make the scrub stutter. */
const PAINT_MS = 4;

type OverviewStripProps = {
  engine: FlowEngine;
  getTime: () => number;
  isScrubbing: () => boolean;
  totalTime: number;
};

/**
 * The whole song as String mode in miniature, there only while a finger or a
 * wheel moves through it. The big picture shows less than a second.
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
    let painting: Generator<void> | null = null;

    const observer = new ResizeObserver(([{ contentRect }]) => {
      width = contentRect.width;
    });
    observer.observe(strip);

    const draw = (totalTime: number) => {
      const { version } = scene;
      const isCurrent =
        drawn.version === version &&
        drawn.totalTime === totalTime &&
        drawn.width === width;
      if (!isCurrent) {
        Object.assign(drawn, { version, totalTime, width });
        const scale = Math.min(2, window.devicePixelRatio || 1);
        // Setting the size also clears the canvas.
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(canvas.clientHeight * scale);
        const context = canvas.getContext('2d');
        painting = context
          ? paintOverview(context, scene.layers, totalTime, STRING_MODE)
          : null;
      }
      const startedAt = performance.now();
      while (painting && performance.now() - startedAt < PAINT_MS) {
        if (painting.next().done) painting = null;
      }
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
