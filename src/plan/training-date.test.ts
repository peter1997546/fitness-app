import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatTrainingDate } from './training-date.ts';

describe('formatTrainingDate', () => {
  it('formats a local calendar date', () => {
    assert.equal(formatTrainingDate(new Date(2026, 11, 4)), '12月4日 週五');
    assert.equal(formatTrainingDate(new Date(2026, 0, 1)), '1月1日 週四');
    assert.equal(formatTrainingDate(new Date(2026, 11, 6)), '12月6日 週日');
  });
});
