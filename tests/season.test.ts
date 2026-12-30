import { test } from 'node:test';
import assert from 'node:assert/strict';
import { santaInSeason } from '../src/lib/season.ts';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

test('Santa is around from 1 December to 7 January', () => {
  assert.equal(santaInSeason(at(2026, 12, 1, 0)), true);
  assert.equal(santaInSeason(at(2026, 12, 25)), true);
  assert.equal(santaInSeason(at(2026, 12, 31, 23)), true);
  assert.equal(santaInSeason(at(2027, 1, 1)), true);
  assert.equal(santaInSeason(at(2027, 1, 7, 23)), true);
});

test('Santa is hidden the rest of the year', () => {
  assert.equal(santaInSeason(at(2027, 1, 8, 0)), false);
  assert.equal(santaInSeason(at(2027, 2, 14)), false);
  assert.equal(santaInSeason(at(2027, 7, 1)), false);
  assert.equal(santaInSeason(at(2027, 11, 30, 23)), false);
});
