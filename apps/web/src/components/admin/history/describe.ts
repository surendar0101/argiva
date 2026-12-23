/**
 * An audit entry in plain English: one sentence, and the old and new values as labelled rows.
 *
 * What the audit stored is read defensively. Some details are numbers or words; some are JSON text
 * (`from`, `to`); a row written by an older or newer version may hold anything. Nothing here
 * throws, and nothing prints raw JSON, an address or an id that has a name.
 */
import type { ChargeLine } from '@argiva/pricing';
import { describeValue } from '../../../lib/change-view';
import { FINISH_LABELS, PURITY_LABELS, ROUNDING_MODE_LABELS } from '../../../lib/pricing-labels';
import { formatIsoDate, offerSummary } from '../../../lib/offer-text';
import { PIECE_STATE_LABELS } from '../../../lib/product-labels';
import { formatPercent, formatRupees, weightText } from '../../../lib/rupees';
import type { AuditAction } from '../../../server/admin/audit';
import type { HistoryEntry } from '../../../server/admin/history';
import { ROLE_LABELS } from '../roles';

export interface HistoryChange {
  label: string;
  /** Null when there was nothing before, or the value cannot be shown. */
  from: string | null;
  to: string | null;
}

export interface Described {
  sentence: string;
  changes: HistoryChange[];
}

type Details = Record<string, unknown>;
interface Context {
  entry: HistoryEntry;
  d: Details;
  /** Who acted: their name, or "Someone". */
  who: string;
  /** What the entry is about, by name, or by id when no name is known. */
  target: string;
}
type Describer = (context: Context) => Described;

const MAX_TEXT = 300;
const MAX_ROWS = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isObject = (value: unknown): value is Details => typeof value === 'object' && value !== null && !Array.isArray(value);
const clip = (value: string) => (value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value);
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? clip(value.trim()) : null);
const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isSafeInteger(value) ? value : null);
const id = (value: unknown): string | null => (typeof value === 'string' && UUID.test(value) ? value : null);
const rupees = (value: unknown): string | null => {
  const paise = whole(value);
  return paise === null ? null : formatRupees(paise);
};
const grams = (value: unknown): string => {
  const centigrams = whole(value);
  return centigrams === null ? 'No weight' : `${weightText(centigrams)} g`;
};

function parse(value: unknown): unknown {
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}
const parseObject = (value: unknown): Details | null => {
  const parsed = parse(value);
  return isObject(parsed) ? parsed : null;
};

const possessive = (name: string) => `${name}’s`;
const labelled = <K extends string>(labels: Record<K, string>, value: unknown): string | null =>
  typeof value === 'string' && Object.hasOwn(labels, value) ? labels[value as K] : text(value);
/** An authenticator reset has replaced the password too since December 2026; older entries did not. */
const resetParts = (c: Context) => (c.d.withTemporary === true ? 'the authenticator app and password' : 'the authenticator app');
const roleLabel = (value: unknown) => labelled(ROLE_LABELS, value);

const row = (label: string, from: string | null, to: string | null): HistoryChange => ({ label, from, to });
/** A row only when the two differ. */
const changed = (label: string, from: string | null, to: string | null): HistoryChange[] => (from === to ? [] : [row(label, from, to)]);

// ---- Stored values (the `from` and `to` JSON text) ----------------------------------------

const KEY_LABELS: Record<string, string> = {
  ratePaisePerGram: 'Silver rate per gram',
  purityVerified: 'Purity checked',
  active: 'Status',
  lines: 'Charges',
  roundingStepPaise: 'Rounding step',
  roundingMode: 'Rounding',
  gstEnabled: 'GST charged',
  gstRateBasisPoints: 'GST rate',
  gstNumber: 'GST number',
  whatsappEnabled: 'Shown in the shop',
  whatsappNumber: 'WhatsApp number',
  lineOverrides: 'Charge changes',
  careInstructions: 'Care instructions',
  returnEligibility: 'Returns',
  shippingWeightCentigrams: 'Shipping weight',
  searchTitle: 'Search title',
  searchDescription: 'Search description',
  soldAsPair: 'Sold as a pair',
  lowStockLimit: 'Low-stock limit',
  categoryId: 'Category',
  silverCategoryId: 'Silver category',
  sizeListId: 'Size list',
  occasionIds: 'Occasions',
  styleIds: 'Styles',
  shownFields: 'Details shown to shoppers',
  retired: 'Status',
};

