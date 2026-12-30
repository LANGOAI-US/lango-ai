import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mirrorOf } from '../src/lib/scenarios.ts';

test('a mirror keeps a chosen woman or man, and older mirrors have none', () => {
  assert.equal(mirrorOf({ look: { hair: 'long' }, voice: 'leo', at: 1, gender: 'female' })?.gender, 'female');
  assert.equal(mirrorOf({ look: { hair: 'short' }, voice: 'leo', at: 1 })?.gender, undefined);
  assert.equal(mirrorOf({ look: { hair: 'short' }, voice: 'leo', at: 1, gender: 'robot' })?.gender, undefined);
  assert.equal(mirrorOf({ voice: 'leo' }), null);
});
