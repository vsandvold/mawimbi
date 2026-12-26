// TrackPlayer — plays a track's sound at its place on the transport, and lets
// the sound be exchanged while it plays. What is connected to `output` stays,
// so volume, mute and effects cannot get lost on the way (#212).

import * as Tone from 'tone';

const CROSSFADE_SECONDS = 0.02;
const SILENT_DB = -100;
const NO_FADE = 0;
/** Timers are not exact, and one too early would cut the crossfade. */
const DISPOSE_MARGIN_SECONDS = 0.1;
const MS_PER_SECOND = 1000;
const RETRY_MS = 10;

class TrackPlayer {
  readonly output = new Tone.Gain();
  private player: Tone.Player | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  // Players that are fading out.
  private readonly retiring = new Map<
    Tone.Player,
    ReturnType<typeof setTimeout>
  >();

  constructor(
    private readonly startTime: number,
    private readonly audioOffset: number,
  ) {}

  setSound(audioBuffer: AudioBuffer): void {
    clearTimeout(this.retryTimer);
    if (this.isAboutToBegin()) {
      this.retryTimer = setTimeout(() => this.setSound(audioBuffer), RETRY_MS);
      return;
    }
    const previous = this.player;
    const isExchange =
      previous !== null && Tone.getTransport().state === 'started';

    const player = new Tone.Player(audioBuffer);
    player.connect(this.output);
    // Joins in at once if the transport is running.
    player.fadeIn = isExchange ? CROSSFADE_SECONDS : NO_FADE;
    player.sync().start(this.startTime, this.audioOffset);
    // Later starts play the attack as it is.
    player.fadeIn = NO_FADE;
    this.player = player;

    if (isExchange) this.fadeOut(previous);
    else previous?.dispose();
  }

  dispose(): void {
    clearTimeout(this.retryTimer);
    // Also takes them off the transport, which would go on starting them.
    this.player?.dispose();
    this.player = null;
    for (const [player, timer] of this.retiring) {
      clearTimeout(timer);
      player.dispose();
    }
    this.retiring.clear();
    this.output.dispose();
  }

  // Tone starts what lies ahead of the transport, and joins in to what has
  // begun to sound. A player made while its beginning lies between the two is
  // forgotten: silent until the next press of play.
  private isAboutToBegin(): boolean {
    const transport = Tone.getTransport();
    if (transport.state !== 'started') return false;
    const soundingAt = transport.getSecondsAtTime(
      Tone.getContext().immediate(),
    );
    return soundingAt <= this.startTime && this.startTime <= transport.seconds;
  }

  // The new sound begins one lookahead from now. Until then the old one has to
  // go on, or there would be a gap.
  private fadeOut(player: Tone.Player): void {
    player.volume.rampTo(SILENT_DB, CROSSFADE_SECONDS);
    const seconds =
      Tone.getContext().lookAhead + CROSSFADE_SECONDS + DISPOSE_MARGIN_SECONDS;
    const timer = setTimeout(() => {
      this.retiring.delete(player);
      player.dispose();
    }, seconds * MS_PER_SECOND);
    this.retiring.set(player, timer);
  }
}

export default TrackPlayer;
