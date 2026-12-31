import { act, fireEvent, render, screen } from '@testing-library/react';
import { signal } from '@preact/signals-react';
import { type ReactNode } from 'react';
import { vi } from 'vitest';
import { mockTrack } from '../../../testUtils';
import { AudioServiceContext } from '../../audio/useAudioService';
import type AudioService from '../../audio/AudioService';
import { type Track } from '../../tracks/types';
import type { TranscriptionState } from '../../transcription/TranscriptionService';
import type { TranscriptionSegment } from '../../transcription/types';
import LyricsBottomSheet from '../LyricsBottomSheet';

vi.mock('../../../shared/bottomSheet/BottomSheet', () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => (
    <section aria-label={title}>{children}</section>
  ),
}));

type Entry = {
  state: TranscriptionState;
  result?: { segments: TranscriptionSegment[] };
};

const transportTime = signal(0);
const transcriptions = signal(new Map<string, Entry>());
const downloadProgress = signal<number | null>(null);
const classifications = signal(new Map());
const transcribe = vi.fn();
const retrieveAudioBuffer = vi.fn();
const audioService = {
  playbackService: {
    signals: { transportTime },
    get transportTime() {
      return transportTime.value;
    },
  },
  trackService: { retrieveAudioBuffer, signals: {} },
  classificationService: { signals: { classifications } },
  transcriptionService: {
    signals: { transcriptions, downloadProgress },
    transcribe,
  },
} as unknown as AudioService;

const onSeekTo = vi.fn();

beforeEach(() => {
  transportTime.value = 0;
  transcriptions.value = new Map();
  downloadProgress.value = null;
  classifications.value = new Map();
});

const LEAD = mockTrack({
  trackId: 'lead',
  fileName: 'lead.wav',
  instrument: 'vocals',
  color: { r: 77, g: 238, b: 234 },
});
const CHOIR = mockTrack({
  trackId: 'choir',
  fileName: 'choir.wav',
  instrument: 'vocals',
  color: { r: 240, g: 0, b: 255 },
});

/** One word a second. */
const line = (text: string, start: number): TranscriptionSegment => {
  const words = text
    .split(' ')
    .map((text, i) => ({ text, start: start + i, end: start + i + 0.8 }));
  return { text, start, end: words.at(-1)!.end, words };
};

const found = (...segments: TranscriptionSegment[]): Entry => ({
  state: 'done',
  result: { segments },
});

function open(tracks: Track[], entries: Record<string, Entry> = {}) {
  transcriptions.value = new Map(Object.entries(entries));
  return render(
    <AudioServiceContext.Provider value={audioService}>
      <LyricsBottomSheet
        isOpen
        onOpenChange={vi.fn()}
        onHeightChange={vi.fn()}
        history={{
          undo: vi.fn(),
          redo: vi.fn(),
          canUndo: false,
          canRedo: false,
        }}
        onSeekTo={onSeekTo}
        tracks={tracks}
      />
    </AudioServiceContext.Provider>,
  );
}

const getLines = () =>
  [...document.querySelectorAll('.lyrics-bottom-sheet__line')].map((line) => {
    const voice = line
      .querySelector('[role="img"]')
      ?.getAttribute('aria-label');
    return `${voice ? `${voice}: ` : ''}${line.textContent}`;
  });
const getWords = (state: string) =>
  [...document.querySelectorAll(`.lyrics-bottom-sheet__word--${state}`)].map(
    ({ textContent }) => textContent,
  );

it('says that there are no vocal tracks', () => {
  open([mockTrack({ trackId: 'a', instrument: 'drums' })]);
  expect(screen.getByText('No vocal tracks detected')).toBeInTheDocument();
});

it('takes the instrument that was just found, but not over the chosen one', () => {
  const vocals = { state: 'done', result: { label: 'vocals', score: 1 } };
  classifications.value = new Map([
    ['new', vocals],
    ['guitar', vocals],
  ]);
  open([
    mockTrack({ trackId: 'new', fileName: 'new.wav', instrument: undefined }),
    mockTrack({
      trackId: 'guitar',
      fileName: 'guitar.wav',
      instrument: 'guitar',
    }),
  ]);
  expect(screen.getByText('new.wav')).toBeInTheDocument();
  expect(screen.queryByText('guitar.wav')).toBeNull();
});

it('shows the lines of one track without naming it each time', () => {
  open([LEAD], { lead: found(line('Hello world', 0), line('Bye', 5)) });
  expect(getLines()).toEqual(['Hello world', 'Bye']);
  expect(screen.queryByText(/Transcrib/)).toBeNull();
});

