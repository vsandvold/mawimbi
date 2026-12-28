type Place = { start: number; seconds: number };

/**
 * A section begins on a beat, and the beats are worked out again after an edit.
 */
const SAME_PLACE_S = 0.05;

/**
 * How far parts were moved by hand since the project was opened, which is what
 * the slider Time shows (spec 014, decision 5). Of the edit, only the place is
 * kept. After an undo, a part is where it was before, and so is found with what
 * it had been moved by then.
 */
export class MovedByHand {
  private readonly places = new Map<string, Place[]>();

  /** `what` is a note, a track or the mix, and `start` is where it begins. */
  get(what: string, start: number): number {
    let nearest: Place = { start: Infinity, seconds: 0 };
    for (const place of this.places.get(what) ?? []) {
      const isNearer =
        Math.abs(place.start - start) < Math.abs(nearest.start - start);
      if (isNearer) nearest = place;
    }
    const isSame = Math.abs(nearest.start - start) < SAME_PLACE_S;
    return isSame ? nearest.seconds : 0;
  }

  move(what: string, start: number, by: number): void {
    const seconds = this.get(what, start);
    const moved = { start: start + by, seconds: seconds + by };
    // Where it was as well, or a short move would still count after an undo.
    const both = [{ start, seconds }, moved];
    const others = (this.places.get(what) ?? []).filter(
      (place) => !both.some((known) => known.start === place.start),
    );
    this.places.set(what, [...others, ...both]);
  }
}
