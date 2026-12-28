// The small worker behind `FlowLineClient`. It is not the analysis worker:
// that one is busy for ten seconds and more while Basic Pitch transcribes, and
// a ribbon has to follow an effect slider meanwhile.

import {
  type BuiltLines,
  FlowLineBuilder,
  type SoundChanges,
} from './flowLineBuilder';

const builder = new FlowLineBuilder();

self.onmessage = (event: MessageEvent<SoundChanges>) => {
  const built = builder.apply(event.data);
  self.postMessage(built, { transfer: lineBuffers(built) });
};

function lineBuffers(built: BuiltLines): Transferable[] {
  return built.lines.flatMap(([, { parts }]) =>
    parts.flatMap(({ line: { data, coarser = [] } }) =>
      [data, ...coarser].map(({ buffer }) => buffer as ArrayBuffer),
    ),
  );
}
