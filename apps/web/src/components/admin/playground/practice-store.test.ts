import { calculatePrice, comparePrices } from '@argiva/pricing';
import { describe, expect, it } from 'vitest';
import { explainChange } from './explain-change';
import {
  copyCategory,
  deviceStorage,
  hasTried,
  loadPractice,
  markTried,
  PRACTICE_KEY,
  practiceInput,
  practiceRows,
  publishPractice,
  removeCategory,
  resetPractice,
  samplePractice,
  saveOwnPrice,
  savePractice,
  type PracticeData,
  type PracticeStorage,
} from './practice-store';

function memory(start: Record<string, string> = {}) {
  const values = new Map(Object.entries(start));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}
const broken: PracticeStorage = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
  removeItem: () => {
    throw new Error('SecurityError');
  },
};

const kadaOf = (data: PracticeData) => data.items.find((item) => item.id === 'practice-kada')!;
const rowOf = (data: PracticeData, id = 'practice-kada') => practiceRows(data).find((row) => row.id === id)!;
const withRate = (data: PracticeData, rate: number): PracticeData => ({
  ...data,
  categories: data.categories.map((category) => ({ ...category, ratePaisePerGram: rate })),
});
const withKada = (data: PracticeData, changes: object): PracticeData => ({
  ...data,
  items: data.items.map((item) => (item.id === 'practice-kada' ? ({ ...item, ...changes }) : item)),
});
const gstOn = (data: PracticeData): PracticeData => ({ ...data, gst: { enabled: true, rateBasisPoints: 300 } });
const finalOf = (data: PracticeData, id = 'practice-kada') => {
  const result = calculatePrice(practiceInput(data, data.items.find((item) => item.id === id)!));
  return result.ok ? result.finalPaise : null;
};
const savedFinal = (data: PracticeData, id = 'practice-kada') => {
  const result = calculatePrice(data.items.find((item) => item.id === id)!.saved);
  return result.ok ? result.finalPaise : null;
};

describe('the samples', () => {
  it('are exactly the toe ring, the category and the kada', () => {
    const data = samplePractice();
    expect(data.rounding).toEqual({ stepPaise: 100, mode: 'nearest' });
    expect(data.gst).toEqual({ enabled: false, rateBasisPoints: 300 });
    expect(data.categories).toEqual([
      {
        id: 'practice-category',
        name: 'Practice 92.5',
        ratePaisePerGram: 10000,
        lines: [
          { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true },
          { id: 'making', name: 'Making charge', basis: 'per_gram', value: 2000, customerVisible: true },
        ],
      },
    ]);
    expect(data.items.map((item) => ({ ...item, saved: undefined }))).toEqual([
      { id: 'practice-toe-ring', name: 'Practice toe ring', method: 'piece_rate', typedPricePaise: 50000 },
      {
        id: 'practice-kada',
        name: 'Practice kada',
        method: 'calculator',
        categoryId: 'practice-category',
        savedCategory: { id: 'practice-category', name: 'Practice 92.5' },
        weightCentigrams: 2410,
      },
    ]);
  });

  it('are saved at their own prices, with nothing to publish', () => {
    const data = samplePractice();
    expect(savedFinal(data, 'practice-toe-ring')).toBe(50000);
    expect(savedFinal(data)).toBe(319200);
    expect(finalOf(data)).toBe(319200);
    expect(practiceRows(data).filter((row) => row.changed || row.typedPriceAffected)).toEqual([]);
  });

  it('price the kada to ₹3,192 at ₹100 and ₹3,433 at ₹110, and say why', () => {
    const raised = withRate(samplePractice(), 11000);
    expect(finalOf(raised)).toBe(343300);
    expect(explainChange(rowOf(raised))).toBe('Silver went up ₹10 per gram, so this 24.1 g piece rose by ₹241.');
  });

  it('give a fresh copy each time', () => {
    samplePractice().categories[0]!.lines.length = 0;
    expect(samplePractice().categories[0]!.lines).toHaveLength(2);
  });

  it('match what the pricing module says about them', () => {
    const data = withRate(samplePractice(), 11000);
    expect(practiceRows(data).map((row) => ({ ...row, inputs: undefined }))).toEqual(
      comparePrices(data.items.map((item) => ({ id: item.id, before: item.saved, after: practiceInput(data, item) }))).map(
        (row) => ({ ...row, inputs: undefined }),
      ),
    );
  });
});

