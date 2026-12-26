declare module 'signalsmith-stretch' {
  type StretchNode = AudioWorkletNode & {
    addBuffers(channels: Float32Array[]): Promise<number>;
    schedule(change: {
      active: boolean;
      input: number;
      output: number;
      rate: number;
      semitones: number;
    }): Promise<unknown>;
  };

  export default function SignalsmithStretch(
    context: BaseAudioContext,
    options: AudioWorkletNodeOptions,
  ): Promise<StretchNode>;
}
