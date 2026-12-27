import * as Tone from 'tone';
import EffectsChain, { type EffectId } from './EffectsChain';
import { type EchoSync } from './echoSync';
import { getChannelVolumeDb, TRACK_CHANNEL_COUNT } from './channelVolume';
import { type Clip } from './clips';
import TrackPlayer from './TrackPlayer';

const VOLUME_RAMP_SECONDS = 0.1;

class MixerService {
  private audioChannelRepository: AudioChannelRepository;

  constructor() {
    this.audioChannelRepository = new AudioChannelRepository();
  }

  // Without a sound, the channel is silent until it gets one.
  createChannel(
    trackId: string,
    audioBuffer: AudioBuffer | null,
    clips: Clip[],
    normalizationGainDb = 0,
  ): void {
    const player = new TrackPlayer(clips);
    if (audioBuffer) player.setSound(audioBuffer);
    const channel = new Tone.Channel({
      channelCount: TRACK_CHANNEL_COUNT,
    });
    channel.connect(Tone.getDestination());
    // The chain owns the player → channel segment and splices effect
    // nodes into it as their amounts activate.
    const effectsChain = new EffectsChain(player.output, channel);
    this.audioChannelRepository.add(
      new AudioChannel(
        trackId,
        player,
        channel,
        effectsChain,
        normalizationGainDb,
      ),
    );
  }

  retrieveChannel(trackId: string): AudioChannel | undefined {
    return this.audioChannelRepository.get(trackId);
  }

  deleteChannel(trackId: string): void {
    const channelToDelete = this.audioChannelRepository.remove(trackId);
    channelToDelete?.dispose();
  }

  deleteAllChannels(): void {
    for (const { id } of this.audioChannelRepository.getAll()) {
      this.deleteChannel(id);
    }
  }

  getMutedChannels(): string[] {
    // TODO: use Tone.Channel.muted()?
    const hasSoloChannels = this.hasSoloChannels();
    return this.audioChannelRepository
      .getAll()
      .filter((channel) => this.isChannelMuted(channel, hasSoloChannels))
      .map(({ id }) => id);
  }

  private hasSoloChannels(): boolean {
    const soloChannels = this.audioChannelRepository
      .getAll()
      .filter((channel) => channel.solo);
    return soloChannels.length > 0;
  }

  private isChannelMuted(
    channel: AudioChannel,
    hasSoloChannels: boolean,
  ): boolean {
    return channel.mute || (hasSoloChannels && !channel.solo);
  }
}

export class AudioChannel {
  id: string;
  private player: TrackPlayer;
  private channel: Tone.Channel;
  private effectsChain: EffectsChain;
  private normalizationGainDb: number;
  private dimGainDb = 0;
  private sliderVolume: number | null = null;

  constructor(
    id: string,
    player: TrackPlayer,
    channel: Tone.Channel,
    effectsChain: EffectsChain,
    normalizationGainDb = 0,
  ) {
    this.id = id;
    this.player = player;
    this.channel = channel;
    this.effectsChain = effectsChain;
    this.normalizationGainDb = normalizationGainDb;
  }

  dispose(): void {
    this.player.dispose();
    this.effectsChain.dispose();
    this.channel.dispose();
  }

  /** Exchanges what is played, at the same place in the song. */
  setSound(audioBuffer: AudioBuffer): void {
    this.player.setSound(audioBuffer);
  }

  /** Changes what is played of the sound, and when. */
  setClips(clips: Clip[]): void {
    this.player.setClips(clips);
  }

  setEffectAmount(effectId: EffectId, amount: number): void {
    this.effectsChain.setAmount(effectId, amount);
  }

  getEffectAmount(effectId: EffectId): number {
    return this.effectsChain.getAmount(effectId);
  }

  setEchoSync(echoSync: EchoSync | null): void {
    this.effectsChain.setEchoSync(echoSync);
  }

  getEchoSync(): EchoSync | null {
    return this.effectsChain.getEchoSync();
  }

  get mute(): boolean {
    return this.channel.mute;
  }

  set mute(mute: boolean) {
    this.channel.mute = mute;
  }

  get solo(): boolean {
    return this.channel.solo;
  }

  set solo(solo: boolean) {
    this.channel.solo = solo;
  }

  set volume(volume: number) {
    this.sliderVolume = volume;
    this.rampToVolume(volume);
  }

  // Temporary dB offset layered under the slider/normalization gain —
  // edit mode's background dim. 0 clears it. Kept out of the slider value
  // so the user's volume setting survives the dim untouched.
  setDimGainDb(dimGainDb: number): void {
    if (dimGainDb === this.dimGainDb) return;
    this.dimGainDb = dimGainDb;
    if (this.sliderVolume !== null) {
      this.rampToVolume(this.sliderVolume);
    }
  }

  private rampToVolume(sliderVolume: number): void {
    const targetDb =
      getChannelVolumeDb(sliderVolume, this.normalizationGainDb) +
      this.dimGainDb;
    // A muted channel is silent, so there is no zipper risk — snap instead
    // of ramping (same rationale as EffectsChain's param snap on
    // reactivation, #492). This lets edit mode's dim land fully before the
    // mute bypass releases, so the track can never pop above its dimmed
    // level for the ramp duration.
    if (this.channel.mute) {
      this.channel.volume.value = targetDb;
      return;
    }
    this.channel.volume.rampTo(targetDb, VOLUME_RAMP_SECONDS);
  }
}

class AudioChannelRepository {
  private audioChannels: AudioChannel[];

  constructor() {
    this.audioChannels = [];
  }

  add(channel: AudioChannel): void {
    this.audioChannels.push(channel);
  }

  get(id: string): AudioChannel | undefined {
    return this.audioChannels.find((channel) => channel.id === id);
  }

  getAll(): AudioChannel[] {
    return this.audioChannels;
  }

  remove(id: string): AudioChannel | undefined {
    const channelToRemove = this.get(id);
    if (channelToRemove) {
      this.audioChannels = this.audioChannels.filter(
        (channel) => channel !== channelToRemove,
      );
    }
    return channelToRemove;
  }
}

export default MixerService;
