// Plays the clips of a track, live and in the export (spec 013, decision 2).
// All of them share the one recording in memory, but for those at another pitch
// or length, which bring a rendered piece.
//
// Clips are not all started at once: a browser goes through every source that
// is still to come for each 3 ms of sound. 2,000 of them took more than twice
// the time that there is, and the sound stalled. So whoever plays them calls
// `schedule` again and again, always some seconds ahead.

import * as Tone from 'tone';
import { type Clip, SEND_EFFECTS, type SendEffectId } from './clips';
import { getSegmentEnd, toSegments, type Segment } from './clipSegments';

/** How far ahead to schedule. A page can be busy for a second or two. */
export const SCHEDULE_AHEAD_SECONDS = 4;
export const SCHEDULE_INTERVAL_SECONDS = 1;

/** In which one sound gives way to another when clips are exchanged. */
const EXCHANGE_FADE_SECONDS = 0.02;
/**
 * Asked for whole samples, a browser may round up and play one too many. A
 * quarter less was exact at 44.1 and 48 kHz.
 */
const LENGTH_MARGIN_SAMPLES = 0.25;

/** What clips are played of. A piece that is missing is silent. */
export type ClipSound = {
  recording: AudioBuffer;
  /** By `getPieceKey`. */
  pieces: ReadonlyMap<string, AudioBuffer>;
};

/** Where a clip plays into beside the track, if it has such an effect. */
export type ClipSends = Readonly<
  Record<SendEffectId, Tone.ToneAudioNode | null>
>;

export const NO_SENDS: ClipSends = { echo: null, space: null };

type Voice = {
  key: string;
  segment: Segment;
  source: AudioBufferSourceNode;
  gain: GainNode;
  sends: GainNode[];
  /** In samples of the song. */
  begin: number;
  getLevel: (position: number) => number;
};

/**
 * Starts the clips so that `position` in the song sounds at `when`, a time of
 * `context`. Only the first seconds are scheduled, see `ClipPlayback.schedule`.
 */
export function playClips(
  context: Tone.BaseContext,
  sound: ClipSound,
  clips: Clip[],
  output: Tone.ToneAudioNode,
  position: number,
  when: number,
  sends = NO_SENDS,
): ClipPlayback {
  return new ClipPlayback(context, sound, clips, output, position, when, sends);
}

export class ClipPlayback {
  private readonly sampleRate: number;
  /** The sample of the context at which the song begins. */
  private readonly origin: number;
  private segments: Segment[];
  private nextIndex = 0;
  private voices = new Set<Voice>();
  /** Nothing before this position of the song is played. */
  private earliest: number;
  /** Joining in to a clip clicks, unless it is where playback starts. */
  private isJoinFaded = false;

  constructor(
    private readonly context: Tone.BaseContext,
    private sound: ClipSound,
    clips: Clip[],
    private readonly output: Tone.ToneAudioNode,
    position: number,
    when: number,
    private readonly sends: ClipSends,
  ) {
    this.sampleRate = context.sampleRate;
    this.earliest = Math.round(position * this.sampleRate);
    this.origin = Math.round(when * this.sampleRate) - this.earliest;
    this.segments = this.toSegments(sound, clips);
    this.schedule(when);
    this.isJoinFaded = true;
  }

  get isScheduled(): boolean {
    return this.nextIndex >= this.segments.length;
  }

  /** Starts what begins until `until`. What was before `now` is over. */
  schedule(now: number, until = now + SCHEDULE_AHEAD_SECONDS): void {
    this.earliest = Math.max(this.earliest, this.toPosition(now));
    const end = this.toPosition(until);
    while (!this.isScheduled && this.segments[this.nextIndex].start < end) {
      this.start(this.segments[this.nextIndex]);
      this.nextIndex++;
    }
  }

  /**
   * Plays another sound or other clips from `when` on. What stays the same is
   * not touched, the rest is crossfaded.
   */
  exchange(sound: ClipSound, clips: Clip[], when: number): void {
    this.sound = sound;

    const playing = new Map<string, Voice[]>();
    for (const voice of this.voices) {
      const same = playing.get(voice.key) ?? [];
      playing.set(voice.key, [...same, voice]);
    }
    const kept = new Set<Voice>();
    this.segments = this.toSegments(sound, clips).filter((segment) => {
      const voice = playing.get(getKey(segment))?.pop();
      if (voice?.source.buffer !== this.getBuffer(segment)) return true;
      kept.add(voice!);
      return false;
    });
    this.nextIndex = 0;

    for (const voice of this.voices) {
      if (!kept.has(voice)) this.fadeOut(voice, when);
    }
    this.schedule(when);
  }

  stop(when: number): void {
    const position = this.toPosition(when);
    for (const voice of this.voices) {
      if (voice.begin >= position) this.release(voice);
      else voice.source.stop(when);
    }
    this.voices.clear();
    this.segments = [];
    this.nextIndex = 0;
  }

  /** Like `stop`, but what sounds then is not cut off with a click. */
  fadeAway(when: number): void {
    for (const voice of this.voices) this.fadeOut(voice, when);
    this.segments = [];
    this.nextIndex = 0;
  }

