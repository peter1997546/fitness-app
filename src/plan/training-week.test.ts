import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseDayCount, sessionTitles } from './training-week.ts';

describe('parseDayCount', () => {
  it('accepts the weekly day counts', () => {
    assert.equal(parseDayCount('3'), 3);
    assert.equal(parseDayCount('4'), 4);
    assert.equal(parseDayCount('5'), 5);
    assert.equal(parseDayCount('6'), 6);
    assert.equal(parseDayCount(' 4 '), 4);
    assert.equal(parseDayCount('04'), 4);
  });

  it('rejects missing and out-of-range values', () => {
    assert.equal(parseDayCount(null), null);
    assert.equal(parseDayCount(undefined), null);
    assert.equal(parseDayCount(''), null);
    assert.equal(parseDayCount(' '), null);
    assert.equal(parseDayCount('2'), null);
    assert.equal(parseDayCount('7'), null);
    assert.equal(parseDayCount('0'), null);
    assert.equal(parseDayCount('4.0'), null);
    assert.equal(parseDayCount('+4'), null);
    assert.equal(parseDayCount('-3'), null);
    assert.equal(parseDayCount('4e0'), null);
    assert.equal(parseDayCount('days'), null);
  });
});

describe('sessionTitles', () => {
  it('numbers each training day', () => {
    assert.deepEqual(sessionTitles(3), ['第 1 天', '第 2 天', '第 3 天']);
    assert.deepEqual(sessionTitles(6), ['第 1 天', '第 2 天', '第 3 天', '第 4 天', '第 5 天', '第 6 天']);
  });
});
