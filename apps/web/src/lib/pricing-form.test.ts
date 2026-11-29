// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readCategoryForm, readSettingsForm, readTemplateForm } from './pricing-form';

const form = (fields: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const item of [value].flat()) data.append(key, item);
  return data;
};

const line = (id: string, over: Record<string, string> = {}) =>
  Object.fromEntries(
    Object.entries({ name: 'Design charge', basis: 'fixed', value: '300', ...over }).map(([key, value]) => [`line-${id}-${key}`, value]),
  );

const category = (over: Record<string, string | string[]> = {}) =>
  form({
    name: 'Hand-made',
    rate: '1,200.5',
    purity: '92.5',
    finish: 'plain',
    active: 'yes',
    lineId: ['a', 'b'],
    ...line('a', { visible: 'yes' }),
    ...line('b', { name: 'Making', basis: 'percent', value: '2.5', percentOf: 'running_total' }),
    ...over,
  });

describe('readCategoryForm', () => {
  it('reads a new category exactly, with its charges in order', () => {
    expect(readCategoryForm(category())).toEqual({
      ok: true,
      input: {
        name: 'Hand-made',
        ratePaisePerGram: 120050,
        purity: '92.5',
        purityVerified: false,
        finish: 'plain',
        active: true,
        lines: [
          { id: 'a', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true },
          { id: 'b', name: 'Making', basis: 'percent', value: 250, percentOf: 'running_total', customerVisible: false },
        ],
      },
    });
  });

  it('reads which item and version is being changed, and unticked boxes', () => {
    const data = category({ id: 'item-1', expectedVersion: '4', purityVerified: 'yes', lineId: [] });
    data.delete('active');
    expect(readCategoryForm(data)).toMatchObject({
      ok: true,
      input: { id: 'item-1', expectedVersion: 4, active: false, purityVerified: true, lines: [] },
    });
  });

  it.each([
    [{ name: '  ' }, 'name', /name/i],
    [{ name: 'x'.repeat(81) }, 'name', /80 characters/],
    [{ name: '!!!' }, 'name', /letter or number/],
    [{ name: 'a\u0007b' }, 'name', /name/i],
    [{ rate: '' }, 'rate', /enter an amount/i],
    [{ rate: 'abc' }, 'rate', /digits/i],
    [{ rate: '-1' }, 'rate', /less than zero/],
    [{ rate: '1.005' }, 'rate', /2 digits/],
    [{ rate: '0' }, 'rate', /more than zero/],
    [{ rate: '21474836.48' }, 'rate', /at most ₹2,14,74,836.47/],
    [{ purity: '' }, 'purity', /choose/i],
    [{ purity: '99' }, 'purity', /choose/i],
    [{ finish: '' }, 'finish', /choose/i],
    [{ finish: 'gold' }, 'finish', /choose/i],
    [{ 'line-b-name': '' }, 'line-b-name', /^Charge 2: .*name/],
    [{ 'line-b-name': 'x'.repeat(61) }, 'line-b-name', /60 characters/],
    [{ 'line-a-basis': '' }, 'line-a-basis', /^Charge 1: choose/],
    [{ 'line-a-value': '1,2,0' }, 'line-a-value', /^Charge 1: /],
    [{ 'line-a-value': '' }, 'line-a-value', /enter an amount/i],
    [{ 'line-a-value': '21474836.48' }, 'line-a-value', /at most/],
    [{ 'line-b-percentOf': '' }, 'line-b-percentOf', /^Charge 2: choose/],
    [{ 'line-b-value': '2.555' }, 'line-b-value', /2 digits/],
    [{ 'line-b-value': '1000.01' }, 'line-b-value', /1000% or less/],
  ] as const)('refuses %j beside the right box', (over, field, message) => {
    expect(readCategoryForm(category(over))).toEqual({ ok: false, field, message: expect.stringMatching(message) as string });
  });

  it('accepts every limit', () => {
    const result = readCategoryForm(
      category({ name: 'x'.repeat(80), rate: '21474836.47', 'line-a-value': '0', 'line-b-value': '1000', 'line-a-name': 'y'.repeat(60) }),
    );
    expect(result).toMatchObject({ ok: true, input: { ratePaisePerGram: 2147483647 } });
  });

  it('refuses more than 20 charges, saying so', () => {
    const ids = Array.from({ length: 21 }, (_, index) => `l${index}`);
    const fields = Object.assign({}, ...ids.map((id) => line(id))) as Record<string, string>;
    expect(readCategoryForm(category({ lineId: ids, ...fields }))).toEqual({ ok: false, message: 'Use at most 20 charges.' });
  });

  it('refuses a version that is not a whole number', () => {
    expect(readCategoryForm(category({ id: 'item-1', expectedVersion: 'two' }))).toMatchObject({ ok: false, reload: true });
  });
});

describe('readTemplateForm', () => {
  it('reads a name, the charges and whether it is active', () => {
    expect(readTemplateForm(form({ name: 'Usual', active: 'yes', lineId: 'a', ...line('a', { basis: 'per_gram', value: '20' }) }))).toEqual({
      ok: true,
      input: { name: 'Usual', active: true, lines: [{ id: 'a', name: 'Design charge', basis: 'per_gram', value: 2000, customerVisible: false }] },
    });
  });

  it('refuses a missing name', () => {
    expect(readTemplateForm(form({ active: 'yes' }))).toMatchObject({ ok: false, field: 'name' });
  });
});

describe('readSettingsForm', () => {
  const settings = (over: Record<string, string> = {}) =>
    form({ step: '1000', mode: 'up', gstRate: '3', gstNumber: '', expectedVersion: '0', ...over });

  it('reads the settings exactly', () => {
    expect(readSettingsForm(settings())).toEqual({
      ok: true,
      input: { rounding: { stepPaise: 1000, mode: 'up' }, gst: { enabled: false, rateBasisPoints: 300 }, gstNumber: null, expectedVersion: 0 },
    });
    expect(readSettingsForm(settings({ gstEnabled: 'yes', gstNumber: ' 22AAAAA ', gstRate: '40' }))).toMatchObject({
      ok: true,
      input: { gst: { enabled: true, rateBasisPoints: 4000 }, gstNumber: '22AAAAA' },
    });
  });

  it.each([
    [{ step: '200' }, 'step', /choose/i],
    [{ mode: 'down' }, 'mode', /choose/i],
    [{ gstRate: '' }, 'gstRate', /enter a percentage/i],
    [{ gstRate: '2.555' }, 'gstRate', /2 digits/],
    [{ gstRate: '40.01' }, 'gstRate', /40% or less/],
    [{ gstNumber: 'x'.repeat(21) }, 'gstNumber', /20 characters/],
    [{ gstEnabled: 'yes' }, 'gstNumber', /before switching GST on/],
  ] as const)('refuses %j beside the right box', (over, field, message) => {
    expect(readSettingsForm(settings(over))).toEqual({ ok: false, field, message: expect.stringMatching(message) as string });
  });
});