describe('moving a piece to another category', () => {
  const antique = () => {
    const copied = copyCategory(samplePractice(), {
      name: 'Antique',
      ratePaisePerGram: 12000,
      lines: samplePractice().categories[0]!.lines,
    });
    if (!copied.ok) throw new Error(copied.message);
    return withKada(copied.data, { categoryId: copied.id });
  };
  const words = 'This piece is now priced from “Antique”, so this 24.1 g piece rose by ₹482.';

  it('is said as a move until the new price is published', () => {
    const data = antique();
    expect(explainChange(rowOf(data))).toBe(words);
    const storage = memory();
    savePractice(storage, data);
    expect(explainChange(rowOf(loadPractice(storage).data))).toBe(words);
    const published = publishPractice(data, new Set(['practice-kada'])).data;
    expect(kadaOf(published)).toMatchObject({ savedCategory: { name: 'Antique' } });
    // From here on a rate change in that category is the rate.
    const raised = {
      ...published,
      categories: published.categories.map((c) => (c.name === 'Antique' ? { ...c, ratePaisePerGram: 13000 } : c)),
    };
    expect(explainChange(rowOf(raised))).toMatch(/^Silver went up ₹10 per gram/);
  });

  it('is remembered when an own price is saved', () => {
    const data = saveOwnPrice(withKada(antique(), { typedPricePaise: 400000 }), 'practice-kada');
    expect(kadaOf(data)).toMatchObject({ savedCategory: { name: 'Antique' } });
  });
});

describe('publishing in practice', () => {
  it('saves ticked rows and leaves unticked rows at their saved price', () => {
    const data = withRate(samplePractice(), 11000);
    const none = publishPractice(data, new Set());
    expect(none.published).toEqual([]);
    expect(savedFinal(none.data)).toBe(319200);
    const one = publishPractice(data, new Set(['practice-kada']));
    expect(one.published).toEqual(['practice-kada']);
    expect(savedFinal(one.data)).toBe(343300);
    expect(rowOf(one.data).changed).toBe(false);
  });

  it('flags a hand-set price, leaves it unticked, and replaces it only when ticked', () => {
    const saved = saveOwnPrice(withKada(samplePractice(), { typedPricePaise: 320000 }), 'practice-kada');
    expect(savedFinal(saved)).toBe(320000);
    const raised = withRate(saved, 11000);
    expect(rowOf(raised)).toMatchObject({ handSet: true, changed: true, selectedByDefault: false });
    expect(savedFinal(publishPractice(raised, new Set()).data)).toBe(320000);
    const replaced = publishPractice(raised, new Set(['practice-kada'])).data;
    expect(savedFinal(replaced)).toBe(343300);
    expect(kadaOf(replaced)).not.toHaveProperty('typedPricePaise');
  });

  it('ignores a tick on a row with no new price, or that is not listed', () => {
    const unpriced = withKada(samplePractice(), { weightCentigrams: undefined });
    const answer = publishPractice(unpriced, new Set(['practice-kada', 'practice-toe-ring']));
    expect(answer.published).toEqual([]);
    expect(savedFinal(answer.data)).toBe(319200);
  });

  it('does not save an own price that cannot be priced', () => {
    const data = withKada(samplePractice(), { typedPricePaise: 320000, weightCentigrams: undefined });
    expect(savedFinal(saveOwnPrice(data, 'practice-kada'))).toBe(319200);
  });

  it('changes nothing passed in', () => {
    const data = withRate(samplePractice(), 11000);
    const copy = structuredClone(data);
    publishPractice(data, new Set(['practice-kada']));
    saveOwnPrice(data, 'practice-kada');
    expect(data).toEqual(copy);
  });
});

