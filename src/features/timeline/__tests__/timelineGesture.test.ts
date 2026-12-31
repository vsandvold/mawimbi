import { describe, expect, it } from 'vitest';
import {
  type Gesture,
  type GestureEvent,
  type Intent,
  isClaimed,
  nextGesture,
  NO_GESTURE,
} from '../timelineGesture';
import { type FocusSheet } from '../timelineTrackTier';

const DRAWERS: FocusSheet[] = [null, 'effects', 'edit'];
const FAR = 20;

type Landing = {
  drawer: FocusSheet;
  isRightOfBeam?: boolean;
  isLocked?: boolean;
};

const down = (landing: Landing, pointerId = 1): GestureEvent => ({
  type: 'down',
  pointerId,
  x: 0,
  y: 0,
  isRightOfBeam: false,
  isLocked: false,
  ...landing,
});
const move = (x: number, y: number, pointerId = 1): GestureEvent => ({
  type: 'move',
  pointerId,
  x,
  y,
});
const HELD: GestureEvent = { type: 'held', x: 0, y: 0 };
const up = (pointerId = 1): GestureEvent => ({ type: 'up', pointerId });

const after = (...events: GestureEvent[]): Gesture =>
  events.reduce(nextGesture, NO_GESTURE);
const intentAfter = (...events: GestureEvent[]): Intent =>
  after(...events).intent;

describe.each(DRAWERS)('with %s open', (drawer) => {
  const left = down({ drawer });
  const right = down({ drawer, isRightOfBeam: true });

  it('a tap stays a tap, also if the finger trembles', () => {
    expect(intentAfter(left, move(4, 4), up())).toBe('undecided');
    expect(isClaimed(after(left, up()))).toBe(false);
  });

  it('a finger along time scrolls, on both sides of the beam', () => {
    expect(intentAfter(left, move(FAR, 5))).toBe('scroll');
    expect(intentAfter(right, move(-FAR, 5))).toBe('scroll');
  });

  it('two fingers zoom, also when one of them had begun to scroll', () => {
    const second = down({ drawer }, 2);
    expect(intentAfter(left, second)).toBe('zoom');
    expect(intentAfter(left, move(FAR, 0), second)).toBe('zoom');
    expect(isClaimed(after(left, second))).toBe(false);
  });

  it('a finger across time changes the track right of the beam', () => {
    const expected = drawer === null ? 'nothing' : 'track';
    expect(intentAfter(right, move(5, FAR))).toBe(expected);
    expect(intentAfter(left, move(5, FAR))).toBe('nothing');
  });

  it('holding lifts only while editing, and left of the beam', () => {
    const expected = drawer === 'edit' ? 'lift' : 'undecided';
    expect(intentAfter(left, HELD)).toBe(expected);
    expect(intentAfter(right, HELD)).toBe('undecided');
    expect(intentAfter(left, move(FAR, 0), HELD)).toBe('scroll');
  });
});

describe('what is lifted', () => {
  const lifted = [down({ drawer: 'edit' }), HELD];

  it('is changed by a drag, and the first direction stays', () => {
    const second = down({ drawer: 'edit' }, 2);
    expect(after(...lifted, move(5, FAR))).toMatchObject({
      intent: 'change',
      isAcross: true,
    });
    expect(after(...lifted, move(FAR, 5), move(FAR, 90))).toMatchObject({
      intent: 'change',
      isAcross: false,
    });
    // A second finger is no gesture of its own.
    expect(intentAfter(...lifted, second, move(FAR, 0, 2))).toBe('lift');
    expect(intentAfter(...lifted, second, move(FAR, 0), up(2))).toBe('change');
  });

  it('has its direction from where the finger is when it lifts', () => {
    const trembled = [
      down({ drawer: 'edit' }),
      move(7, 0),
      { type: 'held', x: 7, y: 0 } as const,
    ];
    expect(intentAfter(...trembled, move(9, 5))).toBe('lift');
    expect(intentAfter(...trembled, move(9, FAR))).toBe('change');
  });

  it('is over with the finger that holds it', () => {
    const second = down({ drawer: 'edit' }, 2);
    expect(intentAfter(...lifted, second, up(1))).toBe('nothing');
  });

  it('is not let go by a tap', () => {
    expect(isClaimed(after(...lifted, up()))).toBe(true);
  });
});

describe('a swipe to another track', () => {
  const swipe = [
    down({ drawer: 'effects', isRightOfBeam: true }),
    move(0, FAR),
  ];

  it('is not ended by a palm', () => {
    const palm = down({ drawer: 'effects' }, 2);
    expect(intentAfter(...swipe, palm, move(50, 0, 2), up(2))).toBe('track');
  });

  it('ends with its drawer, and the finger means nothing from then on', () => {
    const closed = [...swipe, { type: 'drawerClosed' } as const];
    expect(intentAfter(...closed, move(0, 90))).toBe('nothing');
  });
});

it('while locked, a tap that slipped is still a tap', () => {
  const locked = down({ drawer: null, isLocked: true });
  expect(intentAfter(locked, move(0, FAR), HELD)).toBe('undecided');
});

it('a pointer that was let go unseen does not count as a second finger', () => {
  const lost = down({ drawer: 'edit' });
  expect(intentAfter(lost, lost)).toBe('undecided');
});

// Whatever fingers, the browser and the drawer do.
it('holds nothing once all fingers are gone', () => {
  const SEQUENCES = 10_000;
  const LENGTH = 12;
  const CHANGING: Intent[] = ['track', 'lift', 'change'];
  const random = pseudoRandom(14);
  const pick = <T>(values: readonly T[]): T =>
    values[Math.floor(random() * values.length)];
  const seen = new Set<Intent>();

  for (let sequence = 0; sequence < SEQUENCES; sequence++) {
    const drawer = pick(DRAWERS);
    let gesture = NO_GESTURE;
    for (let step = 0; step < LENGTH; step++) {
      const pointerId = pick([1, 2, 3]);
      const before = gesture.intent;
      const event = pick<GestureEvent>([
        down(
          {
            drawer,
            isRightOfBeam: pick([true, false]),
            isLocked: random() < 0.1,
          },
          pointerId,
        ),
        move(random() * 100 - 50, random() * 100 - 50, pointerId),
        HELD,
        { type: 'up', pointerId },
        { type: 'cancel', pointerId },
      ]);
      gesture = nextGesture(gesture, event);
      seen.add(gesture.intent);

      if (drawer === null) expect(CHANGING).not.toContain(gesture.intent);
      if (drawer === 'effects') {
        expect(CHANGING.slice(1)).not.toContain(gesture.intent);
      }
      // One change never turns into another one.
      const isDirected = CHANGING.includes(before) && before !== 'lift';
      const isNew = event.type === 'down' && gesture.pointers.length === 1;
      if (isDirected && !isNew) {
        expect([before, 'nothing']).toContain(gesture.intent);
      }
    }
    for (const pointerId of [1, 2, 3]) {
      gesture = nextGesture(gesture, { type: 'cancel', pointerId });
    }
    expect(gesture.pointers).toEqual([]);
    expect(CHANGING).not.toContain(gesture.intent);
  }
  expect(seen.size).toBe(7);
});

function pseudoRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}
