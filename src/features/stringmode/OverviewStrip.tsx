import { useEffect, useRef } from 'react';
import { STRING_MODE } from './flowParams';
import { paintOverview } from './overview';
import { type FlowEngine } from './useFlowEngine';

/** What a frame is put around, in seconds of the song. */
export type StripFrame = { start: number; end: number };

/** Long enough after a scrub to see where it ended. */
const LINGER_MS = 500;
/** Per frame, so that drawing the strip does not make the scrub stutter. */
const PAINT_MS = 4;

type OverviewStripProps = {
  engine: FlowEngine;
  getTime: () => number;
  isScrubbing: () => boolean;
  /** Stays, instead of going with the scrub. */
  isPinned: boolean;
  getFrame: () => StripFrame | null;
  totalTime: number;
};

/**
 * The whole song as String mode in miniature, there while a finger or a wheel
 * moves through it, and while a drawer is open that is about a part of it. The big picture shows less
 * than a second.
 *
 * Runs with the frames of the stage and sets no React state, because the
 * timeline must not render while it is being scrubbed.
 */
const OverviewStrip = (props: OverviewStripProps) => {
  const stripRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef(props);
  latestRef.current = props;
  const { scene, updates } = props.engine;

  useEffect(() => {
    const strip = stripRef.current!;
    const canvas = canvasRef.current!;
    const marker = markerRef.current!;
    const frame = frameRef.current!;
    const drawn = { version: -1, totalTime: 0, width: 0 };
    let hideAt = 0;
    let width = 0;
    let painting: Generator<void> | null = null;
    // Shown when it is done, so that the strip never flashes empty.
    let canvasToCome: HTMLCanvasElement | null = null;
    let framed: StripFrame | null = null;
    let framedWidth = 0;

    const observer = new ResizeObserver(([{ contentRect }]) => {
      width = contentRect.width;
    });
    observer.observe(strip);

    const draw = (totalTime: number) => {
      const version = scene.contentVersion;
      const isCurrent =
        drawn.version === version &&
        drawn.totalTime === totalTime &&
        drawn.width === width;
      if (!isCurrent) {
        Object.assign(drawn, { version, totalTime, width });
        const scale = Math.min(2, window.devicePixelRatio || 1);
        canvasToCome = document.createElement('canvas');
        canvasToCome.width = Math.round(width * scale);
        canvasToCome.height = Math.round(canvas.clientHeight * scale);
        const context = canvasToCome.getContext('2d');
        const layers = scene.getLayersAtRest();
        painting = context
          ? paintOverview(
              context,
              layers,
              totalTime,
              STRING_MODE,
              scene.palette,
            )
          : null;
      }
      const startedAt = performance.now();
      while (painting && performance.now() - startedAt < PAINT_MS) {
        if (!painting.next().done) continue;
        painting = null;
        // Setting the size also clears the canvas.
        canvas.width = canvasToCome!.width;
        canvas.height = canvasToCome!.height;
        if (canvas.width === 0) continue;
        canvas.getContext('2d')?.drawImage(canvasToCome!, 0, 0);
      }
    };

    const drawFrame = (next: StripFrame | null, totalTime: number) => {
      if (next === framed && width === framedWidth) return;
      framed = next;
      framedWidth = width;
      frame.hidden = next === null;
      if (!next) return;
      const toPx = (time: number) => (time / totalTime) * width;
      frame.style.left = `${toPx(next.start)}px`;
      frame.style.width = `${toPx(next.end - next.start)}px`;
    };

    const update = () => {
      const { getTime, isScrubbing, isPinned, getFrame, totalTime } =
        latestRef.current;
      const now = performance.now();
      if (isScrubbing()) hideAt = now + LINGER_MS;
      const isShown = (isPinned || now < hideAt) && totalTime > 0;
      if (strip.classList.contains('overview-strip--shown') !== isShown) {
        strip.classList.toggle('overview-strip--shown', isShown);
      }
      if (!isShown) return;
      draw(totalTime);
      drawFrame(isPinned ? getFrame() : null, totalTime);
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
      <div ref={frameRef} className="overview-strip__frame" hidden />
      <div ref={markerRef} className="overview-strip__now" />
    </div>
  );
};

export default OverviewStrip;
