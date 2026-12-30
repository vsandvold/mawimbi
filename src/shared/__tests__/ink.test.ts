import { inkOn, mixOver } from '../ink';

const TEAL = { r: 77, g: 238, b: 234 };
const YELLOW = { r: 255, g: 231, b: 0 };
const PINK = { r: 240, g: 0, b: 255 };
const BLUE = { r: 0, g: 30, b: 255 };

it.each([
  ['teal', TEAL, 'black'],
  ['yellow', YELLOW, 'black'],
  ['pink', PINK, 'black'],
  ['blue', BLUE, 'white'],
])('on %s, %s is read best in %s', (_, color, ink) => {
  expect(inkOn(color)).toBe(ink);
});

it('mixes a colour over a grey', () => {
  expect(mixOver({ r: 255, g: 0, b: 100 }, 0.5, 100)).toEqual({
    r: 177.5,
    g: 50,
    b: 100,
  });
});
