import { formatPosition } from '../workstation/formatPosition';
import { nameTrack } from './describeChange';
import type SongDraft from './SongDraft';

/** For the user, with the numbers that the edit sheet shows. */
export function nameSelection(draft: SongDraft): string | null {
  const selection = draft.getSelection();
  if (!selection) return null;
  if (selection.kind === 'song') {
    const { start, end } = selection.span;
    return `${formatPosition(start)} to ${formatPosition(end)}`;
  }
  const { trackId } = selection;
  const track = nameTrack(draft.getTrack(trackId), [...draft.tracks]);
  if (selection.kind === 'track') return `${track}, all of it`;
  const { notes } = draft.getPart(trackId);
  const numbers = selection.notes.map((note) => notes.indexOf(note) + 1);
  const unit = draft.getUnit(trackId) ?? 'note';
  const [first, last] = [numbers[0], numbers.at(-1)];
  return first === last
    ? `${track}, ${unit} ${first}`
    : `${track}, ${unit}s ${first} to ${last}`;
}