it('interleaves the lines of several tracks', () => {
  open([LEAD, CHOIR], {
    lead: found(line('one', 1), line('three', 5)),
    choir: found(line('two', 3)),
  });
  expect(getLines()).toEqual([
    'lead.wav: one',
    'choir.wav: two',
    'lead.wav: three',
  ]);
});

it('begins a verse after a pause of all voices', () => {
  open([LEAD, CHOIR], {
    lead: found(line('one two three', 0), line('four', 5)),
    choir: found(line('oh', 1), line('ah', 3)),
  });
  const starts = [...document.querySelectorAll('[data-verse-start]')];
  expect(starts.map(({ textContent }) => textContent)).toEqual(['four']);
});

it('shows a line without word times as a whole', () => {
  open([LEAD], {
    lead: found({ text: 'Hello world', start: 0, end: 3, words: [] }),
  });
  expect(getLines()).toEqual(['Hello world']);
});

it('shows what is found before the rest is there', () => {
  open([LEAD, CHOIR], {
    lead: { ...found(line('one', 1)), state: 'transcribing' },
    choir: { state: 'transcribing' },
  });
  expect(getLines()).toEqual(['lead.wav: one']);
  expect(screen.getAllByLabelText('Transcribing')).toHaveLength(2);
  expect(screen.getByText('Transcribing…')).toBeInTheDocument();
});

it('shows how far the download of the model is, once', () => {
  downloadProgress.value = 42;
  open([LEAD, CHOIR], {
    lead: { state: 'transcribing' },
    choir: { state: 'transcribing' },
  });
  expect(screen.getByText('Downloading model… 42%')).toBeInTheDocument();
  expect(screen.getByRole('progressbar')).toBeInTheDocument();
});

it('lets the user try again after a failure', () => {
  const audioBuffer = {};
  retrieveAudioBuffer.mockReturnValue(audioBuffer);
  open([LEAD], { lead: { state: 'error' } });
  expect(screen.getByText('Transcription failed')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Retry'));
  expect(transcribe).toHaveBeenCalledWith('lead', audioBuffer);
});

it('says why a track has no lines', () => {
  open([LEAD, { ...CHOIR, duration: 2, clips: [] }], {
    lead: found(),
    choir: found(line('one', 0)),
  });
  expect(screen.getByText('No words found')).toBeInTheDocument();
  expect(screen.getByText('All words are cut out')).toBeInTheDocument();
});

it('follows the position in the song', () => {
  open([{ ...LEAD, startTime: 5 }], { lead: found(line('one two three', 0)) });
  expect(getWords('ahead')).toEqual(['one', 'two', 'three']);

  act(() => void (transportTime.value = 6.5));
  expect(getWords('played')).toEqual(['one']);
  expect(getWords('active')).toEqual(['two']);
  expect(getWords('ahead')).toEqual(['three']);
  expect(
    document.querySelector('.lyrics-bottom-sheet__word--active'),
  ).toHaveStyle({ color: 'rgb(77,238,234)' });

  act(() => void (transportTime.value = 6.9));
  expect(getWords('active')).toEqual([]);
  expect(getWords('played')).toEqual(['one', 'two']);
});

it('scrolls to a line once, when it begins', () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  open([LEAD], { lead: found(line('one two', 1), line('three', 5)) });
  expect(scrollIntoView).not.toHaveBeenCalled();
  for (const time of [1, 1.5, 2]) act(() => void (transportTime.value = time));
  expect(scrollIntoView).toHaveBeenCalledTimes(1);
  act(() => void (transportTime.value = 5));
  expect(scrollIntoView).toHaveBeenCalledTimes(2);
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

it('goes to where a word is heard, and leaves out what is cut', () => {
  const clips = [{ id: 'a', start: 5, offset: 1, length: 1 }];
  open([{ ...LEAD, duration: 2, clips }], {
    lead: found(line('Hello world', 0)),
  });
  expect(getLines()).toEqual(['world']);
  fireEvent.click(screen.getByText('world'));
  expect(onSeekTo).toHaveBeenCalledWith(5);
});

it('has one stop for Tab', () => {
  open([LEAD], { lead: found(line('Hello', 0)) });
  expect(screen.getByText('Hello').tagName).toBe('BUTTON');
  expect(screen.getByRole('toolbar')).toHaveAttribute('tabindex', '0');
});
