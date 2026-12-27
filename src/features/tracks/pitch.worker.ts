// Changes pitch and length with signalsmith-stretch.
//
// The library is made to run as an audio worklet, with a context for each
// render. Chromium never gives back the memory of such a context, and after
// about 125 of them, none started any more (measured, also with the garbage
// collected). So this worker stands in for the worklet: it runs the processor
// of the library itself, and one of them renders everything.

export type StretchRequest = {
  id: number;
  /** One per side, silence in front included. */
  channels: Float32Array<ArrayBuffer>[];
  sampleRate: number;
  outputLength: number;
  changes: StretchChange[];
};

/** From `output` on, `input` is heard, and what follows it. In seconds. */
export type StretchChange = {
  active: true;
  input: number;
  output: number;
  rate: number;
  semitones: number;
};

export type StretchResponse =
  { id: number; channels: Float32Array<ArrayBuffer>[] } | { error: string };

type FakePort = {
  onmessage: (event: { data: unknown[] }) => void;
  postMessage: (data: unknown[]) => void;
};
type Processor = {
  port: FakePort;
  process: (inputs: [], outputs: Float32Array[][]) => boolean;
};
type ProcessorClass = new (options: {
  numberOfOutputs: number;
  outputChannelCount: number[];
}) => Processor;

/** What a worklet always computes at a time. */
const BLOCK_SAMPLES = 128;

const scope = globalThis as unknown as Record<string, unknown> & {
  onmessage: (event: MessageEvent<StretchRequest>) => void;
  postMessage: (message: StretchResponse, transfer?: Transferable[]) => void;
};
let processorClass: Promise<ProcessorClass> | undefined;
/** By rate and number of channels, which cannot change. */
const processors = new Map<string, Promise<Processor>>();

scope.onmessage = async ({ data }) => {
  const { id } = data;
  try {
    const channels = await render(data);
    scope.postMessage(
      { id, channels },
      channels.map(({ buffer }) => buffer),
    );
  } catch (error) {
    scope.postMessage({ error: String(error) });
  }
};

async function render({
  channels,
  sampleRate,
  outputLength,
  changes,
}: StretchRequest): Promise<Float32Array<ArrayBuffer>[]> {
  const key = `${sampleRate} ${channels.length}`;
  let creation = processors.get(key);
  if (!creation) {
    creation = createProcessor(sampleRate, channels.length);
    processors.set(key, creation);
  }
  const processor = await creation;

  // From here on nothing waits, so that no other render gets in between.
  scope.sampleRate = sampleRate;
  scope.currentTime = 0;
  const call = (method: string, ...args: unknown[]) =>
    processor.port.onmessage({ data: [0, method, ...args] });
  call('dropBuffers');
  call('configure', { preset: 'default' });
  call('addBuffers', channels);
  for (const change of changes) call('schedule', change);

  const blocks = Math.ceil(outputLength / BLOCK_SAMPLES);
  const output = channels.map(() => new Float32Array(blocks * BLOCK_SAMPLES));
  for (let block = 0; block < blocks; block++) {
    const begin = block * BLOCK_SAMPLES;
    scope.currentTime = begin / sampleRate;
    processor.process(
      [],
      [output.map((side) => side.subarray(begin, begin + BLOCK_SAMPLES))],
    );
  }
  call('dropBuffers');
  return output;
}

async function createProcessor(
  sampleRate: number,
  channelCount: number,
): Promise<Processor> {
  processorClass ??= loadProcessorClass();
  const StretchProcessor = await processorClass;
  scope.sampleRate = sampleRate;
  scope.currentTime = 0;
  const processor = new StretchProcessor({
    numberOfOutputs: 1,
    outputChannelCount: [channelCount],
  });
  await new Promise<void>((resolve) => {
    processor.port.postMessage = ([message]) => {
      if (message === 'ready') resolve();
    };
  });
  return processor;
}

async function loadProcessorClass(): Promise<ProcessorClass> {
  return new Promise((resolve, reject) => {
    scope.AudioWorkletProcessor = class {
      port: FakePort = { onmessage: () => {}, postMessage: () => {} };
    };
    scope.registerProcessor = (_name: string, registered: ProcessorClass) =>
      resolve(registered);
    import('signalsmith-stretch').catch(reject);
  });
}
