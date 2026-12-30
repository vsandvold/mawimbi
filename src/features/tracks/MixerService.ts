import * as Tone from 'tone';
import EffectsChain, {
  clampAmount,
  type EffectAmounts,
  type EffectId,
} from './EffectsChain';
import { type EchoSync } from './echoSync';
import { getChannelVolumeDb, TRACK_CHANNEL_COUNT } from './channelVolume';
import { type Clip } from './clips';
import { type ClipSound } from './playClips';
import { type NoteSound } from './soundNote';
import { type CurvePoint, type Curves, type TrackCurvePoints } from './curves';
import LevelCurve from './LevelCurve';
import MixBus from './MixBus';
import PartSends from './PartSends';
import SharedSpace, { SpaceSend } from './SharedSpace';
import TrackPlayer from './TrackPlayer';

const VOLUME_RAMP_SECONDS = 0.1;
/**
 * Longer than a mute takes to be heard, and than most changes of mind. A solo
 * that is only tried does not take the effects apart.
 */
export const REST_DELAY_MS = 1000;

class MixerService {
  private audioChannelRepository: AudioChannelRepository;
  private readonly mixBus = new MixBus(Tone.getDestination());
  private readonly space = new SharedSpace(this.mixBus.input);

  constructor() {
    this.audioChannelRepository = new AudioChannelRepository();
  }

  // Silent until it gets a sound.
  createChannel(trackId: string, normalizationGainDb = 0): void {
    const channel = new Tone.Channel({
      channelCount: TRACK_CHANNEL_COUNT,
    });
    const partSpaceFader = new Tone.Channel({
      channelCount: TRACK_CHANNEL_COUNT,
    });
    const output = new Tone.Gain();
    // After the effects of the track, so that its echo fades with it.
    const levelGain = new Tone.Gain();
    channel.connect(levelGain);
    const spaceWay = { first: new Tone.Gain(), last: new Tone.Gain() };
    spaceWay.first.chain(partSpaceFader, spaceWay.last);
    const partSends = new PartSends(output, spaceWay, this.space);
    const partGain = new Tone.Gain().connect(output);
    const player = new TrackPlayer(partGain, partSends);
    const spaceSend = new SpaceSend(levelGain, this.space, this.mixBus.input);
    // The chain owns the output → channel segment and splices effect
    // nodes into it as their amounts activate.
    const effectsChain = new EffectsChain(output, channel);
    this.audioChannelRepository.add(
      new AudioChannel(
        trackId,
        player,
        channel,
        effectsChain,
        spaceSend,
        partSends,
        partSpaceFader,
        {
          nodes: [output, levelGain],
          curves: {
            volume: new LevelCurve([levelGain, spaceWay.last]),
            partVolume: new LevelCurve([partGain, ...partSends.inputs]),
          },
        },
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

  setMixEffects(amounts: EffectAmounts): void {
    this.mixBus.setEffects(amounts);
  }

  setMixCurve(points: readonly CurvePoint[]): void {
    this.mixBus.setCurve(points);
  }

  /** Beside the song, so a fade of the mix must not silence it. */
  soundNote(trackId: string, note: NoteSound): void {
    this.mixBus.openLevel();
    this.retrieveChannel(trackId)?.soundNote(note);
  }

  resetMix(): void {
    this.mixBus.reset();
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

type TrackFades = {
  /** To be disposed with the track. */
  nodes: Tone.Gain[];
  curves: Record<keyof Curves, LevelCurve>;
};

export class AudioChannel {
  id: string;
  private player: TrackPlayer;
  private channel: Tone.Channel;
  private effectsChain: EffectsChain;
  private spaceSend: SpaceSend;
  private partSends: PartSends;
  /** Goes along with `channel`. */
  private partSpaceFader: Tone.Channel;
  private fades: TrackFades;
  private normalizationGainDb: number;
  private restTimer: ReturnType<typeof setTimeout> | undefined;
  private isResting = false;

  constructor(
    id: string,
    player: TrackPlayer,
    channel: Tone.Channel,
    effectsChain: EffectsChain,
    spaceSend: SpaceSend,
    partSends: PartSends,
    partSpaceFader: Tone.Channel,
    fades: TrackFades,
    normalizationGainDb = 0,
  ) {
    this.id = id;
    this.player = player;
    this.channel = channel;
    this.effectsChain = effectsChain;
    this.spaceSend = spaceSend;
    this.partSends = partSends;
    this.partSpaceFader = partSpaceFader;
    this.fades = fades;
    this.normalizationGainDb = normalizationGainDb;
  }

  dispose(): void {
    clearTimeout(this.restTimer);
    this.fades.curves.volume.dispose();
    this.fades.curves.partVolume.dispose();
    this.partSends.dispose();
    this.partSpaceFader.dispose();
    this.player.dispose();
    this.effectsChain.dispose();
    this.channel.dispose();
    for (const node of this.fades.nodes) node.dispose();
    this.spaceSend.dispose();
  }

  /**
   * To be called when mute and solo leave nothing to hear. A muted track with
   * effects costs as much as one that is heard, so its sound and effects stop.
   */
  rest(): void {
    this.player.awaitChange();
    clearTimeout(this.restTimer);
    if (this.isResting) return;
    this.restTimer = setTimeout(() => {
      this.isResting = true;
      this.player.rest();
      this.partSends.rest();
      this.effectsChain.rest();
    }, REST_DELAY_MS);
  }

  wake(): void {
    this.player.awaitChange();
    clearTimeout(this.restTimer);
    if (!this.isResting) return;
    this.isResting = false;
    this.effectsChain.wake();
    this.partSends.wake();
    this.player.wake();
  }

  /** Exchanges what is played, at the same place in the song. */
  setSound(sound: ClipSound, clips: Clip[]): void {
    this.partSends.prepare(clips);
    this.player.setSound(sound, clips);
  }

  setCurves({ volume, partVolume }: TrackCurvePoints): void {
    this.fades.curves.volume.setPoints(volume);
    this.fades.curves.partVolume.setPoints(partVolume);
  }

  soundNote(note: NoteSound): void {
    this.fades.curves.volume.open();
    this.fades.curves.partVolume.open();
    this.player.soundNote(note);
  }

  setEffectAmount(effectId: EffectId, amount: number): void {
    this.player.awaitChange();
    if (effectId === 'space') this.spaceSend.setAmount(clampAmount(amount));
    else this.effectsChain.setAmount(effectId, amount);
  }

  getEffectAmount(effectId: EffectId): number {
    return effectId === 'space'
      ? this.spaceSend.getAmount()
      : this.effectsChain.getAmount(effectId);
  }

  setEchoSync(echoSync: EchoSync | null): void {
    this.player.awaitChange();
    this.effectsChain.setEchoSync(echoSync);
    this.partSends.setEchoSync(echoSync);
  }

  getEchoSync(): EchoSync | null {
    return this.effectsChain.getEchoSync();
  }

  get mute(): boolean {
    return this.channel.mute;
  }

  set mute(mute: boolean) {
    this.player.awaitChange();
    this.channel.mute = mute;
    this.partSpaceFader.mute = mute;
  }

  get solo(): boolean {
    return this.channel.solo;
  }

  set solo(solo: boolean) {
    this.player.awaitChange();
    this.channel.solo = solo;
    this.partSpaceFader.solo = solo;
  }

  set volume(volume: number) {
    this.player.awaitChange();
    const volumeDb = getChannelVolumeDb(volume, this.normalizationGainDb);
    for (const { volume } of [this.channel, this.partSpaceFader]) {
      volume.rampTo(volumeDb, VOLUME_RAMP_SECONDS);
    }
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
