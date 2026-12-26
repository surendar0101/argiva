// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { publishPricesAction } from './actions';

const m = vi.hoisted(() => ({ openAdminAction: vi.fn(), publishPrices: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminAction: m.openAdminAction }));
vi.mock('../../../../server/admin/price-review', () => ({ publishPrices: m.publishPrices }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const row = (over: Record<string, unknown> = {}) => ({
  target: { type: 'size', id: 'a'.repeat(8) },
  expectedVersion: 2,
  expectedFinalPaise: 120000,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
});

describe('publishPricesAction', () => {
  it('asks the guard for the price permission and does nothing for a role without it', async () => {
    m.openAdminAction.mockResolvedValue({ allowed: false, message: 'Your role does not allow this.' });
    expect(await publishPricesAction([row()])).toEqual({ status: 'error', message: 'Your role does not allow this.' });
    expect(m.openAdminAction).toHaveBeenCalledWith('products.price');
    expect(m.publishPrices).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing', undefined],
    ['text', 'rows'],
    ['an object', { 0: row() }],
    ['no rows', []],
    ['too many rows', Array.from({ length: 201 }, () => row())],
    ['a row that is not an object', [null]],
  ])('refuses %s without asking the service', async (_name, input) => {
    expect(await publishPricesAction(input)).toMatchObject({ status: 'error', reload: true });
    expect(m.publishPrices).not.toHaveBeenCalled();
  });

  it('sends only the four things the person may decide, whatever else arrives', async () => {
    m.publishPrices.mockResolvedValue({ ok: true, mode: 'applied', done: 1, skipped: [] });
    await publishPricesAction([
      row({ typedPricePaise: 5000, finalPaise: 1, role: 'owner', beforeGstPaise: 1 }),
      row({ target: { type: 'piece', id: 'b'.repeat(8), extra: 1 } }),
    ]);
    expect(m.publishPrices).toHaveBeenCalledWith(viewer, { token: expect.stringMatching(/^[0-9a-f-]{36}$/) as string, rows: [
      { target: { type: 'size', id: 'a'.repeat(8) }, expectedVersion: 2, expectedFinalPaise: 120000, typedPricePaise: 5000 },
      { target: { type: 'piece', id: 'b'.repeat(8) }, expectedVersion: 2, expectedFinalPaise: 120000 },
    ] });
  });

  it('says how many were saved, redraws, and names each one left out', async () => {
    m.publishPrices.mockResolvedValue({
      ok: true,
      mode: 'applied',
      done: 2,
      skipped: [{ target: { type: 'size', id: 'x' }, name: 'Kada, Size 12', message: 'This price changed while you were looking. Review it again.' }],
    });
    expect(await publishPricesAction([row()])).toEqual({
      status: 'done',
      mode: 'applied',
      done: 2,
      skipped: [{ name: 'Kada, Size 12', message: 'This price changed while you were looking. Review it again.' }],
      message: 'Saved 2 prices. They apply now. 1 was left as it was.',
    });
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('says a Manager’s prices were sent for approval', async () => {
    m.publishPrices.mockResolvedValue({ ok: true, mode: 'requested', done: 1, skipped: [] });
    expect(await publishPricesAction([row()])).toMatchObject({
      status: 'done',
      mode: 'requested',
      message: 'Sent 1 price for approval. Nothing changes until the Owner approves it.',
    });
  });

  it('says so when nothing was saved', async () => {
    m.publishPrices.mockResolvedValue({
      ok: true,
      mode: 'applied',
      done: 0,
      skipped: [{ target: { type: 'size', id: 'x' }, name: 'Kada', message: 'm' }, { target: { type: 'size', id: 'y' }, name: 'Ring', message: 'm' }],
    });
    expect(await publishPricesAction([row()])).toMatchObject({ message: 'No prices were saved. 2 were left as they were.' });
  });

  it('shows a refusal in plain words, with a reload where the screen is out of step', async () => {
    m.publishPrices.mockResolvedValue({ ok: false, reason: 'forbidden', message: 'Your role does not allow this.' });
    expect(await publishPricesAction([row()])).toEqual({ status: 'error', message: 'Your role does not allow this.' });
    m.publishPrices.mockResolvedValue({ ok: false, reason: 'invalid_details', message: 'Plain words.' });
    expect(await publishPricesAction([row()])).toEqual({ status: 'error', message: 'Plain words.', reload: true });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});
