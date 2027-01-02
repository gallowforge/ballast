import { describe, expect, it } from 'vitest';
import type { Reconciliation } from '../import/statement';
import { verdict } from '../import/verdict';

const rec = (more: Partial<Reconciliation> = {}): Reconciliation => ({
  checked: 3,
  matched: 3,
  mismatched: [],
  opening: 10_000,
  closing: 7_650,
  ends: 7_650,
  inferred: 0,
  unverified: [],
  unread: [],
  ...more,
});

describe('what the review says about a statement', () => {
  it('confirms one that was read in full', () => {
    expect(verdict(rec(), 'USD')).toEqual({
      tone: 'good',
      text: "All 3 rows match the statement's running balance, to the last cent.",
    });
    expect(verdict(rec({ inferred: 2 }), 'JPY').text).toBe(
      "All 3 rows match the statement's running balance, to the last digit. 2 signs were worked out from the balance.",
    );
  });
  it('names the lines that were left out, and does not say that all is well', () => {
    const v = verdict(rec({ unread: [5] }), 'USD');
    expect(v.tone).toBe('warn');
    expect(v.text).toBe(
      '1 line with an amount or a balance could not be read (line 5) and is not in the list below. The 3 rows that could be checked match the running balance.',
    );
    expect(verdict(rec({ unread: [5, 6, 7, 8, 9, 10] }), 'USD').text).toContain(
      '6 lines with an amount or a balance could not be read (lines 5, 6, 7, 8, 9…) and are not',
    );
  });
  it('names five lines in full, with nothing to say that there are more', () => {
    expect(verdict(rec({ unread: [5, 6, 7, 8, 9] }), 'USD').text).toContain(
      '(lines 5, 6, 7, 8, 9) and are not',
    );
  });
  it('speaks of a single row and a single sign in the singular', () => {
    expect(verdict(rec({ checked: 1, matched: 1, unverified: [2], inferred: 1 }), 'USD').text).toBe(
      'Nothing in the statement says whether line 2 is money in or out, so check it below. The 1 row that could be checked matches the running balance. 1 sign was worked out from the balance.',
    );
  });
  it('names the rows that do not follow', () => {
    expect(verdict(rec({ mismatched: [3] }), 'USD')).toEqual({
      tone: 'warn',
      text: '1 row does not follow the running balance (line 3). Check the columns, or import anyway.',
    });
    expect(verdict(rec({ mismatched: [3, 4] }), 'USD').text).toContain(
      '2 rows do not follow the running balance (lines 3, 4).',
    );
  });
  it('compares the stated closing balance with where the rows end', () => {
    const v = verdict(rec({ closing: 2_650 }), 'USD');
    expect(v.tone).toBe('warn');
    expect(v.text).toContain('The rows end at 76.50 USD, but the statement closes at 26.50 USD.');
  });
  it('compares nothing when only one of the two figures is known', () => {
    expect(verdict(rec({ checked: 0, matched: 0, ends: undefined }), 'USD')).toEqual({
      tone: 'plain',
      text: 'This statement has no running balance, so the rows could not be cross-checked.',
    });
    expect(verdict(rec({ closing: undefined }), 'USD')).toEqual({
      tone: 'plain',
      text: 'The 3 rows that could be checked match the running balance.',
    });
  });
  it('says when a direction is a guess', () => {
    expect(verdict(rec({ unverified: [2], checked: 2 }), 'USD')).toEqual({
      tone: 'plain',
      text: 'Nothing in the statement says whether line 2 is money in or out, so check it below. The 2 rows that could be checked match the running balance.',
    });
  });
  it('says when nothing could be checked', () => {
    const none = { checked: 0, matched: 0, closing: undefined, ends: undefined };
    expect(verdict(rec(none), 'USD')).toEqual({
      tone: 'plain',
      text: 'This statement has no running balance, so the rows could not be cross-checked.',
    });
    expect(verdict(rec({ ...none, unread: [4] }), 'USD').tone).toBe('warn');
    expect(verdict(rec({ checked: 0, matched: 0 }), 'USD').text).toBe(
      'There is no second balance to check this statement against.',
    );
  });
});
