import { type Curves } from '../../tracks/curves';
import { Blob as NodeBlob } from 'node:buffer';
import {
  BlobReader,
  BlobWriter,
  TextReader,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
} from '@zip.js/zip.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Clip } from '../../tracks/clips';
import { type EffectAmounts } from '../../tracks/EffectsChain';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';
import { type Findings } from '../../storage/ProjectStorageService';
import { type Track } from '../../tracks/types';
import { openProjectFile, writeProjectFile } from '../projectFile';
import { type ProjectState } from '../projectPageReducer';

const UPLOADED = new Uint8Array(3000).map((_, i) => (i * 7) % 251);
// Copied, because the encoder of jsdom makes arrays of another kind.
const WAV = Uint8Array.from(new TextEncoder().encode('RIFF....WAVEfmt '));

// `Required`, so that a new field of a track has to be added here, and then
// survives a copy or fails the test.
const FULL_TRACK: Required<Track> = {
  trackId: 'guitar',
  color: { r: 1, g: 2, b: 255 },
  fileName: 'guitar.mp3',
  index: 3,
  instrument: 'guitar',
  tempo: { bpm: 121.5, confidence: 2.5 },
  startTime: 1.25,
  duration: 60,
  curves: {
    volume: [{ id: 'a', start: 0, end: 2, from: 0, to: 1 }],
    partVolume: [{ id: 'b', start: 3, end: 4, from: 0.75, to: 0.25 }],
  },
  clips: [
    { id: 'verse', start: 1.25, offset: 0, length: 20 },
    {
      id: 'chorus',
      start: 30.123456789,
      offset: 25.5,
      length: 10,
      fadeIn: 0.5,
      fadeOut: 10,
      gainDb: -3,
      semitones: 2,
      stretch: 1.25,
      crush: 12,
      tone: 99.5,
      echo: 35.5,
      space: 100,
    } satisfies Required<Clip>,
  ],
  effects: { crush: 1, tone: 20.5, echo: 30, space: 100 },
  echoSync: 'dottedEighth',
  pitchSemitones: -12,
  unit: 'chord',
  boundaries: { split: [1.5, 2.25], joined: [3] },
  volume: 63.5,
  mute: true,
  solo: true,
};
const PLAIN_TRACK: Track = {
  trackId: 'take',
  color: { r: 0, g: 0, b: 0 },
  fileName: 'Recording',
  index: 4,
  startTime: 0,
};
const PROJECT: Required<ProjectState> = {
  id: 'project',
  title: 'Sommer/Høst 🎸',
  nextColorId: 2,
  nextIndex: 5,
  tracks: [FULL_TRACK, PLAIN_TRACK],
  mixEffects: { crush: 5, tone: 0, echo: 12.5, space: 40 },
  mixCurves: { volume: [{ id: 'end', start: 9, end: 12, from: 1, to: 0 }] },
};

const loadAudio = async (trackId: string) =>
  (trackId === 'guitar' ? UPLOADED : WAV).slice().buffer;

// Thirds, because not every one of them is exact with 32 bits.
const series = (length: number) =>
  Float32Array.from({ length }, (_, i) => i / 3);
const FEATURES: PerceptualFeatures = {
  hop: 0.025,
  count: 2,
  loudness: series(2),
  pitch: new Float32Array([NaN, 60.5]),
  tonalness: series(2),
  noisiness: series(2),
  tristimulus: series(6),
  sharpness: series(2),
  regionMidi: series(2),
  regionSpread: series(2),
  attack: series(2),
};
const NOTE = { startTime: 0.1, endTime: 1 / 3, midiNote: 60, confidence: 0.9 };
const FINDINGS: Required<Findings> = {
  percepts: { features: FEATURES, effectsParamsHash: 'dry' },
  melodies: {
    notes: [{ ...NOTE, pitchBends: [0, 0.25] }, NOTE],
    strictNotes: [NOTE],
    timeResolution: 0.0116,
  },
  rhythms: { bpm: 121.5, confidence: 2.5, ticks: [0.5, 1], onsets: [0.02] },
  transcriptions: {
    language: 'no',
    segments: [
      {
        text: 'Så kom',
        start: 0,
        end: 1.5,
        words: [{ text: 'Så', start: 0, end: 0.5 }],
      },
    ],
  },
};
const loadFindings = async (trackId: string): Promise<Findings> =>
  trackId === 'guitar' ? FINDINGS : {};

const save = async (project: ProjectState = PROJECT) =>
  (await writeProjectFile(project, loadAudio, loadFindings)).file;

const withoutIds = (tracks: Track[]) =>
  tracks.map((track) => ({ ...track, trackId: undefined }));

