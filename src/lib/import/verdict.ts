import { plural } from '../dates';
import { currency } from '../money/currency';
import { formatMoney } from '../money/money';
import { isSound, type Reconciliation } from './statement';

export interface Verdict {
  tone: 'good' | 'warn' | 'plain';
  text: string;
}

/** "line 5" or "lines 5, 6, 7". */
function at(lines: readonly number[]): string {
  const more = lines.length > 5 ? '…' : '';
  return `line${lines.length === 1 ? '' : 's'} ${lines.slice(0, 5).join(', ')}${more}`;
}

/** What the review says about a statement: all is well only when every line was read and agrees. */
export function verdict(rec: Reconciliation, code: string): Verdict {
  const text: string[] = [];
  const { checked, mismatched, unread, unverified, closing, ends } = rec;
  const adrift = closing !== undefined && ends !== undefined && closing !== ends;
  const sound = isSound(rec);
  if (sound)
    text.push(
      `All ${plural(checked, 'row')} match the statement's running balance, to the last ${currency(code).exp === 2 ? 'cent' : 'digit'}.`,
    );
  if (unread.length)
    text.push(
      `${plural(unread.length, 'line')} with an amount or a balance could not be read (${at(unread)}) and ${unread.length === 1 ? 'is' : 'are'} not in the list below.`,
    );
  if (mismatched.length)
    text.push(
      `${plural(mismatched.length, 'row does', 'rows do')} not follow the running balance (${at(mismatched)}). Check the columns, or import anyway.`,
    );
  if (adrift)
    text.push(
      `The rows end at ${formatMoney(ends, code)}, but the statement closes at ${formatMoney(closing, code)}.`,
    );
  if (unverified.length)
    text.push(
      `Nothing in the statement says whether ${at(unverified)} is money in or out, so check it below.`,
    );
  if (!sound && !mismatched.length)
    text.push(
      checked
        ? `The ${plural(checked, 'row')} that could be checked ${checked === 1 ? 'matches' : 'match'} the running balance.`
        : ends === undefined
          ? 'This statement has no running balance, so the rows could not be cross-checked.'
          : 'There is no second balance to check this statement against.',
    );
  if (rec.inferred > 0)
    text.push(`${plural(rec.inferred, 'sign was', 'signs were')} worked out from the balance.`);
  return {
    tone: sound ? 'good' : unread.length || mismatched.length || adrift ? 'warn' : 'plain',
    text: text.join(' '),
  };
}
