// @vitest-environment node
import type { ChargeLine } from '@argiva/pricing';
import { describe, expect, it } from 'vitest';
import type { Offer } from '@argiva/domain';
import { categoryChanges, describeLine, offerChanges, priceChanges, templateChanges } from './change-view';

const design: ChargeLine = { id: 'd', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true };
const making: ChargeLine = { id: 'm', name: 'Making', basis: 'per_gram', value: 2050, customerVisible: false };
const wastage: ChargeLine = { id: 'w', name: 'Wastage', basis: 'percent', value: 250, percentOf: 'silver_value', customerVisible: false };

const category = {
  name: 'Hand-made',
  ratePaisePerGram: 10000,
  purity: '92.5' as const,
  purityVerified: false,
  finish: 'rose_gold' as const,
  lines: [design, making],
  active: true,
};

describe('describeLine', () => {
  it('says each charge in rupees and percentages', () => {
    expect(describeLine(design)).toBe('Design charge: ₹300 fixed amount; customers may see it');
    expect(describeLine(making)).toBe('Making: ₹20.50 per gram; hidden from customers');
    expect(describeLine(wastage)).toBe('Wastage: 2.5% of the silver value; hidden from customers');
    expect(describeLine({ ...wastage, percentOf: 'running_total' })).toContain('2.5% of the silver value and the charges above');
  });
});

describe('categoryChanges', () => {
  it('shows old and new values readably and marks what changed', () => {
    const after = { ...category, ratePaisePerGram: 120050, lines: [{ ...design, value: 40000 }, wastage] };
    expect(categoryChanges(category, after)).toEqual([
      { label: 'Name', before: 'Hand-made', after: 'Hand-made', change: null },
      { label: 'Silver rate per gram', before: '₹100', after: '₹1,200.50', change: 'Changed' },
      { label: 'Purity', before: '92.5% silver', after: '92.5% silver', change: null },
      { label: 'Purity checked', before: 'No', after: 'No', change: null },
      { label: 'Finish', before: 'Rose-gold finish', after: 'Rose-gold finish', change: null },
      { label: 'Status', before: 'Active', after: 'Active', change: null },
      { label: 'Charge “Design charge”', before: describeLine(design), after: describeLine({ ...design, value: 40000 }), change: 'Changed' },
      { label: 'Charge “Wastage”', before: null, after: describeLine(wastage), change: 'Added' },
      { label: 'Charge “Making”', before: describeLine(making), after: null, change: 'Removed' },
      // Nothing moved past anything else: the order is shown, to say where the new charge sits, but not marked.
      {
        label: 'Order of charges',
        before: '1. Design charge (₹300 fixed amount)\n2. Making (₹20.50 per gram)',
        after: '1. Design charge (₹400 fixed amount)\n2. Wastage (2.5% of the silver value), new',
        change: null,
      },
    ]);
  });

  it('marks a change of order', () => {
    const rows = categoryChanges(category, { ...category, lines: [making, design] });
    expect(rows.filter((row) => row.change)).toEqual([
      {
        label: 'Order of charges',
        before: '1. Design charge (₹300 fixed amount)\n2. Making (₹20.50 per gram)',
        after: '1. Making (₹20.50 per gram), was 2\n2. Design charge (₹300 fixed amount), was 1',
        change: 'Changed',
      },
    ]);
  });

  it.each([
    ['different', { ...design, id: 'one', name: 'Extra' }, { ...wastage, id: 'two', name: 'Extra', percentOf: 'running_total' as const }],
    ['identical', { ...design, id: 'one' }, { ...design, id: 'two' }],
  ])('marks two %s charges with the same name changing places, and tells them apart', (_what, first, second) => {
    const rows = categoryChanges({ ...category, lines: [first, second] }, { ...category, lines: [second, first] });
    const order = rows.filter((row) => row.change);
    expect(order).toHaveLength(1);
    expect(order[0]).toMatchObject({ label: 'Order of charges', change: 'Changed' });
    expect(order[0]!.after).toMatch(/^1\. .*, was 2\n2\. .*, was 1$/);
    expect(order[0]!.after).not.toBe(order[0]!.before);
  });

  it.each([
    ['added at the top', [wastage, design, making]],
    ['added in the middle', [design, wastage, making]],
    ['removed', [making]],
    ['replaced', [wastage, making]],
  ])('does not mark the order when a charge is only %s', (_what, lines) => {
    const rows = categoryChanges(category, { ...category, lines });
    expect(rows.find((row) => row.label === 'Order of charges')).toMatchObject({ change: null });
    expect(rows.some((row) => row.change === 'Added' || row.change === 'Removed')).toBe(true);
  });

  it('marks the order when charges move as well as being added', () => {
    const rows = categoryChanges(category, { ...category, lines: [making, wastage, design] });
    expect(rows.find((row) => row.label === 'Order of charges')).toMatchObject({ change: 'Changed' });
  });

  it('shows a new item with nothing before', () => {
    const rows = categoryChanges(null, { ...category, lines: [] });
    expect(rows.every((row) => row.before === null && row.change === null)).toBe(true);
    expect(rows.at(-1)).toMatchObject({ label: 'Charges', after: 'No charges' });
  });
});

