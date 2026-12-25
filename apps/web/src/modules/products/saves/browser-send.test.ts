import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserSaves } from './browser';

afterEach(() => vi.unstubAllGlobals());

const request = { person: 'asha', productId: 'p1', field: 'name' as const, base: 'a', value: 'b', token: 't', seenVersion: 1 };
const signal = new AbortController().signal;

describe('sending a field from the browser', () => {
  it('posts JSON to this site and gives back the answer', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ status: 'signed_out' }));
    vi.stubGlobal('fetch', fetch);
    expect(await browserSaves('asha').send(request, { signal, keepalive: true })).toEqual({ status: 'signed_out' });
    expect(fetch).toHaveBeenCalledWith('/api/admin/products/field', expect.objectContaining({
      method: 'POST', body: JSON.stringify(request), signal, keepalive: true, headers: { 'content-type': 'application/json' },
    }));
  });

  it('does not ask for keepalive past the browser’s limit', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ status: 'signed_out' }));
    vi.stubGlobal('fetch', fetch);
    await browserSaves('asha').send({ ...request, value: 'क'.repeat(25_000) }, { signal, keepalive: true });
    expect(fetch.mock.calls[0]![1]).toMatchObject({ keepalive: false });
  });

  it('counts a failure as no answer, and a body too large as refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(new Response(null, { status: 413 })));
    await expect(browserSaves('asha').send(request, { signal, keepalive: false })).rejects.toThrow();
    expect(await browserSaves('asha').send(request, { signal, keepalive: false })).toMatchObject({ status: 'refused' });
  });
});