  private toSegments({ recording }: ClipSound, clips: Clip[]): Segment[] {
    const length = Math.round(recording.duration * this.sampleRate);
    return toSegments(clips, length, this.sampleRate).filter(
      (segment) => this.getBuffer(segment) !== undefined,
    );
  }

  private getBuffer({ piece }: Segment): AudioBuffer | undefined {
    const { recording, pieces } = this.sound;
    return piece === undefined ? recording : pieces.get(piece);
  }

  private toPosition(time: number): number {
    return Math.round(time * this.sampleRate) - this.origin;
  }

  private toTime(position: number): number {
    return (this.origin + position) / this.sampleRate;
  }

  private start(segment: Segment): void {
    const end = getSegmentEnd(segment);
    const begin = Math.max(segment.start, this.earliest);
    if (begin >= end) return;

    const isJoining = this.isJoinFaded && begin > segment.start;
    const joinFade = isJoining ? EXCHANGE_FADE_SECONDS * this.sampleRate : 0;
    const ramps = [
      { from: segment.start, to: segment.start + segment.fadeIn },
      { from: end, to: end - segment.fadeOut },
      { from: begin, to: begin + joinFade },
    ].filter(({ from, to }) => from !== to);

    const source = this.context.createBufferSource();
    source.buffer = this.getBuffer(segment)!;
    const gain = this.context.createGain();
    const voice: Voice = {
      key: getKey(segment),
      segment,
      source,
      gain,
      sends: this.connectSends(gain, segment),
      begin,
      getLevel: (position) => segment.gain * getRampLevel(ramps, position),
    };
    this.setLevels(voice, getTurningPoints(ramps, begin, end));

    source.connect(gain);
    Tone.connect(gain, this.output);
    source.onended = () => {
      this.release(voice);
      this.voices.delete(voice);
    };
    const skipped = begin - segment.start;
    source.start(
      this.toTime(begin),
      (segment.offset + skipped) / this.sampleRate,
      (segment.length - skipped - LENGTH_MARGIN_SAMPLES) / this.sampleRate,
    );
    this.voices.add(voice);
  }

  /** After volume and fades, so that these count for the effects as well. */
  private connectSends(gain: GainNode, segment: Segment): GainNode[] {
    return SEND_EFFECTS.flatMap((effectId) => {
      const target = this.sends[effectId];
      const level = segment.sends[effectId];
      if (!target || level === 0) return [];
      const send = this.context.createGain();
      send.gain.value = level;
      gain.connect(send);
      Tone.connect(send, target);
      return [send];
    });
  }

  private setLevels(
    { gain, begin, getLevel }: Voice,
    turningPoints: number[],
  ): void {
    let last = getLevel(begin);
    // The one below can take effect a sample after the source has begun, which
    // would let that one through at full level: a click.
    gain.gain.value = last;
    gain.gain.setValueAtTime(last, this.toTime(begin));
    for (const position of turningPoints) {
      const level = getLevel(position);
      // A browser works out a ramp for every sample, also a level one.
      if (level === last) {
        gain.gain.setValueAtTime(level, this.toTime(position));
      } else {
        gain.gain.linearRampToValueAtTime(level, this.toTime(position));
      }
      last = level;
    }
  }

  private fadeOut(voice: Voice, when: number): void {
    this.voices.delete(voice);
    const position = this.toPosition(when);
    if (voice.begin >= position) {
      this.release(voice);
      return;
    }
    const fadeEnd = when + EXCHANGE_FADE_SECONDS;
    const { gain } = voice.gain;
    // Removes the end of a ramp that is under way. The one to its level at
    // `when` takes the same way.
    gain.cancelScheduledValues(when);
    gain.linearRampToValueAtTime(voice.getLevel(position), when);
    gain.linearRampToValueAtTime(0, fadeEnd);
    voice.source.stop(fadeEnd);
  }

  private release({ source, gain, sends }: Voice): void {
    source.onended = null;
    source.disconnect();
    gain.disconnect();
    for (const send of sends) send.disconnect();
  }
}

function getKey(segment: Segment): string {
  const { start, offset, length, fadeIn, fadeOut, gain, piece } = segment;
  const { echo, space } = segment.sends;
  const how = [fadeIn, fadeOut, gain, echo, space, piece];
  return [start, offset, length, ...how].join();
}

/** Rises, or falls, from silence at `from` to the full level at `to`. */
type Ramp = { from: number; to: number };

/** Where fades overlap, the quieter one counts. */
function getRampLevel(ramps: Ramp[], position: number): number {
  const levels = ramps.map(({ from, to }) => (position - from) / (to - from));
  return Math.max(0, Math.min(1, ...levels));
}

/** Where the level changes its direction, between `begin` and `end`. */
function getTurningPoints(ramps: Ramp[], begin: number, end: number): number[] {
  const crossings = ramps.flatMap((a, i) =>
    ramps.slice(i + 1).map((b) => {
      const [slopeA, slopeB] = [a, b].map(({ from, to }) => 1 / (to - from));
      return (a.from * slopeA - b.from * slopeB) / (slopeA - slopeB);
    }),
  );
  const points = [...ramps.map(({ to }) => to), ...crossings, end];
  return [...new Set(points)]
    .filter((point) => point > begin && point <= end)
    .sort((a, b) => a - b);
}