describe('copying a real category', () => {
  const real = {
    name: 'Hand-made',
    ratePaisePerGram: 12000,
    lines: [{ id: 'd', name: 'Design', basis: 'fixed' as const, value: 100, customerVisible: false }],
  };

  it('adds a separate copy that does not change what it came from', () => {
    const first = copyCategory(samplePractice(), real);
    if (!first.ok) throw new Error(first.message);
    expect(first.data.categories[1]).toMatchObject({ name: 'Hand-made', ratePaisePerGram: 12000, lines: real.lines });
    first.data.categories[1]!.lines[0]!.value = 999;
    expect(real.lines[0]!.value).toBe(100);
    const second = copyCategory(first.data, real);
    if (!second.ok) throw new Error(second.message);
    expect(second.data.categories.map((c) => c.name)).toEqual(['Practice 92.5', 'Hand-made', 'Hand-made (copy 2)']);
    expect(new Set(second.data.categories.map((c) => c.id)).size).toBe(3);
  });

  it('stops at 20 categories and still stores a long name', () => {
    let data = samplePractice();
    for (let i = 0; i < 19; i += 1) {
      const next = copyCategory(data, { ...real, name: 'x'.repeat(80) });
      if (!next.ok) throw new Error(next.message);
      data = next.data;
    }
    expect(copyCategory(data, real)).toEqual({ ok: false, message: 'Practice holds at most 20 categories. Remove one first.' });
    const storage = memory();
    savePractice(storage, data);
    expect(loadPractice(storage)).toEqual({ data, warning: null });
  });

  it('removes only a category no practice piece uses', () => {
    const copied = copyCategory(samplePractice(), real);
    if (!copied.ok) throw new Error(copied.message);
    const id = copied.data.categories[1]!.id;
    expect(removeCategory(copied.data, id).categories).toHaveLength(1);
    expect(removeCategory(copied.data, 'practice-category').categories).toHaveLength(2);
  });
});