describe('templateChanges', () => {
  it('shows the name, status and charges', () => {
    const before = { name: 'Usual', lines: [design], active: true };
    expect(templateChanges(before, { ...before, active: false })).toEqual([
      { label: 'Name', before: 'Usual', after: 'Usual', change: null },
      { label: 'Status', before: 'Active', after: 'Deactivated', change: 'Changed' },
      { label: 'Charge “Design charge”', before: describeLine(design), after: describeLine(design), change: null },
    ]);
  });
});

describe('priceChanges', () => {
  const rounding = { stepPaise: 100 as const, mode: 'nearest' as const };
  const calculated = {
    beforeGstPaise: 130000,
    finalPaise: 133900,
    handSet: false,
    input: { method: 'calculator' as const, weightCentigrams: 1000, ratePaisePerGram: 10000, lines: [design], rounding, gst: { enabled: true, rateBasisPoints: 300 } },
  };
  const typed = {
    beforeGstPaise: 80000,
    finalPaise: 80000,
    handSet: false,
    input: { method: 'piece_rate' as const, typedPricePaise: 80000, rounding, gst: { enabled: false, rateBasisPoints: 300 } },
  };

  it('shows the old and new price in rupees and how each was set', () => {
    expect(priceChanges(typed, calculated)).toEqual([
      { label: 'Price before GST', before: '₹800', after: '₹1,300', change: 'Changed' },
      { label: 'GST', before: 'Off', after: '3%', change: 'Changed' },
      { label: 'Final amount', before: '₹800', after: '₹1,339', change: 'Changed' },
      { label: 'How it was set', before: 'Typed', after: 'Worked out by the calculator', change: 'Changed' },
      { label: 'Weight', before: null, after: '10 g', change: 'Added' },
      { label: 'Silver rate per gram', before: null, after: '₹100', change: 'Added' },
    ]);
  });

  it('shows a first price with nothing before, and a typed-over calculator price', () => {
    const over = { ...calculated, beforeGstPaise: 125000, handSet: true, input: { ...calculated.input, typedPricePaise: 125000 } };
    const rows = priceChanges(null, over);
    expect(rows.every((row) => row.before === null && row.change === null)).toBe(true);
    expect(rows.find((row) => row.label === 'How it was set')?.after).toBe('Typed over the calculated price');
  });

  it('says when a calculator price has no weight', () => {
    const input = { ...calculated.input, weightCentigrams: undefined };
    expect(priceChanges(null, { ...calculated, input }).find((row) => row.label === 'Weight')?.after).toBe('None');
  });
});

describe('offerChanges', () => {
  const typed = (priceBeforeGstPaise: number, startsOn: string | null = null, endsOn: string | null = null): Offer => ({ priceBeforeGstPaise, startsOn, endsOn });

  it('shows a new offer with its value and dates', () => {
    expect(offerChanges(null, typed(70000, '2026-12-20', '2026-12-31'))).toEqual([
      { label: 'Offer', before: null, after: '₹700 before GST', change: null },
      { label: 'Starts', before: null, after: '20 December 2026', change: null },
      { label: 'Ends', before: null, after: '31 December 2026', change: null },
    ]);
  });

  it('marks what changed, and says when there is no date', () => {
    expect(offerChanges(typed(70000, null, '2026-12-31'), typed(65000, null, '2026-12-31'))).toEqual([
      { label: 'Offer', before: '₹700 before GST', after: '₹650 before GST', change: 'Changed' },
      { label: 'Starts', before: 'No date', after: 'No date', change: null },
      { label: 'Ends', before: '31 December 2026', after: '31 December 2026', change: null },
    ]);
  });

  it('shows a removal as the old values going', () => {
    expect(offerChanges({ percentBasisPoints: 1250, startsOn: null, endsOn: null }, null)).toEqual([
      { label: 'Offer', before: '12.5% off', after: null, change: 'Removed' },
      { label: 'Starts', before: 'No date', after: null, change: 'Removed' },
      { label: 'Ends', before: 'No date', after: null, change: 'Removed' },
    ]);
  });
});
