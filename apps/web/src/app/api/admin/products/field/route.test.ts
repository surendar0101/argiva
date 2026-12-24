// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as route from './route';

const gate = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => vi.fn());
vi.mock('../../../../../server/admin/open-admin', () => ({ openAdminSave: gate }));
vi.mock('../../../../../server/admin/product-fields', () => ({ saveProductField: save }));
vi.mock('../../../../../server/auth/auth', () => ({ getAuth: () => ({ api: { getSession: session } }) }));
vi.mock('@argiva/config', () => ({ getConfig: () => ({ baseUrl: 'https://shop.test/' }) }));

const viewer = { id: 'asha', name: 'Asha', email: 'asha', role: 'owner' };
const input = { person: 'asha', productId: 'p1', field: 'name', base: 'a', value: 'b', token: 't', seenVersion: 1 };
const headers = { origin: 'https://shop.test', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };

function post(body: unknown = input, over: Record<string, string | undefined> = {}) {
  const sent = new Headers();
  for (const [name, value] of Object.entries({ ...headers, ...over })) if (value !== undefined) sent.set(name, value);
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return route.POST(new Request('https://shop.test/api/admin/products/field', { method: 'POST', headers: sent, body: text }));
}

beforeEach(() => {
  vi.resetAllMocks();
  gate.mockResolvedValue({ allowed: true, viewer });
  save.mockResolvedValue({ status: 'saved', version: 2 });
  session.mockResolvedValue(null);
});

describe('the field save address', () => {
  it('saves what a signed-in person sends, without the extra words, and is never cached', async () => {
    const answer = await post({ ...input, extra: 'x' });
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    expect(await answer.json()).toEqual({ status: 'saved', version: 2 });
    expect(gate).toHaveBeenCalledWith('products.edit');
    expect(save).toHaveBeenCalledWith(viewer, input);
  });

  it('takes a save from an older iPhone, which sends the Origin but not Sec-Fetch-Site', async () => {
    expect((await post(input, { 'sec-fetch-site': undefined })).status).toBe(200);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('answers only POST', () => {
    expect(Object.keys(route).filter((name) => /^[A-Z]+$/.test(name))).toEqual(['POST']);
  });

  it.each([
    ['no Origin', { origin: undefined }, 403],
    ['another site', { origin: 'https://evil.test' }, 403],
    ['a look-alike', { origin: 'https://shop.test.evil.test' }, 403],
    ['the word null', { origin: 'null' }, 403],
    ['no Sec-Fetch-Site and no Origin', { 'sec-fetch-site': undefined, origin: undefined }, 403],
    ['a sister address', { 'sec-fetch-site': 'same-site' }, 403],
    ['a form', { 'content-type': 'application/x-www-form-urlencoded' }, 415],
    ['plain text', { 'content-type': 'text/plain' }, 415],
    ['a look-alike type', { 'content-type': 'application/jsonp' }, 415],
    ['no type', { 'content-type': undefined }, 415],
  ])('refuses %s before reading who is asking', async (_name, over, status) => {
    const answer = await post(input, over);
    expect(answer.status).toBe(status);
    expect(await answer.text()).toBe('');
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    expect(gate).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a large body, and one that is not what a save sends', async () => {
    expect((await post({ ...input, value: 'x'.repeat(70_000) })).status).toBe(413);
    for (const body of ['{', 'null', '[]', JSON.stringify({ ...input, person: undefined })]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(save).not.toHaveBeenCalled();
  });

  it.each([{ status: 'signed_out' }, { status: 'refused', message: 'No.' }])(
    'passes on what the guard answers to the person themselves: %o',
    async (refusal) => {
      gate.mockResolvedValue({ allowed: false, answer: refusal });
      session.mockResolvedValue({ user: { id: 'asha' } });
      expect(await (await post()).json()).toEqual(refusal);
      expect(save).not.toHaveBeenCalled();
    },
  );

  it.each(['signed_out', 'refused'])(
    'says only that it is someone else, whatever their role, where the guard would answer %s',
    async (status) => {
      gate.mockResolvedValue({ allowed: false, answer: { status, message: 'Your role does not allow this.' } });
      session.mockResolvedValue({ user: { id: 'ravi' } });
      expect(await (await post()).json()).toEqual({ status: 'other_person' });
      expect(save).not.toHaveBeenCalled();
    },
  );

  it('says nothing of what went wrong', async () => {
    save.mockRejectedValue(new Error('secret detail'));
    const answer = await post();
    expect(answer.status).toBe(503);
    expect(await answer.text()).toBe('');
  });
});
