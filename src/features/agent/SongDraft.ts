// The song as the agent works on it: what its tracks play, with notes and
// beats. The edits of one call build on each other, so each one leaves its
// clips here for the next, and the project gets them all at the end.

import { type Part, type Span } from '../arrange/arrangeParts';
import { getPart } from '../arrange/getPart';
import {
  findNoteAgain,
  getSelectionSpan,
  type NoteAddress,
} from '../arrange/noteSelection';
import { type PlacedNote } from '../arrange/placedNotes';
import { type EventUnit } from '../tracks/eventUnit';
import { getEvents, getEventUnit } from '../notes/getEvents';
import { getSongEnd, getSongGrid } from '../arrange/getSongGrid';
import { type Clip, getClipEnd } from '../tracks/clips';
import { type Curves } from '../tracks/curves';
import { type Track, type TrackId } from '../tracks/types';
import { type SongKnowledge } from './SongKnowledge';

export type SongSelection =
  | { kind: 'song'; span: Span }
  | { kind: 'track'; trackId: TrackId; span: Span }
  | { kind: 'notes'; trackId: TrackId; span: Span; notes: PlacedNote[] };

class SongDraft {
  private readonly parts = new Map<TrackId, Part>();
  private grid: number[] | null = null;

  constructor(
    private currentTracks: Track[],
    private readonly knowledge: SongKnowledge,
    private currentMixCurves: Curves | null = null,
  ) {}

  /** The fades of the whole mix. */
  get mixCurves(): Curves | null {
    return this.currentMixCurves;
  }

  get tracks(): readonly Track[] {
    return this.currentTracks;
  }

  /** Without a beat to go by, there are none. */
  get beats(): readonly number[] {
    this.grid ??= getSongGrid(
      this.currentTracks,
      (trackId) => this.knowledge.getAnalysis(trackId)?.rhythm,
    );
    return this.grid;
  }

  get end(): number {
    return getSongEnd(this.currentTracks);
  }

  getTrack(trackId: TrackId): Track {
    return this.currentTracks.find((track) => track.trackId === trackId)!;
  }

  getPart(trackId: TrackId): Part {
    const known = this.parts.get(trackId);
    if (known) return known;
    const part = this.getPartWith(trackId, this.getTrack(trackId).clips);
    this.parts.set(trackId, part);
    return part;
  }

  /** As it would be with other clips. */
  getPartWith(trackId: TrackId, clips: Clip[] | null | undefined): Part {
    const track = { ...this.getTrack(trackId), clips: clips ?? undefined };
    return getPart(track, this.knowledge.getAnalysis(trackId));
  }

  areNotesKnown(trackId: TrackId): boolean {
    const analysis = this.knowledge.getAnalysis(trackId);
    return getEvents(this.getTrack(trackId), analysis) !== null;
  }

  getUnit(trackId: TrackId): EventUnit | null {
    const analysis = this.knowledge.getAnalysis(trackId);
    return getEventUnit(this.getTrack(trackId), analysis);
  }

  getSelection(): SongSelection | null {
    const kept = this.knowledge.getSelection();
    if (!kept) return null;
    if (kept.kind === 'song') {
      const span = { start: kept.start, end: Math.min(kept.end, this.end) };
      return span.start < span.end ? { kind: 'song', span } : null;
    }
    const { trackId } = kept;
    const isThere = this.currentTracks.some((t) => t.trackId === trackId);
    if (!isThere) return null;
    return kept.kind === 'track'
      ? { kind: 'track', trackId, span: this.getTrackSpan(trackId) }
      : this.findNotes(trackId, kept.notes);
  }

  /** From where the track is first heard to where it ends. */
  getTrackSpan(trackId: TrackId): Span {
    const { clips } = this.getPart(trackId);
    if (clips.length === 0) return { start: 0, end: 0 };
    return {
      start: Math.min(...clips.map(({ start }) => start)),
      end: Math.max(...clips.map(getClipEnd)),
    };
  }

  setClips(trackId: TrackId, clips: Clip[] | null): void {
    this.currentTracks = this.currentTracks.map((track) =>
      track.trackId === trackId
        ? { ...track, clips: clips ?? undefined }
        : track,
    );
    this.parts.delete(trackId);
    this.grid = null;
  }

  changeCurves(
    trackId: TrackId,
    change: (curves: Curves | null) => Curves | null,
  ): void {
    this.currentTracks = this.currentTracks.map((track) =>
      track.trackId === trackId
        ? { ...track, curves: change(track.curves ?? null) ?? undefined }
        : track,
    );
  }

  changeMixCurves(change: (curves: Curves | null) => Curves | null): void {
    this.currentMixCurves = change(this.currentMixCurves);
  }

  /** Of all tracks and of the mix: for an edit of the time of the song. */
  changeAllCurves(change: (curves: Curves | null) => Curves | null): void {
    for (const { trackId } of this.currentTracks) {
      this.changeCurves(trackId, change);
    }
    this.changeMixCurves(change);
  }

  private findNotes(
    trackId: TrackId,
    addresses: NoteAddress[],
  ): SongSelection | null {
    const placed = this.getPart(trackId).notes;
    const found = new Set(
      addresses.flatMap((address) => findNoteAgain(placed, address) ?? []),
    );
    const notes = placed.filter((note) => found.has(note));
    if (notes.length === 0) return null;
    return { kind: 'notes', trackId, notes, span: getSelectionSpan(notes) };
  }
}

export default SongDraft;
