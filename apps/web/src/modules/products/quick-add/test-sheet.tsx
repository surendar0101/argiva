/** Quick add with a made-up server, for the component tests. */
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { choices as made } from '../../../components/admin/products/fixtures';
import { signal } from '../saves/test-kit';
import type { QuickAddDesk } from './desk';
import { QuickAdd } from './quick-add';
import { clearSaved, savedNow } from './saved-toast';

export interface Given {
  role?: QuickAddDesk['role'];
  code?: string;
  taken?: string[];
  choices?: ProductChoices;
  /** How many sends to storage fail. */
  failPuts?: number;
  /** What the server says to each asking to keep a photo, in turn: `lost` saves it and no answer comes. */
  finishes?: ('retry' | 'lost')[];
}

export function setup({ role = 'owner', code, taken = [], choices, failPuts = 0, finishes = [] }: Given = {}) {
  const order: string[] = [];
  const online = signal(true);
  let fails = failPuts;
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: (fails -= 1) < 0 })));
  const calls = {
    create: vi.fn<QuickAddDesk['quickAdd']['create']>(() => {
      order.push('create');
      return Promise.resolve({ ok: true, id: 'p1', version: 2, code: 'RNG-0001', prices: 's1:1' });
    }),
    careFrom: vi.fn<QuickAddDesk['quickAdd']['careFrom']>((id) =>
      Promise.resolve(id === 'c1' ? { care: 'Wipe with cloth.', from: 'Toe ring pair' } : null),
    ),
    codeTaken: vi.fn<QuickAddDesk['quickAdd']['codeTaken']>((asked) => Promise.resolve(taken.includes(asked))),
    nextCode: vi.fn<QuickAddDesk['quickAdd']['nextCode']>((id) => Promise.resolve(id === 'c1' ? 'RNG-0001' : 'BNG-0001')),
    publish: vi.fn<QuickAddDesk['publish']>(() => {
      order.push('publish');
      return Promise.resolve({ status: 'saved', message: 'ok' });
    }),
    unpublish: vi.fn<QuickAddDesk['unpublish']>(() => Promise.resolve({ status: 'saved', message: 'ok' })),
    mayStillSave: vi.fn<QuickAddDesk['mayStillSave']>(() => Promise.resolve(null)),
  };
  const desk: QuickAddDesk = {
    space: 'real',
    role,
    person: 'u1',
    online,
    token: (() => {
      let at = 0;
      return () => `token-${(at += 1)}`;
    })(),
    mayStillSave: calls.mayStillSave,
    publish: calls.publish,
    unpublish: calls.unpublish,
    photos: {
      request: () => {
        order.push('request');
        return Promise.resolve({ status: 'ready', uploadId: 'u', url: '/x', headers: {} });
      },
      finish: () => {
        order.push('finish');
        const next = finishes.shift();
        if (next === 'lost') return Promise.reject(new Error('gone'));
        if (next === 'retry') return Promise.resolve({ status: 'error', message: 'Busy.', retry: true });
        return Promise.resolve({ status: 'saved', message: 'ok' });
      },
      cancel: () => Promise.resolve(),
    },
    quickAdd: calls,
  };
  const given: ProductChoices = choices ?? { ...made, categories: [...made.categories, { id: 'c2', name: 'Bangles', active: true }] };
  const leave = vi.fn();
  clearSaved();
  const view = render(
    <QuickAdd
      desk={desk}
      choices={given}
      pricing={role === 'catalog_editor' ? null : { rounding: { stepPaise: 100, mode: 'nearest' }, gst: { enabled: false, rateBasisPoints: 0 } }}
      uploadsOn
      code={code}
      leave={leave}
    />,
  );
  return { ...view, calls, order, online, leave, said: savedNow };
}