describe('keeping practice on this device', () => {
  it('starts with the samples and no warning', () => {
    expect(loadPractice(memory())).toEqual({ data: samplePractice(), warning: null });
  });

  it('reads back what was saved, including empty boxes and published prices', () => {
    const storage = memory();
    const data = publishPractice(withRate(gstOn(samplePractice()), 11000), new Set(['practice-kada'])).data;
    const emptied = withKada(data, { weightCentigrams: undefined });
    expect(savePractice(storage, emptied)).toBeNull();
    expect(loadPractice(storage)).toEqual({ data: JSON.parse(JSON.stringify(emptied)) as PracticeData, warning: null });
    expect([...storage.values.keys()]).toEqual([PRACTICE_KEY]);
  });

  /** The samples with something wrong put into them. */
  const stored = (change: (data: PracticeData) => void) => {
    const data = samplePractice();
    change(data);
    return JSON.stringify(data);
  };
  const put = (target: object | undefined, values: Record<string, unknown>) => Object.assign(target!, values);
  const charges = (data: PracticeData) => data.categories[0]!.lines;

  it.each([
    ['not JSON', '{oops'],
    ['empty text', ''],
    ['null', 'null'],
    ['a number', '7'],
    ['a list', '[]'],
    ['an empty object', '{}'],
    ['deeply nested', `${'['.repeat(100000)}${']'.repeat(100000)}`],
    ['far too long', JSON.stringify('x'.repeat(500000))],
    ['an unknown extra field', stored((d) => put(d, { extra: 1 }))],
    ['no categories', stored((d) => put(d, { categories: [] }))],
    ['no pieces', stored((d) => put(d, { items: [] }))],
    ['a negative rate', stored((d) => put(d.categories[0], { ratePaisePerGram: -1 }))],
    ['a fraction of a paisa', stored((d) => put(d.categories[0], { ratePaisePerGram: 100.5 }))],
    ['a rate as text', stored((d) => put(d.categories[0], { ratePaisePerGram: '10000' }))],
    ['a huge amount', stored((d) => put(d.items[0], { typedPricePaise: 1e18 }))],
    ['an empty name', stored((d) => put(d.items[0], { name: '' }))],
    ['an unknown rounding step', stored((d) => put(d.rounding, { stepPaise: 200 }))],
    ['too high GST', stored((d) => put(d.gst, { rateBasisPoints: 4001 }))],
    ['a percentage of nothing', stored((d) => put(charges(d)[0], { basis: 'percent' }))],
    ['an unknown charge type', stored((d) => put(charges(d)[0], { basis: 'per_stone' }))],
    ['two charges with one id', stored((d) => put(charges(d)[1], { id: 'design' }))],
    ['two categories with one id', stored((d) => d.categories.push(d.categories[0]!))],
    ['two pieces with one id', stored((d) => d.items.push(d.items[0]!))],
    ['a missing category', stored((d) => put(d.items[1], { categoryId: 'gone' }))],
    ['no saved price details', stored((d) => put(d.items[1], { saved: undefined }))],
    ['no saved category', stored((d) => put(d.items[1], { savedCategory: undefined }))],
    ['a broken saved category', stored((d) => put(d.items[1], { savedCategory: { id: 'x' } }))],
    ['saved details of another kind', stored((d) => put(d.items[1], { saved: d.items[0]!.saved }))],
    ['broken saved details', stored((d) => put(d.items[1]!.saved, { rounding: null }))],
    [
      'too many charges',
      stored((d) => put(d.categories[0], { lines: Array.from({ length: 21 }, (_, i) => ({ ...charges(d)[0]!, id: `c${i}` })) })),
    ],
  ])('falls back to the samples with a warning when the stored data is %s', (_what, text) => {
    const answer = loadPractice(memory({ [PRACTICE_KEY]: text }));
    expect(answer.data).toEqual(samplePractice());
    expect(answer.warning).toBe('The practice saved on this device could not be read, so the samples are shown.');
  });

  it('works without storage, and says changes will not be kept', () => {
    const words = 'This browser is not letting the page keep practice on this device. You can still practise, but changes are lost when you leave.';
    for (const storage of [null, broken]) {
      expect(loadPractice(storage)).toEqual({ data: samplePractice(), warning: words });
    }
  });

  it('says when a change could not be kept, such as a full device', () => {
    const words = 'This change could not be kept on this device. It will be lost when you leave the page.';
    expect(savePractice(broken, samplePractice())).toBe(words);
    expect(savePractice(null, samplePractice())).toBe(words);
  });

  it('reset restores the samples and forgets what was stored', () => {
    const storage = memory();
    savePractice(storage, withRate(samplePractice(), 11000));
    expect(resetPractice(storage)).toEqual({ data: samplePractice(), warning: null });
    expect(storage.values.size).toBe(0);
    expect(loadPractice(storage).data).toEqual(samplePractice());
    expect(resetPractice(broken).data).toEqual(samplePractice());
    expect(resetPractice(broken).warning).toMatch(/could not be removed from this device/);
  });

  it('remembers for each person that they have tried it, and survives broken storage', () => {
    const storage = memory();
    expect(hasTried(storage, 'a')).toBe(false);
    markTried(storage, 'a');
    expect(hasTried(storage, 'a')).toBe(true);
    expect(hasTried(storage, 'b')).toBe(false);
    resetPractice(storage);
    expect(hasTried(storage, 'a')).toBe(true);
    expect(() => markTried(broken, 'a')).not.toThrow();
    expect(hasTried(broken, 'a')).toBe(false);
    expect(hasTried(null, 'a')).toBe(false);
  });

  it('gets no storage, rather than an error, where the browser refuses it', () => {
    const own = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('SecurityError');
      },
    });
    try {
      expect(deviceStorage()).toBeNull();
    } finally {
      Object.defineProperty(window, 'localStorage', own);
    }
  });
});
