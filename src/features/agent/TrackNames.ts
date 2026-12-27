import { type TrackId } from '../tracks/types';

/**
 * Short names for tracks, because a model copies "t2" more reliably than a
 * UUID. A name is never given to another track, so that what was said earlier
 * in a conversation stays true when tracks are moved, added or deleted.
 */
class TrackNames {
  private readonly names = new Map<TrackId, string>();
  private readonly trackIds = new Map<string, TrackId>();

  getName(trackId: TrackId): string {
    return this.names.get(trackId) ?? this.addName(trackId);
  }

  getTrackId(name: unknown): TrackId | undefined {
    return this.trackIds.get(name as string);
  }

  private addName(trackId: TrackId): string {
    const name = `t${this.names.size + 1}`;
    this.names.set(trackId, name);
    this.trackIds.set(name, trackId);
    return name;
  }
}

export default TrackNames;