/** `makingChargePaise` becomes "Making charge". */
function humanize(key: string): string {
  const words = key
    .replace(/(Paise|BasisPoints|Centigrams|Ids?)$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_.]+/g, ' ')
    .trim()
    .toLowerCase();
  return words ? words[0]!.toUpperCase() + words.slice(1) : 'Value';
}

const ENUM_LABELS: Record<string, Record<string, string>> = {
  purity: PURITY_LABELS,
  finish: FINISH_LABELS,
  roundingMode: ROUNDING_MODE_LABELS,
  role: ROLE_LABELS,
  state: PIECE_STATE_LABELS,
};

function lineText(item: unknown): string | null {
  if (!isObject(item) || !text(item.name)) return null;
  const { basis, value } = item;
  if ((basis === 'fixed' || basis === 'per_gram' || basis === 'percent') && whole(value) !== null) {
    try {
      return `${String(item.name)}: ${describeValue(item as unknown as ChargeLine)}`;
    } catch {
      return String(item.name);
    }
  }
  return String(item.name);
}

/** A stored value as people read it, or null when there is nothing to show. */
function showValue(key: string, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') {
    if (key === 'active') return value ? 'Active' : 'Deactivated';
    if (key === 'retired') return value ? 'Retired' : 'In use';
    return value ? 'Yes' : 'No';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    if (/Paise/.test(key)) return rupees(value) ?? String(value);
    if (/BasisPoints$/.test(key) && Number.isSafeInteger(value) && value >= 0) return formatPercent(value);
    if (/Centigrams$/.test(key)) return grams(value);
    return String(value);
  }
  if (typeof value === 'string') {
    if (UUID.test(value)) return null;
    const labels = ENUM_LABELS[key];
    return labels ? labelled(labels, value) : text(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return 'None';
    if (value.every((item) => typeof item === 'string' && UUID.test(item))) return `${value.length} selected`;
    const items = value.map((item) => lineText(item) ?? (typeof item === 'string' || typeof item === 'number' ? String(item) : null));
    return clip(items.filter((item): item is string => item !== null).join('\n')) || 'Changed';
  }
  return null;
}

/** Nested objects are flattened to their last key, to a depth of two. */
function flatten(value: Details, depth = 0, into = new Map<string, unknown>()): Map<string, unknown> {
  for (const [key, inner] of Object.entries(value)) {
    if (isObject(inner) && depth < 2) flatten(inner, depth + 1, into);
    else into.set(key, inner);
  }
  return into;
}

const HIDDEN_KEYS = new Set(['id', 'version', 'priceVersion']);

/** The values that differ between two stored versions, as labelled rows. */
function storedChanges(from: unknown, to: unknown): HistoryChange[] {
  const after = parseObject(to);
  if (!after) return [];
  const before = parseObject(from);
  const was = flatten(before ?? {});
  const now = flatten(after);
  const rows: HistoryChange[] = [];
  for (const key of new Set([...now.keys(), ...was.keys()])) {
    if (HIDDEN_KEYS.has(key)) continue;
    const a = was.get(key);
    const b = now.get(key);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const label = KEY_LABELS[key] ?? humanize(key);
    const shownFrom = showValue(key, a);
    const shownTo = showValue(key, b);
    if (before === null && shownTo === null) continue;
    if (shownFrom === shownTo && shownFrom !== null) continue;
    // A choice that is only an id has no words to show; say that it changed.
    rows.push(shownFrom === null && shownTo === null ? row(label, 'An earlier choice', 'A different choice') : row(label, shownFrom, shownTo));
  }
  return rows.slice(0, MAX_ROWS);
}

// ---- Sentences ------------------------------------------------------------------------------