async function unzip(file: Blob): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  for (const entry of await new ZipReader(new BlobReader(file)).getEntries()) {
    if (entry.directory) continue;
    const isSound = entry.filename.startsWith('audio/');
    if (isSound) expect(entry.compressionMethod).toBe(0);
    files.set(entry.filename, await entry.getData(new Uint8ArrayWriter()));
  }
  return files;
}

async function zip(files: Map<string, Uint8Array>): Promise<Blob> {
  const writer = new ZipWriter(new BlobWriter());
  for (const [name, data] of files) {
    await writer.add(name, new Uint8ArrayReader(data));
  }
  return writer.close();
}

type Content = Record<string, unknown> & { tracks: Record<string, unknown>[] };

/** A project file in which `change` was made to `project.json`. */
async function saveChanged(change: (content: Content) => void): Promise<Blob> {
  const files = await unzip(await save());
  const content = JSON.parse(
    new TextDecoder().decode(files.get('project.json')),
  );
  change(content);
  files.set('project.json', new TextEncoder().encode(JSON.stringify(content)));
  return zip(files);
}

beforeEach(() => {
  // The one of jsdom cannot be read as a stream.
  vi.stubGlobal('Blob', NodeBlob);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

it('brings back every setting and the uploaded files, with new ids', async () => {
  const { project, loadTrack } = await openProjectFile(await save());

  expect(project).toMatchObject({
    title: PROJECT.title,
    nextColorId: 2,
    nextIndex: 5,
    mixEffects: PROJECT.mixEffects,
  });
  expect(withoutIds(project.tracks)).toStrictEqual(withoutIds(PROJECT.tracks));
  const [guitar, take] = project.tracks.map(({ trackId }) => trackId);
  expect(new Set([project.id, guitar, take, 'project', 'guitar']).size).toBe(5);
  expect(new Uint8Array((await loadTrack(guitar)).audio)).toEqual(UPLOADED);
  expect(new Uint8Array((await loadTrack(take)).audio)).toEqual(WAV);
});

it('brings back what was found out about each track', async () => {
  const { project, loadTrack } = await openProjectFile(await save());
  const [guitar, take] = project.tracks.map(({ trackId }) => trackId);
  expect((await loadTrack(guitar)).findings).toStrictEqual(FINDINGS);
  expect((await loadTrack(take)).findings).toEqual({});
  expect(project.tracks[0]).not.toHaveProperty('analysis');
});

describe('What was found out and cannot be used is left out', () => {
  const TEXT = 'analysis/1.json';
  const PICTURE = 'analysis/1 picture.f32';
  type Files = Map<string, Uint8Array>;

  const openChanged = async (change: (files: Files) => void) => {
    const files = await unzip(await save());
    change(files);
    const { project, loadTrack } = await openProjectFile(await zip(files));
    const { audio, findings } = await loadTrack(project.tracks[0].trackId);
    expect(new Uint8Array(audio)).toEqual(UPLOADED);
    return findings;
  };
  const changeText =
    (change: (content: Record<string, unknown>) => void) => (files: Files) => {
      const content = JSON.parse(new TextDecoder().decode(files.get(TEXT)));
      change(content);
      files.set(TEXT, new TextEncoder().encode(JSON.stringify(content)));
    };

  it.each<[string, (files: Files) => void]>([
    ['the text is missing', (files) => files.delete(TEXT)],
    ['the text is no JSON', (files) => files.set(TEXT, WAV)],
    ['another version found it', changeText((c) => (c.version = 2))],
  ])('all of it when %s', async (_, change) => {
    expect(await openChanged(change)).toEqual({});
  });

  it.each<[keyof Findings, string, (files: Files) => void]>([
    ['percepts', 'without numbers', (files) => files.delete(PICTURE)],
    ['percepts', 'too short', (files) => files.set(PICTURE, WAV)],
    [
      'percepts',
      'not finite',
      (files) =>
        new DataView(files.get(PICTURE)!.buffer).setFloat32(0, NaN, true),
    ],
    [
      'melodies',
      'without a time',
      changeText((c) =>
        Object.assign(c, { melodies: { notes: [{}], timeResolution: 1 } }),
      ),
    ],
    [
      'rhythms',
      'without a tempo',
      changeText((c) => Object.assign(c.rhythms!, { bpm: null })),
    ],
    [
      'transcriptions',
      'without words',
      changeText((c) =>
        Object.assign(c.transcriptions!, {
          segments: [{ text: 'a', start: 0, end: 1 }],
        }),
      ),
    ],
  ])('only the %s when they are %s', async (name, _, change) => {
    const { [name]: damaged, ...rest } = FINDINGS;
    void damaged;
    expect(await openChanged(change)).toStrictEqual(rest);
    expect(console.warn).toHaveBeenCalled();
  });
});

it('needs a Mawimbi that is as new as what it uses, and not newer', async () => {
  const versionOf = async (
    tracks: Track[],
    mixEffects?: EffectAmounts,
    mixCurves?: Curves,
  ) => {
    const project = { ...PROJECT, tracks, mixEffects, mixCurves };
    const files = await unzip(await save(project));
    const content = new TextDecoder().decode(files.get('project.json'));
    return JSON.parse(content).version;
  };
  const [uncut] = FULL_TRACK.clips;
  const versionWith = (change: Partial<Clip>) =>
    versionOf([
      PLAIN_TRACK,
      { ...FULL_TRACK, curves: undefined, clips: [{ ...uncut, ...change }] },
    ]);
  expect(await versionOf([PLAIN_TRACK], PROJECT.mixEffects)).toBe(4);
  expect(await versionOf([FULL_TRACK, PLAIN_TRACK])).toBe(5);
  expect(await versionOf([PLAIN_TRACK], undefined, PROJECT.mixCurves)).toBe(5);
  expect(await versionOf([{ ...FULL_TRACK, curves: undefined }])).toBe(4);
  expect(await versionWith({ echo: 0, space: 1 })).toBe(4);
  expect(await versionWith({ tone: 1 })).toBe(4);
  expect(await versionWith({ semitones: -1 })).toBe(3);
  expect(await versionWith({ stretch: 0.5 })).toBe(3);
  expect(await versionWith({ gainDb: -3 })).toBe(2);
  expect(
    await versionOf([{ ...FULL_TRACK, curves: undefined, clips: [] }]),
  ).toBe(2);
  expect(
    await versionOf([{ ...FULL_TRACK, curves: undefined, clips: undefined }]),
  ).toBe(1);
});

it('gives other ids each time that it is opened', async () => {
  const file = await save();
  const [a, b] = [await openProjectFile(file), await openProjectFile(file)];
  expect(a.project.id).not.toBe(b.project.id);
  expect(a.project.tracks[0].trackId).not.toBe(b.project.tracks[0].trackId);
});

it('holds the sound as ordinary files that need no Mawimbi', async () => {
  const files = await unzip(await save());
  expect([...files.keys()]).toEqual([
    'audio/1 guitar.mp3',
    'analysis/1.json',
    'analysis/1 picture.f32',
    'audio/2 Recording.wav',
    'analysis/2.json',
    'project.json',
  ]);
  expect(files.get('audio/1 guitar.mp3')).toEqual(UPLOADED);
});

it('takes file names that a folder could not', async () => {
  const fileName = '../../a:b\\c?.mp3';
  const tracks = [{ ...FULL_TRACK, fileName }];
  const file = await save({ ...PROJECT, tracks });
  expect([...(await unzip(file)).keys()][0]).not.toMatch(/\.\.|[\\:?]/);
  const { project } = await openProjectFile(file);
  expect(project.tracks[0].fileName).toBe(fileName);
});

it('leaves out a track without sound, and says which', async () => {
  const { file, missing } = await writeProjectFile(
    PROJECT,
    async (id) => (id === 'guitar' ? null : loadAudio(id)),
    loadFindings,
  );
  expect(missing).toEqual(['guitar.mp3']);
  const { project } = await openProjectFile(file);
  expect(project.tracks.map(({ fileName }) => fileName)).toEqual(['Recording']);
});

it('does not write a file that it could not open', async () => {
  await expect(save({ ...PROJECT, title: '' })).rejects.toThrow('title');
});

it('ignores fields that it does not know, and turns off effects that are missing', async () => {
  const file = await saveChanged((content) => {
    content.clips = [];
    content.tracks[0].pan = 3;
    content.tracks[0].effects = { echo: 30, phaser: 9 };
  });
  const { project } = await openProjectFile(file);
  expect(project).not.toHaveProperty('clips');
  expect(project.tracks[0]).not.toHaveProperty('pan');
  expect(project.tracks[0].effects).toEqual({
    crush: 0,
    tone: 0,
    echo: 30,
    space: 0,
  });
});

it.each<[string, (content: Content) => void]>([
  ['version', (c) => (c.version = 0)],
  ['effects', (c) => (c.mixEffects = null)],
  ['echo', (c) => (c.mixEffects = { echo: 101 })],
  ['version', (c) => (c.version = '1')],
  ['title', (c) => (c.title = '  ')],
  ['title', (c) => (c.title = 'x'.repeat(101))],
  ['nextColorId', (c) => (c.nextColorId = -1)],
  ['nextIndex', (c) => delete c.nextIndex],
  ['tracks', (c) => Object.assign(c, { tracks: {} })],
  ['track', (c) => Object.assign(c, { tracks: [null] })],
  ['audio', (c) => (c.tracks[0].audio = 1)],
  ['fileName', (c) => delete c.tracks[0].fileName],
  ['index', (c) => (c.tracks[0].index = 0.5)],
  ['startTime', (c) => (c.tracks[0].startTime = -1)],
  ['startTime', (c) => (c.tracks[0].startTime = null)],
  ['color', (c) => (c.tracks[0].color = { r: 0, g: 0, b: 256 })],
  ['color', (c) => (c.tracks[0].color = 'red')],
  ['volume', (c) => (c.tracks[0].volume = 101)],
  ['mute', (c) => (c.tracks[0].mute = 'yes')],
  ['solo', (c) => (c.tracks[0].solo = 1)],
  ['semitones', (c) => (c.tracks[0].pitchSemitones = 13)],
  ['unit', (c) => (c.tracks[0].unit = 'bar')],
  ['split', (c) => (c.tracks[0].boundaries = { joined: [] })],
  ['joined', (c) => (c.tracks[0].boundaries = { split: [], joined: [2, 1] })],
  ['boundaries', (c) => (c.tracks[0].boundaries = null)],
  ['instrument', (c) => (c.tracks[0].instrument = 'kazoo')],
  ['echoSync', (c) => (c.tracks[0].echoSync = 'half')],
  ['bpm', (c) => (c.tracks[0].tempo = { bpm: null, confidence: 1 })],
  ['tempo', (c) => (c.tracks[0].tempo = 120)],
  ['echo', (c) => (c.tracks[0].effects = { echo: -1 })],
  ['effects', (c) => (c.tracks[0].effects = null)],
])('refuses a wrong %s', async (name, change) => {
  await expect(openProjectFile(await saveChanged(change))).rejects.toThrow(
    new RegExp(`^This file is damaged: .*${name}`),
  );
});

const DAMAGED = 'This file is damaged.';
const FOREIGN = 'This is not a Mawimbi project file.';

it.each<[string, () => Promise<Blob>, string]>([
  [
    'from a newer version',
    // Not even the title has to be where it is today.
    () =>
      saveChanged((content) => {
        content.version = 6;
        delete content.title;
      }),
    'This file was made with a newer version of Mawimbi.',
  ],
  ['of another kind', async () => new Blob([UPLOADED]), FOREIGN],
  ['that is empty', async () => new Blob([]), FOREIGN],
  [
    'from another program that uses ZIP',
    () => zip(new Map([['word/document.xml', WAV]])),
    FOREIGN,
  ],
  [
    'with a project.json of something else',
    () => zip(new Map([['project.json', new TextEncoder().encode('{}')]])),
    FOREIGN,
  ],
  [
    'with a project.json that is no JSON',
    () => zip(new Map([['project.json', WAV]])),
    'This file is damaged: project.json cannot be read.',
  ],
  [
    'that was cut off',
    async () => {
      const file = await save();
      return file.slice(0, file.size - 500);
    },
    DAMAGED,
  ],
  [
    'without the sound of a track',
    async () => {
      const files = await unzip(await save());
      files.delete('audio/1 guitar.mp3');
      return zip(files);
    },
    'This file is incomplete: the sound of guitar.mp3 is missing.',
  ],
])('refuses a file %s', async (_, makeFile, reason) => {
  await expect(openProjectFile(await makeFile())).rejects.toThrow(reason);
});

it('notices when the sound was changed', async () => {
  const bytes = new Uint8Array(await (await save()).arrayBuffer());
  const inTheSound = 1000;
  bytes[inTheSound] ^= 1;
  const { project, loadTrack } = await openProjectFile(new Blob([bytes]));
  await expect(loadTrack(project.tracks[0].trackId)).rejects.toThrow(DAMAGED);
});

it('opens a file that was unpacked and packed again with compression', async () => {
  const writer = new ZipWriter(new BlobWriter(), { level: 9 });
  for (const [name, data] of await unzip(await save())) {
    await writer.add(name, new Uint8ArrayReader(data));
  }
  await writer.add('notes.txt', new TextReader('mine'));
  const { project, loadTrack } = await openProjectFile(await writer.close());
  const [{ trackId }] = project.tracks;
  expect(new Uint8Array((await loadTrack(trackId)).audio)).toEqual(UPLOADED);
});
