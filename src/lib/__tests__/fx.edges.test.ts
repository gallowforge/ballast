import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURRENCIES } from '../money/currency';
import { cross, normalizeRate, parseRate } from '../money/fx';
import { currencyForRegion, localCurrency } from '../money/locale';

afterEach(() => vi.unstubAllGlobals());

describe('exchange rates, at the edges', () => {
  it('takes up to twelve decimals and fifteen whole digits, and no more', () => {
    expect(parseRate('0.123456789012')).toEqual({ num: 123456789012n, den: 10n ** 12n });
    expect(parseRate('0.1234567890123')).toBeNull();
    expect(parseRate('123456789012345')).toEqual({ num: 123456789012345n, den: 1n });
    expect(parseRate('1234567890123456')).toBeNull();
  });
  it('stores a whole rate without a decimal point', () => {
    expect(normalizeRate('5')).toBe('5');
    expect(normalizeRate('12.0')).toBe('12');
    expect(normalizeRate('0,920')).toBe('0.92');
  });
  it('leaves an amount alone between two accounts in one currency, whatever the rates say', () => {
    expect(cross(100, 'EUR', 'EUR', '2', '4')).toBe(100);
    expect(cross(100, 'EUR', 'GBP', '2', '4')).toBe(50);
  });
});

describe('the currency of a region', () => {
  // Written out by hand, so a region lost from the table is noticed.
  const HOME: Record<string, string> = {
    USD: 'US',
    EUR: 'DE',
    GBP: 'GB',
    AED: 'AE',
    AUD: 'AU',
    BHD: 'BH',
    BRL: 'BR',
    CAD: 'CA',
    CHF: 'CH',
    CNY: 'CN',
    COP: 'CO',
    CZK: 'CZ',
    DKK: 'DK',
    EGP: 'EG',
    HKD: 'HK',
    HUF: 'HU',
    IDR: 'ID',
    INR: 'IN',
    JOD: 'JO',
    JPY: 'JP',
    KRW: 'KR',
    KWD: 'KW',
    MXN: 'MX',
    MYR: 'MY',
    NGN: 'NG',
    NOK: 'NO',
    NZD: 'NZ',
    OMR: 'OM',
    PHP: 'PH',
    PKR: 'PK',
    PLN: 'PL',
    QAR: 'QA',
    SAR: 'SA',
    SEK: 'SE',
    SGD: 'SG',
    THB: 'TH',
    TRY: 'TR',
    TWD: 'TW',
    VND: 'VN',
    ZAR: 'ZA',
  };
  it('knows the home region of every currency it supports', () => {
    expect(Object.keys(HOME)).toEqual(CURRENCIES.map((c) => c.code));
    for (const [code, region] of Object.entries(HOME)) expect(currencyForRegion(region)).toBe(code);
  });
  it.each([
    ['PR', 'USD'],
    ['EC', 'USD'],
    ['GL', 'DKK'],
    ['FO', 'DKK'],
    ['SJ', 'NOK'],
    ['LI', 'CHF'],
    ['JE', 'GBP'],
    ['mc', 'EUR'],
  ])('knows that %s uses %s', (region, code) => expect(currencyForRegion(region)).toBe(code));
  it('has no answer for an empty or unknown region', () => {
    expect(currencyForRegion('')).toBeUndefined();
    expect(currencyForRegion(undefined)).toBeUndefined();
    expect(currencyForRegion('ZZ')).toBeUndefined();
  });
});

describe('the currency a browser suggests, at the edges', () => {
  it('reads a single language when the browser lists none', () => {
    vi.stubGlobal('navigator', { language: 'ja-JP' });
    expect(localCurrency()).toBe('JPY');
  });
  it('is US dollars where there is no navigator at all', () => {
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
    delete (globalThis as { navigator?: unknown }).navigator;
    try {
      expect(typeof navigator).toBe('undefined');
      expect(localCurrency()).toBe('USD');
    } finally {
      Object.defineProperty(globalThis, 'navigator', saved);
    }
  });
});