const quoted = (name: string) => `“${name}”`;
const nameFromStored = (entry: HistoryEntry, d: Details): string =>
  text(parseObject(d.to)?.name) ?? text(parseObject(d.from)?.name) ?? entry.names.get(entry.entityId) ?? entry.entityId;
const nameOf = (entry: HistoryEntry, value: unknown): string => {
  const wanted = id(value);
  return wanted ? (entry.names.get(wanted) ?? wanted) : 'a record';
};

const done = (sentence: string, changes: HistoryChange[] = []): Described => ({ sentence, changes });
const plain =
  (words: (c: Context) => string): Describer =>
  (c) =>
    done(`${c.who} ${words(c)}`);

/** The person a sign-in entry is about, when the audit names a known one. */
function knownPerson({ entry }: Context): string | null {
  if (entry.entityType === 'user' && UUID.test(entry.entityId)) return entry.names.get(entry.entityId) ?? entry.actor?.name ?? null;
  return entry.actor?.name ?? null;
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

const TARGETS: Record<string, string> = {
  silver_category: 'silver category',
  charge_template: 'charge template',
  size_price: 'size price',
  piece_price: 'piece price',
  product_offer: 'product offer',
  size_offer: 'size offer',
  piece_offer: 'piece offer',
};
const thing = (d: Details): string | null => (typeof d.targetType === 'string' && Object.hasOwn(TARGETS, d.targetType) ? TARGETS[d.targetType]! : null);

const LIST_KINDS: Record<string, string> = { size_list: 'size list', occasion: 'occasion', occasions: 'occasion', style: 'style', styles: 'style' };

/** Old and new saved price: only the amounts, never how the calculator worked. */
function priceRows(from: unknown, to: unknown): HistoryChange[] {
  const before = isObject(from) ? from : null;
  const after = isObject(to) ? to : null;
  if (!after) return [];
  return [
    ...changed('Final amount', rupees(before?.finalPaise), rupees(after.finalPaise)),
    ...changed('Price before GST', rupees(before?.beforeGstPaise), rupees(after.beforeGstPaise)),
  ].filter((change) => change.from !== null || change.to !== null);
}

/** A stored offer, as JSON text or already read, or null. */
const storedOffer = (value: unknown): Details | null => (isObject(value) ? value : parseObject(value));

/** The value of a stored offer in words, or null when it holds none. */
function offerWords(offer: Details | null): string | null {
  const percentBasisPoints = whole(offer?.percentBasisPoints);
  const priceBeforeGstPaise = whole(offer?.priceBeforeGstPaise);
  if (percentBasisPoints === null && priceBeforeGstPaise === null) return null;
  return offerSummary({
    ...(percentBasisPoints === null ? {} : { percentBasisPoints }),
    ...(priceBeforeGstPaise === null ? {} : { priceBeforeGstPaise }),
    startsOn: null,
    endsOn: null,
  });
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const dateWords = (offer: Details | null, key: 'startsOn' | 'endsOn'): string | null => {
  const value = offer?.[key];
  return typeof value === 'string' && DATE_ONLY.test(value) ? formatIsoDate(value) : null;
};

/** Old and new offer: its value, and its dates when it stays. Only what differs. */
function offerRows(from: Details | null, to: Details | null): HistoryChange[] {
  const was = offerWords(from);
  const now = offerWords(to);
  const rows = was === now ? [] : [row('Offer', was ?? 'No offer', now ?? 'No offer')];
  if (now === null) return rows;
  return [...rows, ...changed('Starts', dateWords(from, 'startsOn'), dateWords(to, 'startsOn')), ...changed('Ends', dateWords(from, 'endsOn'), dateWords(to, 'endsOn'))];
}

/** What a change request is about: the size or piece when it is known, otherwise the product. */
const subject = (c: Context): string => {
  const item = id(c.d.itemId);
  return (item && c.entry.names.get(item)) || c.target;
};

const askedBy = (c: Context) => (id(c.d.requestedBy) ? `, as asked by ${nameOf(c.entry, c.d.requestedBy)}` : '');

const DESCRIBERS: Record<AuditAction, Describer> = {
  'sign_in.password': plain(() => 'signed in with a password.'),
  'sign_in.google': plain(() => 'signed in with Google.'),
  'sign_in.password_failed': (c) => {
    const person = knownPerson(c);
    return done(person ? `A sign-in to ${possessive(person)} account failed.` : 'A sign-in failed.');
  },
  'sign_in.google_refused': (c) => {
    const person = knownPerson(c);
    return done(person ? `A Google sign-in to ${possessive(person)} account was refused.` : 'A Google sign-in was refused.');
  },
  'code.verified': (c) => done(`${c.who} ${c.d.enrolment === true ? 'set up the authenticator app.' : 'entered the code from the authenticator app.'}`),
  'code.failed': (c) => {
    const person = knownPerson(c);
    return done(person ? `A sign-in code for ${possessive(person)} account was refused.` : 'A sign-in code was refused.');
  },
  'password.changed': plain(() => 'changed their password.'),
  'password.change_failed': (c) => {
    const person = knownPerson(c);
    return done(person ? `A password change for ${possessive(person)} account failed.` : 'A password change failed.');
  },

  'staff.added': (c) => {
    const name = text(c.d.name) ?? c.target;
    const role = roleLabel(c.d.role);
    return done(`${c.who} added ${name}${role ? ` as ${article(role)} ${role}` : ''}.`);
  },
  'staff.role_changed': (c) => done(`${c.who} changed the role of ${c.target}.`, changed('Role', roleLabel(c.d.from), roleLabel(c.d.to))),
  'staff.deactivated': plain((c) => `deactivated ${c.target}.`),
  'staff.reactivated': plain((c) => `reactivated ${c.target}.`),
  'staff.password_reset': plain((c) => `reset the password of ${c.target}.`),
  'staff.authenticator_reset': plain((c) => `reset ${resetParts(c)} of ${c.target}.`),
  'owner_command.owner_created': (c) => done(`The owner command created an Owner account for ${c.target}.`),
  'owner_command.password_reset': (c) => done(`The owner command reset the password of ${c.target}.`),
  'owner_command.authenticator_reset': (c) => done(`The owner command reset ${resetParts(c)} of ${c.target}.`),

  'category.saved': (c) =>
    done(
      `${c.who} ${c.d.created === true ? 'added' : 'changed'} the category ${quoted(nameFromStored(c.entry, c.d))}.`,
      storedChanges(c.d.from, c.d.to),
    ),
  'template.saved': (c) =>
    done(
      `${c.who} ${c.d.created === true ? 'added' : 'changed'} the charge template ${quoted(nameFromStored(c.entry, c.d))}.`,
      storedChanges(c.d.from, c.d.to),
    ),
  'settings.saved': (c) => done(`${c.who} changed the price settings.`, storedChanges(c.d.from, c.d.to)),
  'whatsapp.saved': (c) => done(`${c.who} changed the WhatsApp setting.`, storedChanges(c.d.from, c.d.to)),

  'list.saved': (c) =>
    done(
      `${c.who} ${c.d.created === true ? 'added' : 'changed'} the ${LIST_KINDS[c.entry.entityType] ?? 'list'} ${quoted(nameFromStored(c.entry, c.d))}.`,
      storedChanges(c.d.from, c.d.to),
    ),
  'product.saved': (c) =>
    done(
      `${c.who} ${c.d.created === true ? 'added' : 'changed'} the product ${quoted(c.entry.names.get(c.entry.entityId) ?? text(parseObject(c.d.to)?.name) ?? c.entry.entityId)}.`,
      storedChanges(c.d.from, c.d.to),
    ),
  'product.copied': plain((c) => `made a copy of ${id(c.d.copiedFrom) ? nameOf(c.entry, c.d.copiedFrom) : 'a product'} as ${c.target}.`),
  'product.archived': plain((c) => `archived ${c.target}.`),
  // An Undo of Archive records where it put the product; an ordinary restore is always to a draft.
  'product.restored': plain((c) =>
    c.d.state === 'published' ? `put ${c.target} back on the shop, undoing the archive.` : `restored ${c.target} as a draft.`,
  ),
  'product.published': plain((c) => `published ${c.target}.`),
  'product.unpublished': plain((c) => `unpublished ${c.target}.`),

  'stock.sizes_saved': (c) => {
    const rows = sizeRows(c.entry, c.d.from, c.d.to);
    const cleared = parse(c.d.clearedPrices);
    if (Array.isArray(cleared) && cleared.length > 0) rows.push(row('Prices cleared', `${cleared.length} ${cleared.length === 1 ? 'size' : 'sizes'}`, 'None'));
    return done(`${c.who} changed the sizes of ${c.target}.`, rows);
  },
  'stock.quantity_changed': (c) =>
    done(`${c.who} changed the stock of ${c.target}.`, changed('Quantity', whole(c.d.from)?.toString() ?? null, whole(c.d.to)?.toString() ?? null)),
  'stock.pieces_added': (c) => {
    const count = whole(c.d.added);
    const codes = text(c.d.pieces);
    const pieces = count === null ? 'pieces' : `${count} ${count === 1 ? 'piece' : 'pieces'}`;
    return done(`${c.who} added ${pieces} to ${c.target}${codes ? `: ${codes}` : ''}.`);
  },
  'stock.piece_changed': (c) => {
    const rows = [
      ...(c.d.from !== c.d.to ? changed('State', labelled(PIECE_STATE_LABELS, c.d.from), labelled(PIECE_STATE_LABELS, c.d.to)) : []),
      ...(whole(c.d.previousWeightCentigrams) !== null || whole(c.d.weightCentigrams) !== null
        ? changed(
            'Weight',
            whole(c.d.previousWeightCentigrams) === null ? null : grams(c.d.previousWeightCentigrams),
            whole(c.d.weightCentigrams) === null ? null : grams(c.d.weightCentigrams),
          )
        : []),
      ...(rupees(c.d.takenFinalPaise) ? [row('Final amount', null, rupees(c.d.takenFinalPaise))] : []),
    ];
    return done(`${c.who} changed ${c.target}.`, rows);
  },
  'stock.settings_saved': (c) =>
    done(`${c.who} changed the low-stock limit.`, changed('Low-stock limit', whole(c.d.from)?.toString() ?? null, whole(c.d.to)?.toString() ?? null)),

  'photo.added': plain((c) => `added a photo to ${c.target}.`),
  'photo.replaced': plain((c) => `replaced a photo of ${c.target}.`),
  'photo.reordered': plain((c) => `changed the order of the photos of ${c.target}.`),
  'photo.removed': plain((c) => `removed a photo of ${c.target}.`),
  'photo.alt_changed': (c) =>
    done(`${c.who} changed the description of a photo of ${c.target} for screen readers.`, changed('Description for screen readers', text(c.d.from), text(c.d.to))),

  'price.saved': (c) => {
    const asked = id(c.d.requestedBy) ? `, as asked by ${nameOf(c.entry, c.d.requestedBy)}` : '';
    if (id(c.d.fromSize)) {
      return done(
        `${c.who} priced ${c.target} from its size, ${nameOf(c.entry, c.d.fromSize)}.`,
        changed('Final amount', null, rupees(c.d.toFinalPaise)),
      );
    }
    // A piece-rate price is always typed; only a calculator price can be typed over.
    const how =
      parseObject(c.d.input)?.method === 'piece_rate'
        ? 'Typed'
        : typeof c.d.handSet === 'boolean'
          ? c.d.handSet
            ? 'Typed over the calculated price'
            : 'Worked out by the calculator'
          : null;
    const rows = [
      ...changed('Final amount', rupees(c.d.fromFinalPaise), rupees(c.d.toFinalPaise)),
      ...(rupees(c.d.beforeGstPaise) ? [row('Price before GST', null, rupees(c.d.beforeGstPaise))] : []),
      ...(how ? [row('How it was set', null, how)] : []),
    ];
    return done(`${c.who} set the price of ${c.target}${asked}.`, rows);
  },

  'offer.saved': (c) => done(`${c.who} set an offer on ${c.target}${askedBy(c)}.`, offerRows(storedOffer(c.d.from), storedOffer(c.d.to))),
  'offer.removed': (c) => done(`${c.who} removed the offer on ${c.target}${askedBy(c)}.`, offerRows(storedOffer(c.d.from), null)),

  'change_request.created': (c) => {
    const kind = thing(c.d);
    const sentence = `${c.who} asked ${kind ? `to change a ${kind}` : 'for a change'}: ${subject(c)}.`;
    const to = parseObject(c.d.to);
    if (c.d.targetType === 'size_price' || c.d.targetType === 'piece_price') {
      return done(sentence, priceRows(parseObject(c.d.from), isObject(to?.price) ? to.price : null));
    }
    if (c.d.targetType === 'product_offer' || c.d.targetType === 'size_offer' || c.d.targetType === 'piece_offer') {
      return done(sentence, offerRows(storedOffer(c.d.from), storedOffer(to?.offer)));
    }
    return done(sentence, storedChanges(c.d.from, c.d.to));
  },
  'change_request.superseded': (c) => {
    const kind = thing(c.d);
    // `replacedBy` is null when the request was withdrawn, or its size, piece or product went.
    return done(`A waiting ${kind ? `${kind} ` : ''}request, ${subject(c)}, was ${c.d.replacedBy === null ? 'set aside' : 'replaced by a newer one'}.`);
  },
  'change_request.approved': (c) => decided(c, 'approved'),
  'change_request.rejected': (c) => decided(c, 'rejected'),
};

function decided(c: Context, verb: 'approved' | 'rejected'): Described {
  const kind = thing(c.d);
  const from = id(c.d.requestedBy) ? ` from ${nameOf(c.entry, c.d.requestedBy)}` : '';
  const note = text(c.d.note);
  return done(
    `${c.who} ${verb} a ${kind ? `${kind} ` : ''}request${from}: ${subject(c)}.`,
    note ? [row(verb === 'rejected' ? 'Reason' : 'Note', null, note)] : [],
  );
}

/** The sizes before and after, as one row for each size that was added, removed or reweighed. */
function sizeRows(entry: HistoryEntry, from: unknown, to: unknown): HistoryChange[] {
  const read = (value: unknown) => {
    const parsed = parse(value);
    const sizes = new Map<string, { label: string; weight: string }>();
    if (!Array.isArray(parsed)) return sizes;
    for (const item of parsed) {
      if (!isObject(item)) continue;
      const valueId = id(item.sizeValueId);
      const key = valueId ?? 'one';
      const label = valueId ? `Size ${entry.names.get(valueId) ?? valueId}` : 'One size';
      sizes.set(key, { label, weight: grams(item.weightCentigrams) });
    }
    return sizes;
  };
  const before = read(from);
  const after = read(to);
  const rows: HistoryChange[] = [];
  for (const [key, now] of after) {
    const was = before.get(key);
    if (!was) rows.push(row(now.label, null, now.weight));
    else if (was.weight !== now.weight) rows.push(row(`${now.label} weight`, was.weight, now.weight));
  }
  for (const [key, was] of before) if (!after.has(key)) rows.push(row(was.label, was.weight, null));
  return rows.slice(0, MAX_ROWS);
}

/** The sentence and rows for an entry. Never throws: anything unreadable gives a plain fallback. */
export function describeEntry(entry: HistoryEntry): Described {
  const who = entry.actor?.name ?? 'Someone';
  const known = Object.hasOwn(DESCRIBERS, entry.action);
  try {
    const d = isObject(entry.details) ? entry.details : {};
    if (!known) return done(`${who} made a change the history does not describe.`);
    const target = entry.names.get(entry.entityId) ?? entry.entityId;
    return DESCRIBERS[entry.action as AuditAction]({ entry, d, who, target });
  } catch {
    return done(known ? `${who} made a change that could not be read.` : `${who} made a change the history does not describe.`);
  }
}

export { describeEntry as describe };
