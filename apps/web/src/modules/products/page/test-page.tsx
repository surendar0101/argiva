/** The product page with a made-up server, clock and device, for the component tests. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { fakeIndexedDb } from '../../../../test/fake-indexed-db';
import { choices, product as view } from '../../../components/admin/products/fixtures';
import { fieldValues } from '../../../server/admin/product-fields';
import type { ProductView } from '../../../server/admin/product-reads';
import type { ProductDesk } from '../desk';
import { createKeptStore, type KeptChange } from '../saves/kept-store';
import { fakeServer, madeUpClock, saved, signal } from '../saves/test-kit';
import { toPageProduct } from './page-product';
import { ProductPage } from './product-page';

export type Role = 'owner' | 'manager' | 'catalog_editor';

export const WEDDING = '00000000-0000-4000-8000-000000000001';
export const UNLOADED = '00000000-0000-4000-8000-0000000000ff';
export const loaded = { ...choices, occasions: [{ id: WEDDING, name: 'Wedding', retired: false }] };

export interface Given {
  role?: Role;
  over?: Partial<ProductView>;
  piece?: string;
  suggested?: Record<string, number>;
  uploadsOn?: boolean;
  /** A change already kept on the device when the page opens. */
  kept?: KeptChange;
  /** A browser that keeps nothing on the device. */
  noDevice?: boolean;
  /** Why the server would refuse to put it on sale, besides what is missing. */
  blockers?: Parameters<typeof toPageProduct>[2];
}

export function setup({ role = 'owner', over = {}, piece, kept, suggested, noDevice, uploadsOn = true, blockers }: Given = {}) {
  const clock = madeUpClock();
  const db = fakeIndexedDb();
  if (kept) void createKeptStore({ factory: db.factory, person: 'u1' }).put(kept);
  const online = signal(true);
  const identity = signal<string | null>('u1');
  const server = fakeServer();
  const act_ = vi.fn<ProductDesk['saveWeight']>(() => Promise.resolve({ status: 'saved', message: 'ok' }));
  const saveSetup = vi.fn<ProductDesk['saveSetup']>(() => Promise.resolve({ status: 'saved', version: 9 }));
  const saveTable = vi.fn<ProductDesk['saveTable']>((input) =>
    Promise.resolve({ ok: true, version: 2, rows: input.rows.map((row) => ({ sizeValueId: row.sizeValueId, ok: true })) }),
  );
  const mayStillSave = vi.fn<ProductDesk['mayStillSave']>(() => Promise.resolve(null));
  const savePrice = vi.fn<ProductDesk['savePrice']>(() => Promise.resolve({ status: 'saved', message: 'ok' }));
  const addPieces = vi.fn<ProductDesk['addPieces']>(() => Promise.resolve({ status: 'saved', message: 'Added 2 pieces.' }));
  const saved_ = () => Promise.resolve({ status: 'saved', message: 'ok' } as const);
  const photos = {
    request: vi.fn<ProductDesk['photos']['request']>(() => Promise.resolve({ status: 'ready', uploadId: 'up1', url: '/test-storage/x', headers: {} })),
    finish: vi.fn<ProductDesk['photos']['finish']>(saved_),
    cancel: vi.fn<ProductDesk['photos']['cancel']>(() => Promise.resolve()),
    reorder: vi.fn<ProductDesk['photos']['reorder']>(saved_),
    remove: vi.fn<ProductDesk['photos']['remove']>(saved_),
    saveAlt: vi.fn<ProductDesk['photos']['saveAlt']>(saved_),
    pause: () => Promise.resolve(),
  };
  let tokens = 0;
  const desk: ProductDesk = {
    space: 'real',
    role,
    person: 'u1',
    saves: () => ({
      person: 'u1',
      send: server.send,
      store: createKeptStore({ factory: noDevice ? null : db.factory, person: 'u1' }),
      now: clock.now,
      wait: clock.wait,
      token: () => `t${(tokens += 1)}`,
      online,
      identity,
      locks: undefined,
    }),
    saveField: server.send,
    previewHref: (id) => `/preview-of/${id}`,
    saveSetup,
    saveTable,
    mayStillSave,
    saveWeight: act_,
    addPieces,
    movePiece: act_,
    savePrice,
    saveOffer: act_,
    publish: act_,
    unpublish: act_,
    archive: act_,
    restore: act_,
    undoArchive: act_,
    copy: act_,
    photos,
  };
  const full = { ...view, ...over };
  const page = (next: ProductView = full) => (
    <ProductPage
      desk={desk}
      product={toPageProduct(next, role, blockers)}
      values={fieldValues(next)}
      choices={loaded}
      openedPiece={piece}
      suggested={suggested}
      uploadsOn={uploadsOn}
    />
  );
  const drawn = render(page());
  const settle = () => act(() => clock.settle());
  return {
    ...drawn,
    desk,
    clock,
    online,
    identity,
    server,
    photos,
    saveSetup,
    act: act_,
    saveTable,
    mayStillSave,
    savePrice,
    addPieces,
    settle,
    advance: (ms: number) => act(() => clock.advance(ms)),
    answer: (given = saved(3)) =>
      act(async () => {
        server.answer(given);
        await clock.settle();
      }),
    redraw: (next: Partial<ProductView>) => drawn.rerender(page({ ...full, ...next })),
  };
}

/** A field's control. The "?" sheets carry the same names. */
export const control = (label: string) => screen.getByLabelText(label, { selector: 'input, select, textarea' });
export const type = (label: string, value: string) => fireEvent.change(control(label), { target: { value } });
export const blur = (label: string) => fireEvent.blur(control(label));
/** The header's words. Buttons elsewhere on the page answer through status lines of their own. */
export const status = () => screen.getByTestId('save-status');
export const openMore = () => fireEvent.click(screen.getByText('More details', { selector: 'summary h2' }));
