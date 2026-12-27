import { expect, it } from 'vitest';
import { toFileName } from '../saveFile';

it.each([
  ['New Project', 'New Project.wav'],
  ['Summer: take 2/3', 'Summer take 2 3.wav'],
  ['..hidden. ', 'hidden.wav'],
  ['Blåbær 🎸', 'Blåbær 🎸.wav'],
  ['???', 'Mawimbi.wav'],
])('names the file of "%s" %s', (title, fileName) => {
  expect(toFileName(title, 'wav')).toBe(fileName);
});
