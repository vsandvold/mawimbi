import { useEffect, useState } from 'react';
import { type TrackId } from '../tracks/types';
import { FlowLineClient } from './FlowLineClient';
import { FlowScene } from './FlowScene';

/** Tells one track which seconds are on the screen, in project time. */
export type WindowReporter = (start: number, end: number) => void;

export type FlowEngine = {
  scene: FlowScene;
  lines: FlowLineClient;
  windows: Map<TrackId, WindowReporter>;
  /** Run before every frame, so that it shows the newest. */
  updates: Set<() => void>;
};

/** What String mode draws from, alive as long as the view is mounted. */
export function useFlowEngine(): FlowEngine {
  const [engine] = useState(createEngine);
  useEffect(() => () => engine.lines.dispose(), [engine]);
  return engine;
}

function createEngine(): FlowEngine {
  const scene = new FlowScene();
  return {
    scene,
    lines: new FlowLineClient((trackId, lines) =>
      scene.setLines(trackId, lines),
    ),
    windows: new Map(),
    updates: new Set(),
  };
}
