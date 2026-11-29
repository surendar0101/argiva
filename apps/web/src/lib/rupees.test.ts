import { describe, expect, it } from 'vitest';
import { formatPercent, formatRupees, parsePercent, parseRupees, percentText, rupeesText, parseWeight, weightText } from './rupees';

describe('parseRupees', () => {
  it.each([
    ['1,200.5', 120050],
    ['0', 0],
    ['0.5', 50],
    ['0.05', 5],
    ['1.00', 100],
    ['1200.50', 120050],
    ['1,200', 120000],
    ['100,000', 10000000],
    ['1,00,000', 10000000],
    ['12,34,567.89', 123456789],
    ['1,234,567.89', 123456789],
    ['  300  ', 30000],
    ['300\n', 30000],
    // Amounts that floating-point arithmetic gets wrong.
    ['1.15', 115],
    ['4.35', 435],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ])('reads %j exactly', (text, paise) => {
    expect(parseRupees(text)).toEqual({ ok: true, paise });
  });

  it.each([
    ['', /enter an amount/i],
    ['   ', /enter an amount/i],
    ['-1', /cannot be less than zero/i],
    ['−1', /cannot be less than zero/i],
    ['1.005', /2 digits after the point/i],
    ['1.500', /2 digits after the point/i],
    ['90071992547409.92', /too large/i],
    ['9'.repeat(60), /too large/i],
  ])('refuses %j with a plain message', (text, message) => {
    expect(parseRupees(text)).toEqual({ ok: false, message: expect.stringMatching(message) as string });
  });

  it.each([
    'abc', '12a', '1,2,0', '12,5', '1,20', ',100', '100,', '1,,000', '1,0000', '1000,000', '0,100',
    '1.', '.5', '.', '1.2.3', '1,000.', '1e3', '1E3', '+1', '1 200', '1 .5', '0x10', 'Infinity', 'NaN',
    '١٢', '१२', '１２', '1．5', '007', '00', '01.5', '₹100', 'Rs 100', '100%', '12-3', '--1',
  ])('refuses %j rather than guessing', (text) => {
    expect(parseRupees(text)).toEqual({ ok: false, message: expect.stringMatching(/\S/) as string });
  });
});

describe('parsePercent', () => {
  it.each([
    ['3', 300],
    ['0', 0],
    ['2.5', 250],
    ['2.55', 255],
    ['0.01', 1],
    ['1.15', 115],
    ['1,000', 100000],
    [' 40 ', 4000],
  ])('reads %j exactly', (text, basisPoints) => {
    expect(parsePercent(text)).toEqual({ ok: true, basisPoints });
  });

  it.each([
    ['2.555', /2 digits after the point/i],
    ['', /enter a percentage/i],
    ['-3', /cannot be less than zero/i],
    ['9'.repeat(30), /too large/i],
  ])('refuses %j with a plain message', (text, message) => {
    expect(parsePercent(text)).toEqual({ ok: false, message: expect.stringMatching(message) as string });
  });

  it.each(['3%', 'abc', '1,2,0', '3.', '.5', '1e1', '3 0', '०३', '03'])('refuses %j rather than guessing', (text) => {
    expect(parsePercent(text).ok).toBe(false);
  });
});

describe('showing amounts', () => {
  it.each([
    [0, '₹0', '0'],
    [5, '₹0.05', '0.05'],
    [50, '₹0.50', '0.50'],
    [100, '₹1', '1'],
    [120050, '₹1,200.50', '1200.50'],
    [12345678900, '₹12,34,56,789', '123456789'],
    [Number.MAX_SAFE_INTEGER, '₹9,00,71,99,25,47,409.91', '90071992547409.91'],
  ])('writes %d paise', (paise, shown, typed) => {
    expect(formatRupees(paise)).toBe(shown);
    expect(rupeesText(paise)).toBe(typed);
    expect(parseRupees(typed)).toEqual({ ok: true, paise });
    expect(parseRupees(shown.slice(1))).toEqual({ ok: true, paise });
  });

  it.each([
    [0, '0%', '0'],
    [1, '0.01%', '0.01'],
    [250, '2.5%', '2.5'],
    [300, '3%', '3'],
    [100000, '1000%', '1000'],
  ])('writes %d basis points', (basisPoints, shown, typed) => {
    expect(formatPercent(basisPoints)).toBe(shown);
    expect(percentText(basisPoints)).toBe(typed);
    expect(parsePercent(typed)).toEqual({ ok: true, basisPoints });
  });

  it('never throws on a value that is not a whole amount', () => {
    expect(formatRupees(-1)).toBe('-1');
    expect(formatPercent(1.5)).toBe('1.5');
  });
});

describe('weights', () => {
  it.each([
    ['24.1', 2410],
    [' 1,200.05 ', 120005],
    ['0.01', 1],
    ['0', 0],
  ])('reads %j as hundredths of a gram', (typed, centigrams) => {
    expect(parseWeight(typed)).toEqual({ ok: true, centigrams });
  });

  it.each([
    ['', 'Enter a weight in grams.'],
    ['-1', 'The weight cannot be less than zero.'],
    ['24.105', 'Use at most 2 digits after the point.'],
    ['24 g', 'Enter the weight in digits, for example 24.1, without the g.'],
    ['99999999999999999', 'This weight is too large.'],
  ])('refuses %j rather than rounding it', (typed, message) => {
    expect(parseWeight(typed)).toEqual({ ok: false, message });
  });

  it('writes a weight back as it would be typed', () => {
    expect([weightText(2410), weightText(2400), weightText(5)]).toEqual(['24.1', '24', '0.05']);
  });
});
