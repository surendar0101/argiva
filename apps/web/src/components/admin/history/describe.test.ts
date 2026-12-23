import { describe, expect, it } from 'vitest';
import { ACTION_KIND } from '../../../lib/history-kinds';
import type { HistoryEntry } from '../../../server/admin/history';
import { describeEntry } from './describe';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const SIZE = '22222222-2222-4222-8222-222222222222';
const PIECE = '33333333-3333-4333-8333-333333333333';
const PERSON = '44444444-4444-4444-8444-444444444444';
const REQUEST = '55555555-5555-4555-8555-555555555555';
const VALUE = '66666666-6666-4666-8666-666666666666';

const names = new Map([
  [PRODUCT, 'Silver Kada'],
  [SIZE, 'Silver Kada, size 12'],
  [PIECE, 'piece KADA-3 of Silver Kada'],
  [PERSON, 'Meera'],
  [REQUEST, 'Silver Kada'],
  [VALUE, '12'],
]);

const entry = (action: string, details: Record<string, unknown> = {}, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: 'e1',
  at: new Date('2026-03-10T05:00:00Z'),
  action,
  actor: { id: 'u1', name: 'Priya' },
  entityType: 'product',
  entityId: PRODUCT,
  details,
  names,
  ...extra,
});

describe('every audit action has a sentence', () => {
  it.each(Object.keys(ACTION_KIND))('describes %s with nothing to go on', (action) => {
    const { sentence } = describeEntry(entry(action));
    expect(sentence.length).toBeGreaterThan(5);
    expect(sentence).not.toMatch(/undefined|null|\[object|\{|\}/);
    expect(sentence).not.toContain(action);
  });

  it.each(Object.keys(ACTION_KIND))('describes %s when its details are the wrong types', (action) => {
    const hostile = { from: 3, to: {}, version: 'x', productId: 7, requestedBy: [], note: {}, reason: 4, name: 5, role: {}, created: 'yes' };
    const { sentence, changes } = describeEntry(entry(action, hostile));
    expect(sentence.length).toBeGreaterThan(5);
    expect(sentence).not.toMatch(/undefined|\[object/);
    for (const change of changes) expect(`${change.label}${change.from}${change.to}`).not.toMatch(/undefined|\[object/);
  });

  it('says where a restored product went', () => {
    expect(describeEntry(entry('product.restored', { previousState: 'archived' })).sentence).toBe('Priya restored Silver Kada as a draft.');
    expect(describeEntry(entry('product.restored', { previousState: 'archived', state: 'draft' })).sentence).toBe('Priya restored Silver Kada as a draft.');
    expect(describeEntry(entry('product.restored', { previousState: 'archived', state: 'published' })).sentence).toBe(
      'Priya put Silver Kada back on the shop, undoing the archive.',
    );
  });

  it('says who did it, naming a person, never an id, when their name is known', () => {
    expect(describeEntry(entry('product.published')).sentence).toBe('Priya published Silver Kada.');
  });

  it('gives an action it does not know a plain sentence', () => {
    expect(describeEntry(entry('something.new'))).toEqual({ sentence: 'Priya made a change the history does not describe.', changes: [] });
  });
});

describe('a missing name', () => {
  it('shows the id instead', () => {
    const missing = '99999999-9999-4999-8999-999999999999';
    const { sentence } = describeEntry(entry('product.archived', {}, { entityId: missing }));
    expect(sentence).toContain(missing);
  });

  it('says "someone" when nobody is named as the actor', () => {
    expect(describeEntry(entry('product.published', {}, { actor: null })).sentence).toBe('Someone published Silver Kada.');
  });
});

describe('never raw JSON', () => {
  it('turns the stored values of a category into labelled rows', () => {
    const from = JSON.stringify({ name: 'Plain', ratePaisePerGram: 10000, purity: '92.5', active: true, lines: [{ id: 'a', name: 'Making', basis: 'per_gram', value: 2000, customerVisible: true }] });
    const to = JSON.stringify({ name: 'Plain', ratePaisePerGram: 12050, purity: '92.5', active: false, lines: [{ id: 'a', name: 'Making', basis: 'per_gram', value: 2500, customerVisible: true }] });
    const { sentence, changes } = describeEntry(entry('category.saved', { created: false, version: 2, from, to }, { entityType: 'silver_category' }));
    expect(sentence).toBe('Priya changed the category “Plain”.');
    expect(changes).toContainEqual({ label: 'Silver rate per gram', from: '₹100', to: '₹120.50' });
    expect(changes).toContainEqual({ label: 'Status', from: 'Active', to: 'Deactivated' });
    const lines = changes.find((change) => change.label === 'Charges');
    expect(lines).toBeDefined();
    expect(lines!.from).not.toBe(lines!.to);
    expect(changes.flatMap((change) => [change.from, change.to]).join(' ')).not.toMatch(/"|\{|\[/);
    expect(changes.map((change) => change.label)).not.toContain('Name');
  });

  it('shows a new item with nothing before it', () => {
    const to = JSON.stringify({ name: 'Oxidised', ratePaisePerGram: 9000, active: true });
    const { sentence, changes } = describeEntry(entry('category.saved', { created: true, version: 1, from: null, to }, { entityType: 'silver_category' }));
    expect(sentence).toBe('Priya added the category “Oxidised”.');
    expect(changes).toContainEqual({ label: 'Silver rate per gram', from: null, to: '₹90' });
  });

  it('survives values that are not JSON, or JSON of the wrong shape', () => {
    for (const to of ['not json', '[1,2', '"text"', '17', 'null', '{"__proto__":{"x":1}}']) {
      const { sentence } = describeEntry(entry('settings.saved', { from: to, to }, { entityType: 'pricing_settings' }));
      expect(sentence).toBe('Priya changed the price settings.');
    }
  });

  it('shows the price settings in words', () => {
    const from = JSON.stringify({ roundingStepPaise: 1000, roundingMode: 'nearest', gstEnabled: false, gstRateBasisPoints: 300, gstNumber: null });
    const to = JSON.stringify({ roundingStepPaise: 5000, roundingMode: 'nearest', gstEnabled: true, gstRateBasisPoints: 300, gstNumber: '33ABC' });
    const { changes } = describeEntry(entry('settings.saved', { from, to }, { entityType: 'pricing_settings' }));
    expect(changes).toEqual([
      { label: 'Rounding step', from: '₹10', to: '₹50' },
      { label: 'GST charged', from: 'No', to: 'Yes' },
      { label: 'GST number', from: null, to: '33ABC' },
    ]);
  });
});

describe('prices', () => {
  it('describes a saved price in rupees', () => {
    const { sentence, changes } = describeEntry(
      entry('price.saved', { fromFinalPaise: 120000, toFinalPaise: 135050, beforeGstPaise: 131118, handSet: true, input: '{"method":"calculator"}', productId: PRODUCT }, { entityType: 'product_size', entityId: SIZE }),
    );
    expect(sentence).toBe('Priya set the price of Silver Kada, size 12.');
    expect(changes).toEqual([
      { label: 'Final amount', from: '₹1,200', to: '₹1,350.50' },
      { label: 'Price before GST', from: null, to: '₹1,311.18' },
      { label: 'How it was set', from: null, to: 'Typed over the calculated price' },
    ]);
  });

  it('names a Manager whose request was approved', () => {
    const { sentence } = describeEntry(
      entry('price.saved', { toFinalPaise: 5000, handSet: false, requestId: REQUEST, requestedBy: PERSON }, { entityType: 'piece', entityId: PIECE }),
    );
    expect(sentence).toBe('Priya set the price of piece KADA-3 of Silver Kada, as asked by Meera.');
  });

  it('describes a piece that took its size’s price', () => {
    const { sentence, changes } = describeEntry(entry('price.saved', { toFinalPaise: 9900, fromSize: SIZE, productId: PRODUCT }, { entityType: 'piece', entityId: PIECE }));
    expect(sentence).toBe('Priya priced piece KADA-3 of Silver Kada from its size, Silver Kada, size 12.');
    expect(changes).toEqual([{ label: 'Final amount', from: null, to: '₹99' }]);
  });

  it('describes change requests', () => {
    const created = describeEntry(
      entry('change_request.created', { targetType: 'size_price', from: JSON.stringify({ finalPaise: 100000 }), to: JSON.stringify({ name: 'Silver Kada', price: { finalPaise: 110000 } }) }, { entityType: 'change_request', entityId: REQUEST }),
    );
    expect(created.sentence).toBe('Priya asked to change a size price: Silver Kada.');
    expect(created.changes).toEqual([{ label: 'Final amount', from: '₹1,000', to: '₹1,100' }]);
    expect(describeEntry(entry('change_request.approved', { targetType: 'size_price', requestedBy: PERSON, note: 'Fine' }, { entityType: 'change_request', entityId: REQUEST })).sentence).toBe(
      'Priya approved a size price request from Meera: Silver Kada.',
    );
    const rejected = describeEntry(entry('change_request.rejected', { targetType: 'charge_template', requestedBy: PERSON, note: 'Too high' }, { entityType: 'change_request', entityId: REQUEST }));
    expect(rejected.sentence).toBe('Priya rejected a charge template request from Meera: Silver Kada.');
    expect(rejected.changes).toEqual([{ label: 'Reason', from: null, to: 'Too high' }]);
    expect(describeEntry(entry('change_request.superseded', { targetType: 'size_price' }, { entityType: 'change_request', entityId: REQUEST })).sentence).toBe(
      'A waiting size price request, Silver Kada, was replaced by a newer one.',
    );
  });
});

describe('change request and price sentences name the item and say how it ended', () => {
  const asSize = { entityType: 'change_request', entityId: REQUEST } as const;

  it('names the size or piece, not only the product', () => {
    expect(describeEntry(entry('change_request.created', { targetType: 'size_price', itemId: SIZE, to: JSON.stringify({ name: 'Silver Kada', price: {} }) }, asSize)).sentence).toBe(
      'Priya asked to change a size price: Silver Kada, size 12.',
    );
    expect(describeEntry(entry('change_request.created', { targetType: 'piece_offer', itemId: PIECE, to: JSON.stringify({ name: 'Silver Kada', offer: null }) }, asSize)).sentence).toBe(
      'Priya asked to change a piece offer: piece KADA-3 of Silver Kada.',
    );
    expect(describeEntry(entry('change_request.approved', { targetType: 'size_price', itemId: SIZE, requestedBy: PERSON }, asSize)).sentence).toBe(
      'Priya approved a size price request from Meera: Silver Kada, size 12.',
    );
    expect(describeEntry(entry('change_request.rejected', { targetType: 'size_price', itemId: SIZE, requestedBy: PERSON }, asSize)).sentence).toBe(
      'Priya rejected a size price request from Meera: Silver Kada, size 12.',
    );
    expect(describeEntry(entry('change_request.superseded', { targetType: 'size_price', itemId: SIZE, replacedBy: REQUEST }, asSize)).sentence).toBe(
      'A waiting size price request, Silver Kada, size 12, was replaced by a newer one.',
    );
  });

  it('says a request was set aside, not replaced, when no newer one took its place', () => {
    expect(describeEntry(entry('change_request.superseded', { targetType: 'size_price', itemId: SIZE, replacedBy: null }, asSize)).sentence).toBe(
      'A waiting size price request, Silver Kada, size 12, was set aside.',
    );
  });

  it('says a piece-rate price was typed, whatever its hand-set flag', () => {
    const piece = JSON.stringify({ method: 'piece_rate', typedPricePaise: 5000 });
    const { changes } = describeEntry(entry('price.saved', { toFinalPaise: 5000, handSet: false, input: piece }, { entityType: 'piece', entityId: PIECE }));
    expect(changes).toContainEqual({ label: 'How it was set', from: null, to: 'Typed' });
    const calculator = JSON.stringify({ method: 'calculator' });
    expect(
      describeEntry(entry('price.saved', { toFinalPaise: 5000, handSet: false, input: calculator }, { entityType: 'piece', entityId: PIECE })).changes,
    ).toContainEqual({ label: 'How it was set', from: null, to: 'Worked out by the calculator' });
  });
});

describe('offers', () => {
  const offer = (value: Record<string, unknown>) => JSON.stringify({ startsOn: null, endsOn: null, ...value });

  it('describes a new offer with its value and dates', () => {
    const { sentence, changes } = describeEntry(
      entry('offer.saved', { productId: PRODUCT, from: null, to: offer({ priceBeforeGstPaise: 70000, startsOn: '2026-12-20', endsOn: '2026-12-31' }) }, { entityType: 'product_size', entityId: SIZE }),
    );
    expect(sentence).toBe('Priya set an offer on Silver Kada, size 12.');
    expect(changes).toEqual([
      { label: 'Offer', from: 'No offer', to: '₹700 before GST' },
      { label: 'Starts', from: null, to: '20 December 2026' },
      { label: 'Ends', from: null, to: '31 December 2026' },
    ]);
  });

  it('shows the old and new values of a changed offer, and only what differs', () => {
    const { changes } = describeEntry(
      entry('offer.saved', { from: offer({ percentBasisPoints: 1000, endsOn: '2026-12-31' }), to: offer({ percentBasisPoints: 1500, endsOn: '2026-12-31' }) }),
    );
    expect(changes).toEqual([{ label: 'Offer', from: '10% off', to: '15% off' }]);
  });

  it('names a Manager whose request was approved', () => {
    const { sentence } = describeEntry(entry('offer.saved', { to: offer({ priceBeforeGstPaise: 5000 }), requestId: REQUEST, requestedBy: PERSON }, { entityType: 'piece', entityId: PIECE }));
    expect(sentence).toBe('Priya set an offer on piece KADA-3 of Silver Kada, as asked by Meera.');
  });

  it('describes a removed offer', () => {
    const { sentence, changes } = describeEntry(entry('offer.removed', { from: offer({ percentBasisPoints: 1250 }), to: null }));
    expect(sentence).toBe('Priya removed the offer on Silver Kada.');
    expect(changes).toEqual([{ label: 'Offer', from: '12.5% off', to: 'No offer' }]);
  });

  it('describes requests for offers', () => {
    const created = describeEntry(
      entry('change_request.created', { targetType: 'size_offer', from: null, to: JSON.stringify({ name: 'Silver Kada', offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: '2026-12-31' } }) }, { entityType: 'change_request', entityId: REQUEST }),
    );
    expect(created.sentence).toBe('Priya asked to change a size offer: Silver Kada.');
    expect(created.changes).toEqual([
      { label: 'Offer', from: 'No offer', to: '₹700 before GST' },
      { label: 'Ends', from: null, to: '31 December 2026' },
    ]);
    const removal = describeEntry(
      entry('change_request.created', { targetType: 'product_offer', from: offer({ percentBasisPoints: 1000 }), to: JSON.stringify({ name: 'Silver Kada', offer: null }) }, { entityType: 'change_request', entityId: REQUEST }),
    );
    expect(removal.changes).toEqual([{ label: 'Offer', from: '10% off', to: 'No offer' }]);
    expect(describeEntry(entry('change_request.approved', { targetType: 'piece_offer', requestedBy: PERSON }, { entityType: 'change_request', entityId: REQUEST })).sentence).toBe(
      'Priya approved a piece offer request from Meera: Silver Kada.',
    );
  });

  it('keeps going when the stored offer cannot be read', () => {
    const { sentence, changes } = describeEntry(entry('offer.saved', { from: 'not json', to: '{"startsOn": 5}' }));
    expect(sentence).toBe('Priya set an offer on Silver Kada.');
    expect(changes).toEqual([]);
  });
});

describe('stock', () => {
  it('describes a quantity change', () => {
    const { sentence, changes } = describeEntry(entry('stock.quantity_changed', { from: 5, to: 3 }, { entityType: 'product_size', entityId: SIZE }));
    expect(sentence).toBe('Priya changed the stock of Silver Kada, size 12.');
    expect(changes).toEqual([{ label: 'Quantity', from: '5', to: '3' }]);
  });

  it('describes the sizes of a product', () => {
    const from = JSON.stringify([{ sizeValueId: VALUE, weightCentigrams: 1000 }]);
    const to = JSON.stringify([{ sizeValueId: VALUE, weightCentigrams: 1250 }, { sizeValueId: null, weightCentigrams: null }]);
    const { changes } = describeEntry(entry('stock.sizes_saved', { from, to, removedSizes: 0, clearedPrices: '[]' }));
    expect(changes).toEqual([
      { label: 'Size 12 weight', from: '10 g', to: '12.5 g' },
      { label: 'One size', from: null, to: 'No weight' },
    ]);
  });

  it('describes a piece moving', () => {
    const { sentence, changes } = describeEntry(entry('stock.piece_changed', { from: 'available', to: 'sold', productId: PRODUCT }, { entityType: 'piece', entityId: PIECE }));
    expect(sentence).toBe('Priya changed piece KADA-3 of Silver Kada.');
    expect(changes).toEqual([{ label: 'State', from: 'Available', to: 'Sold' }]);
  });

  it('describes pieces added and the low-stock limit', () => {
    expect(describeEntry(entry('stock.pieces_added', { added: 2, pieces: 'KADA-3, KADA-4' })).sentence).toBe('Priya added 2 pieces to Silver Kada: KADA-3, KADA-4.');
    const limit = describeEntry(entry('stock.settings_saved', { from: null, to: 3 }, { entityType: 'stock_settings', entityId: '1' }));
    expect(limit.sentence).toBe('Priya changed the low-stock limit.');
    expect(limit.changes).toEqual([{ label: 'Low-stock limit', from: null, to: '3' }]);
  });
});

describe('products', () => {
  it('describes a saved product without showing ids', () => {
    const from = JSON.stringify({ name: 'Kada', description: 'Old', categoryId: PRODUCT, occasionIds: [PERSON] });
    const to = JSON.stringify({ name: 'Kada', description: 'New', categoryId: SIZE, occasionIds: [PERSON, SIZE] });
    const { changes } = describeEntry(entry('product.saved', { created: false, from, to }));
    expect(changes).toContainEqual({ label: 'Description', from: 'Old', to: 'New' });
    expect(JSON.stringify(changes)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it('describes copies, archiving and photos', () => {
    expect(describeEntry(entry('product.copied', { copiedFrom: PERSON })).sentence).toBe('Priya made a copy of Meera as Silver Kada.');
    expect(describeEntry(entry('product.restored')).sentence).toBe('Priya restored Silver Kada as a draft.');
    expect(describeEntry(entry('photo.removed', { position: 2 })).sentence).toBe('Priya removed a photo of Silver Kada.');
    const alt = describeEntry(entry('photo.alt_changed', { from: 'Old text', to: 'New text' }));
    expect(alt.changes).toEqual([{ label: 'Description for screen readers', from: 'Old text', to: 'New text' }]);
  });
});

describe('staff and sign-in', () => {
  it('describes staff changes', () => {
    expect(describeEntry(entry('staff.role_changed', { from: 'manager', to: 'catalog_editor' }, { entityType: 'user', entityId: PERSON })))
      .toEqual({ sentence: 'Priya changed the role of Meera.', changes: [{ label: 'Role', from: 'Manager', to: 'Catalog Editor' }] });
    expect(describeEntry(entry('staff.added', { name: 'Nila', email: 'nila@example.test', role: 'manager' }, { entityType: 'user', entityId: PERSON })).sentence).toBe(
      'Priya added Nila as a Manager.',
    );
    expect(describeEntry(entry('staff.deactivated', {}, { entityType: 'user', entityId: PERSON })).sentence).toBe('Priya deactivated Meera.');
  });

  it('describes the owner command, which has nobody signed in', () => {
    expect(describeEntry(entry('owner_command.password_reset', { via: 'owner_command' }, { actor: null, entityType: 'user', entityId: PERSON })).sentence).toBe(
      'The owner command reset the password of Meera.',
    );
  });

  it('says only that a sign-in failed, and for whom if they are known', () => {
    const typed = { reason: 'wrong_password', email: 'typed-by-someone@example.test', password: 'hunter2' };
    const known = describeEntry(entry('sign_in.password_failed', typed, { actor: null, entityType: 'user', entityId: PERSON }));
    expect(known).toEqual({ sentence: 'A sign-in to Meera’s account failed.', changes: [] });
    const unknown = describeEntry(entry('sign_in.password_failed', typed, { actor: null, entityType: 'user', entityId: 'unknown' }));
    expect(unknown).toEqual({ sentence: 'A sign-in failed.', changes: [] });
    for (const action of ['sign_in.google_refused', 'code.failed', 'password.change_failed']) {
      const failed = describeEntry(entry(action, typed, { actor: null, entityType: 'user', entityId: 'unknown' }));
      expect(JSON.stringify(failed)).not.toMatch(/example\.test|hunter2|wrong_password/);
      expect(failed.changes).toEqual([]);
    }
  });

  it('says when an authenticator reset also replaced the password', () => {
    const reset = (action: 'staff.authenticator_reset' | 'owner_command.authenticator_reset', details: Record<string, boolean>) =>
      describeEntry(entry(action, details, { entityType: 'user' })).sentence;
    for (const action of ['staff.authenticator_reset', 'owner_command.authenticator_reset'] as const) {
      expect(reset(action, { withTemporary: true })).toContain('reset the authenticator app and password of ');
      expect(reset(action, {})).toContain('reset the authenticator app of ');
    }
  });

  it('describes sign-ins and password changes', () => {
    expect(describeEntry(entry('sign_in.password', {}, { entityType: 'user' })).sentence).toBe('Priya signed in with a password.');
    expect(describeEntry(entry('sign_in.google', {}, { entityType: 'user' })).sentence).toBe('Priya signed in with Google.');
    expect(describeEntry(entry('code.verified', { method: 'totp', enrolment: true }, { entityType: 'user' })).sentence).toBe('Priya set up the authenticator app.');
    expect(describeEntry(entry('password.changed', {}, { entityType: 'user' })).sentence).toBe('Priya changed their password.');
  });
});
