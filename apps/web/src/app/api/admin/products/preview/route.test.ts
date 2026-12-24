// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const gate = vi.hoisted(() => vi.fn());
const read = vi.hoisted(() => vi.fn());
vi.mock('../../../../../server/admin/open-admin', () => ({ openAdminSave: gate }));
vi.mock('../../../../../server/admin/preview', () => ({ getPreviewPage: read }));

const viewer = { id: 'u1', role: 'manager' };
const ask = () => GET(new Request('https://shop.test/api/admin/products/preview?id=abc'));
const facts = { state: 'draft', customersSee: false, missing: ['photo'], blockers: [], hasWaiting: true, samplesLeftOut: false };

beforeEach(() => {
  gate.mockReset().mockResolvedValue({ allowed: true, viewer });
  read.mockReset().mockResolvedValue({ ok: true, ...facts, product: { name: 'Kada' }, related: [], practice: false });
});

describe('what the preview’s band asks on coming back', () => {
  it('answers with the band’s facts and nothing else about the product, never kept', async () => {
    const answer = await ask();
    expect(gate).toHaveBeenCalledWith('products.view');
    expect(read).toHaveBeenCalledWith(viewer, 'abc', { waiting: false });
    expect(await answer.json()).toEqual({ status: 'ok', facts });
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
  });

  it('says signed out instead of redirecting, and reads nothing', async () => {
    gate.mockResolvedValue({ allowed: false, answer: { status: 'signed_out' } });
    expect(await (await ask()).json()).toEqual({ status: 'signed_out' });
    expect(read).not.toHaveBeenCalled();
  });

  it('says when the role does not allow it, or the product is gone', async () => {
    gate.mockResolvedValue({ allowed: false, answer: { status: 'refused', message: 'no' } });
    expect(await (await ask()).json()).toEqual({ status: 'forbidden' });
    gate.mockResolvedValue({ allowed: true, viewer });
    read.mockResolvedValue({ ok: false, reason: 'not_found', message: 'gone' });
    expect(await (await ask()).json()).toEqual({ status: 'not_found' });
  });

  it('answers 503 when the read fails', async () => {
    read.mockRejectedValue(new Error('down'));
    expect((await ask()).status).toBe(503);
  });
});
