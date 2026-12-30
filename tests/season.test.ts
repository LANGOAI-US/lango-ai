import { test } from 'node:test';
import assert from 'node:assert/strict';
import { santaInSeason } from '../src/lib/season.ts';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

test('Santa is hidden for the rest of the 2026 season and all of 2027 until December', () => {
  assert.equal(santaInSeason(at(2026, 12, 30)), false);
  assert.equal(santaInSeason(at(2027, 1, 3)), false);
  assert.equal(santaInSeason(at(2027, 7, 1)), false);
  assert.equal(santaInSeason(at(2027, 11, 30, 23)), false);
});

test('Santa is back from 1 December 2027 to 7 January 2028', () => {
  assert.equal(santaInSeason(at(2027, 12, 1, 0)), true);
  assert.equal(santaInSeason(at(2027, 12, 25)), true);
  assert.equal(santaInSeason(at(2028, 1, 1)), true);
  assert.equal(santaInSeason(at(2028, 1, 7, 23)), true);
});

test('After that, every year from 1 December to 7 January only', () => {
  assert.equal(santaInSeason(at(2028, 1, 8, 0)), false);
  assert.equal(santaInSeason(at(2028, 6, 15)), false);
  assert.equal(santaInSeason(at(2028, 12, 1, 0)), true);
  assert.equal(santaInSeason(at(2029, 1, 7)), true);
  assert.equal(santaInSeason(at(2029, 1, 8)), false);
});
