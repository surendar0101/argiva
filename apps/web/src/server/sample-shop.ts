import { ConfigError, loadConfig, type AppConfig, type AppEnv } from '@argiva/config';
import {
  catalogOffers,
  catalogPhotoUploads,
  catalogPhotos,
  catalogPieces,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  catalogProductStyles,
  categories,
  changeRequests,
  getDb,
  sizeLists,
  sizeValues,
  users,
} from '@argiva/db';
import { savedPriceFrom, type PurityGrade } from '@argiva/domain';
import { and, asc, eq, inArray, like, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { variantWidths } from '../lib/photo-files';
import { processPhoto, type ProcessedPhoto } from './photos/process';
import { describeTarget, targetIsPlain, userInfoSpills, type ClientTarget } from './admin/owner-command';
import { photoStorage, type PhotoStorage } from './storage';

/**
 * The sample shop (`pnpm sample-shop add [--count 12]` and `pnpm sample-shop remove`): stand-in
 * products for trying the shop on a developer's computer, never on the live site. Every product is
 * coded `SAMPLE-<n>`, published, described as a sample, and shown with a computer drawing whose photo
 * row is marked `sample`. Nothing is claimed about purity, policies or certificates.
 */

export const USAGE = 'Usage: pnpm sample-shop add [--count 12] [--yes] | pnpm sample-shop remove [--yes]';
const MAX_COUNT = 1000;
const CODE_PREFIX = 'SAMPLE-';
const LIST_PREFIX = 'Sample sizes: ';
const PHOTO_DIR = fileURLToPath(new URL('../../scripts/sample-photos/', import.meta.url));

type Database = ReturnType<typeof getDb>;
export interface SampleDeps {
  db: Database;
  storage: PhotoStorage | null;
  appEnv: AppEnv;
}

/** A refusal whose message is safe to print. */
export class SampleShopRefusal extends Error {}

type Drawing = 'anklet' | 'ring' | 'jhumka' | 'pendant' | 'kada' | 'hoops';
type Look = {
  name: string;
  drawing: Drawing;
  category: string;
  tracking: 'count' | 'piece';
  /** The size list's short name and its sizes; none means one size. */
  list: { name: string; labels: string[] } | null;
  /** Whole paise. */
  pricePaise: number;
  weightCentigrams: number;
  purity: PurityGrade;
  quantity: number;
  offerBasisPoints: number | null;
  noun: string;
};

const ANKLET_SIZES = { name: 'anklets', labels: ['9 in', '9.5 in', '10 in', '10.5 in'] };
const RING_SIZES = { name: 'rings', labels: ['10', '12', '14', '16', '18'] };
const KADA_SIZES = { name: 'kadas', labels: ['2.4', '2.6', '2.8'] };
const CHAIN_SIZES = { name: 'chains', labels: ['16 in', '18 in', '20 in'] };

// Names, weights and purity are from the look sheets (sdd/redesign/looks/build.mjs); the rest vary them.
const LOOKS: readonly Look[] = [
  { name: 'Ghungroo anklets, pair', drawing: 'anklet', category: 'anklets', tracking: 'count', list: ANKLET_SIZES, pricePaise: 425000, weightCentigrams: 3850, purity: '92.5', quantity: 6, offerBasisPoints: null, noun: 'anklets' },
  { name: 'Beaded band ring', drawing: 'ring', category: 'rings', tracking: 'count', list: RING_SIZES, pricePaise: 89000, weightCentigrams: 620, purity: '92.5', quantity: 8, offerBasisPoints: null, noun: 'ring' },
  { name: 'Little bell jhumkas', drawing: 'jhumka', category: 'earrings', tracking: 'count', list: null, pricePaise: 165000, weightCentigrams: 1100, purity: '92.5', quantity: 5, offerBasisPoints: null, noun: 'jhumkas' },
  { name: 'Moon pendant', drawing: 'pendant', category: 'chains-and-pendants', tracking: 'piece', list: null, pricePaise: 129000, weightCentigrams: 840, purity: '92.5', quantity: 1, offerBasisPoints: null, noun: 'pendant' },
  { name: 'Twisted kada', drawing: 'kada', category: 'bangles-and-bracelets', tracking: 'count', list: KADA_SIZES, pricePaise: 340000, weightCentigrams: 4200, purity: '80', quantity: 4, offerBasisPoints: 1000, noun: 'kada' },
  { name: 'Rope hoops', drawing: 'hoops', category: 'earrings', tracking: 'count', list: null, pricePaise: 99000, weightCentigrams: 560, purity: '92.5', quantity: 7, offerBasisPoints: null, noun: 'hoops' },
  { name: 'Gift box hoops', drawing: 'hoops', category: 'silver-gifting', tracking: 'count', list: null, pricePaise: 89000, weightCentigrams: 480, purity: '92.5', quantity: 9, offerBasisPoints: null, noun: 'hoops' },
  { name: 'Single bell anklet', drawing: 'anklet', category: 'anklets', tracking: 'piece', list: null, pricePaise: 165000, weightCentigrams: 1900, purity: '92.5', quantity: 1, offerBasisPoints: null, noun: 'anklet' },
  { name: 'Drop pendant on chain', drawing: 'pendant', category: 'chains-and-pendants', tracking: 'count', list: CHAIN_SIZES, pricePaise: 129000, weightCentigrams: 900, purity: '92.5', quantity: 5, offerBasisPoints: null, noun: 'pendant' },
  { name: 'Slim kada', drawing: 'kada', category: 'bangles-and-bracelets', tracking: 'count', list: KADA_SIZES, pricePaise: 340000, weightCentigrams: 3600, purity: '80', quantity: 0, offerBasisPoints: null, noun: 'kada' },
  { name: 'Knot band ring', drawing: 'ring', category: 'rings', tracking: 'count', list: RING_SIZES, pricePaise: 99000, weightCentigrams: 540, purity: '92.5', quantity: 6, offerBasisPoints: null, noun: 'ring' },
  { name: 'Gift jhumkas, small', drawing: 'jhumka', category: 'silver-gifting', tracking: 'count', list: null, pricePaise: 165000, weightCentigrams: 800, purity: '92.5', quantity: 4, offerBasisPoints: null, noun: 'jhumkas' },
];

// Prices cycle through these, in whole paise (890, 990, 1,290, 1,650, 3,400 and 4,250 rupees).
const PRICES = [89000, 99000, 129000, 165000, 340000, 425000];

export interface SampleSpec {
  code: string;
  name: string;
  drawing: Drawing;
  categorySlug: string;
  tracking: 'count' | 'piece';
  list: { name: string; labels: string[] } | null;
  sizes: string[];
  pricePaise: number;
  weightCentigrams: number;
  purity: PurityGrade;
  quantity: number;
  offerBasisPoints: number | null;
  description: string;
  careInstructions: string;
  alt: string;
}

const specAt = (number: number): SampleSpec => {
  const look = LOOKS[(number - 1) % LOOKS.length]!;
  const round = Math.floor((number - 1) / LOOKS.length);
  const name = round === 0 ? look.name : `${look.name} ${round + 1}`;
  // The first twelve keep their own price; later rounds cycle so every price shows up.
  const pricePaise = round === 0 ? look.pricePaise : PRICES[(number - 1) % PRICES.length]!;
  return {
    code: `${CODE_PREFIX}${number}`,
    name,
    drawing: look.drawing,
    categorySlug: look.category,
    tracking: look.tracking,
    list: look.list,
    sizes: look.list?.labels ?? [],
    pricePaise,
    weightCentigrams: look.weightCentigrams,
    purity: look.purity,
    quantity: look.quantity,
    offerBasisPoints: look.offerBasisPoints,
    description: `A sample piece for trying out the shop. This ${look.noun} is not for sale, and the picture is a computer drawing.`,
    careInstructions: 'A sample piece for trying out the shop, so there is nothing to care for. Real pieces will have their own care instructions.',
    alt: `${name}, a computer drawing (sample)`,
  };
};

/** The first `count` samples: `SAMPLE-1` onwards. */
export const samplePlan = (count: number): SampleSpec[] => Array.from({ length: count }, (_, i) => specAt(i + 1));

const refuseIfProduction = (appEnv: AppEnv) => {
  if (appEnv === 'production') {
    throw new SampleShopRefusal('The sample shop is for a developer computer. It is never run on the live site (APP_ENV is production).');
  }
};

const numberOf = (code: string): number | null => {
  const match = /^SAMPLE-([1-9][0-9]*)$/.exec(code);
  return match ? Number(match[1]) : null;
};

/** The drawings, processed once each however many products use them. */
const drawings = new Map<Drawing, Extract<ProcessedPhoto, { ok: true }>>();
async function drawing(name: Drawing) {
  let processed = drawings.get(name);
  if (!processed) {
    const result = await processPhoto(await readFile(`${PHOTO_DIR}${name}.webp`));
    if (!result.ok) throw new SampleShopRefusal(`The sample picture ${name} could not be read.`);
    drawings.set(name, (processed = result));
  }
  return processed;
}

async function sizeListFor(tx: Pick<Database, 'select' | 'insert'>, list: NonNullable<SampleSpec['list']>) {
  const name = `${LIST_PREFIX}${list.name}`;
  const [found] = await tx.select({ id: sizeLists.id }).from(sizeLists).where(eq(sizeLists.name, name));
  if (found) {
    const values = await tx.select({ id: sizeValues.id, label: sizeValues.label }).from(sizeValues).where(eq(sizeValues.listId, found.id)).orderBy(asc(sizeValues.position));
    return { id: found.id, values };
  }
  const [created] = await tx.insert(sizeLists).values({ name }).returning({ id: sizeLists.id });
  const values = await tx
    .insert(sizeValues)
    .values(list.labels.map((label, position) => ({ listId: created!.id, label, position })))
    .returning({ id: sizeValues.id, label: sizeValues.label });
  return { id: created!.id, values };
}

/**
 * Brings the sample shop up to `count` products (`SAMPLE-1` to `SAMPLE-<count>`): missing ones are
 * added, existing ones are left as they are, so running it twice adds none.
 */
export async function addSamples(deps: SampleDeps, count: number): Promise<{ added: number }> {
  refuseIfProduction(deps.appEnv);
  const { db, storage } = deps;
  if (!storage) throw new SampleShopRefusal('Photo storage is off here, so the sample pictures cannot be saved. Check STORAGE_DRIVER and APP_ENV.');
  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'owner'), eq(users.active, true)))
    .orderBy(asc(users.createdAt), asc(users.id))
    .limit(1);
  if (!owner) throw new SampleShopRefusal('There is no active Owner in this database. Create one first with: pnpm owner-account create --email <email> --name <name>');

  const slugs = [...new Set(LOOKS.map((look) => look.category))];
  const found = await db.select({ id: categories.id, slug: categories.slug }).from(categories).where(inArray(categories.slug, slugs));
  const categoryIds = new Map(found.map((row) => [row.slug, row.id]));
  if (slugs.some((slug) => !categoryIds.has(slug))) throw new SampleShopRefusal('The shop categories are missing from this database. Run the database seed first.');

  const have = new Set(
    (await db.select({ code: catalogProducts.code }).from(catalogProducts).where(like(catalogProducts.code, `${CODE_PREFIX}%`)))
      .map((row) => numberOf(row.code))
      .filter((n): n is number => n !== null),
  );
  let added = 0;
  for (let number = 1; number <= count; number += 1) {
    if (have.has(number)) continue;
    await addOne(db, storage, owner.id, categoryIds, specAt(number));
    added += 1;
  }
  return { added };
}

async function addOne(db: Database, storage: PhotoStorage, ownerId: string, categoryIds: Map<string, string>, spec: SampleSpec): Promise<void> {
  const picture = await drawing(spec.drawing);
  const productId = randomUUID();
  const keyPrefix = `photos/${productId}/${randomUUID()}`;
  const written: string[] = [];
  const priced = savedPriceFrom({
    method: 'piece_rate',
    typedPricePaise: spec.pricePaise,
    rounding: { stepPaise: 100, mode: 'nearest' },
    gst: { enabled: false, rateBasisPoints: 300 },
  });
  if (!priced.ok) throw new SampleShopRefusal('A sample price could not be worked out.');
  const price = {
    priceBeforeGstPaise: priced.price.beforeGstPaise,
    priceFinalPaise: priced.price.finalPaise,
    priceHandSet: priced.price.handSet,
    priceInput: priced.price.input,
    pricedBy: ownerId,
    pricedAt: new Date(),
  };
  try {
    for (const variant of picture.variants) {
      const key = `${keyPrefix}/${variant.width}.webp`;
      await storage.write(key, variant.body, 'image/webp');
      written.push(key);
    }
    await db.transaction(async (tx) => {
      const list = spec.list ? await sizeListFor(tx, spec.list) : null;
      await tx.insert(catalogProducts).values({
        id: productId,
        code: spec.code,
        name: spec.name,
        categoryId: categoryIds.get(spec.categorySlug)!,
        state: 'published',
        tracking: spec.tracking,
        method: 'piece_rate',
        purity: spec.purity,
        purityVerified: false,
        finish: 'plain',
        sizeListId: list?.id ?? null,
        description: spec.description,
        careInstructions: spec.careInstructions,
        shownFields: { weight: true, perPair: false, breakdownLineIds: [] },
        publishedAt: new Date(),
        publishedBy: ownerId,
      });
      const sizeRows = await tx
        .insert(catalogProductSizes)
        .values(
          (list?.values ?? [{ id: null }]).map((value) => ({
            productId,
            sizeValueId: value.id,
            quantity: spec.tracking === 'count' ? spec.quantity : 0,
            weightCentigrams: spec.weightCentigrams,
            ...(spec.tracking === 'count' ? price : {}),
          })),
        )
        .returning({ id: catalogProductSizes.id });
      if (spec.tracking === 'piece') {
        await tx.insert(catalogPieces).values({
          productId,
          sizeId: sizeRows[0]!.id,
          code: `${spec.code}-1`,
          state: 'available',
          weightCentigrams: spec.weightCentigrams,
          ...price,
        });
      }
      if (spec.offerBasisPoints !== null) {
        await tx.insert(catalogOffers).values({ productId, percentBasisPoints: spec.offerBasisPoints, updatedBy: ownerId });
      }
      await tx.insert(catalogPhotos).values({
        productId,
        position: 0,
        keyPrefix,
        width: picture.width,
        height: picture.height,
        alt: spec.alt,
        sample: true,
        createdBy: ownerId,
      });
    });
  } catch (error) {
    // Nothing was recorded, so the files just written belong to nobody.
    await Promise.all(written.map((key) => storage.remove(key).catch(() => undefined)));
    throw error;
  }
}

export interface RemoveResult {
  removed: number;
  /** Codes of SAMPLE- products left alone because one of their photos is not marked sample. */
  skipped: string[];
  /** Stored files that could not be deleted; their rows are gone all the same. */
  fileFailures: number;
}

/**
 * Removes the `SAMPLE-` products whose photos are all marked sample, with everything that hangs on
 * them, in one transaction; then their stored files and the "Sample sizes" lists nothing uses.
 */
export async function removeSamples(deps: SampleDeps): Promise<RemoveResult> {
  refuseIfProduction(deps.appEnv);
  const { db, storage } = deps;
  if (!storage) throw new SampleShopRefusal('Photo storage is off here, so the sample pictures cannot be removed. Check STORAGE_DRIVER and APP_ENV.');

  const candidates = await db
    .select({ id: catalogProducts.id, code: catalogProducts.code })
    .from(catalogProducts)
    .where(like(catalogProducts.code, `${CODE_PREFIX}%`));
  const mine = candidates.filter((row) => numberOf(row.code) !== null);
  if (mine.length === 0) return { removed: 0, skipped: [], fileFailures: 0 };

  const keys: string[] = [];
  const removable = await db.transaction(async (tx) => {
    const ids = mine.map((row) => row.id);
    // Locked, so a photo cannot be added to one of them while this decides.
    await tx.select({ id: catalogProducts.id }).from(catalogProducts).where(inArray(catalogProducts.id, ids)).for('update');
    const photos = await tx.select().from(catalogPhotos).where(inArray(catalogPhotos.productId, ids));
    // A product goes only when it has at least one photo and every photo is marked sample; a draft
    // that merely happens to be coded SAMPLE-<n> has none, so it stays.
    const withPhotos = new Set(photos.map((photo) => photo.productId));
    const real = new Set([
      ...photos.filter((photo) => !photo.sample).map((photo) => photo.productId),
      ...ids.filter((id) => !withPhotos.has(id)),
    ]);
    const going = mine.filter((row) => !real.has(row.id));
    const goingIds = going.map((row) => row.id);
    if (goingIds.length === 0) return { going, skipped: mine.filter((row) => real.has(row.id)).map((row) => row.code) };

    for (const photo of photos) {
      if (real.has(photo.productId)) continue;
      for (const width of variantWidths(photo.width)) keys.push(`${photo.keyPrefix}/${width}.webp`);
    }
    const sizeIds = (await tx.select({ id: catalogProductSizes.id }).from(catalogProductSizes).where(inArray(catalogProductSizes.productId, goingIds))).map((r) => r.id);
    const pieceIds = (await tx.select({ id: catalogPieces.id }).from(catalogPieces).where(inArray(catalogPieces.productId, goingIds))).map((r) => r.id);
    const targets = [...goingIds, ...sizeIds, ...pieceIds];
    // Dependents first, then what they hang on.
    await tx.delete(changeRequests).where(inArray(changeRequests.targetId, targets));
    await tx.delete(catalogOffers).where(inArray(catalogOffers.productId, goingIds));
    if (sizeIds.length) await tx.delete(catalogOffers).where(inArray(catalogOffers.sizeId, sizeIds));
    if (pieceIds.length) await tx.delete(catalogOffers).where(inArray(catalogOffers.pieceId, pieceIds));
    await tx.delete(catalogPhotoUploads).where(inArray(catalogPhotoUploads.productId, goingIds));
    await tx.delete(catalogPhotos).where(inArray(catalogPhotos.productId, goingIds));
    await tx.delete(catalogPieces).where(inArray(catalogPieces.productId, goingIds));
    await tx.delete(catalogProductSizes).where(inArray(catalogProductSizes.productId, goingIds));
    await tx.delete(catalogProductOccasions).where(inArray(catalogProductOccasions.productId, goingIds));
    await tx.delete(catalogProductStyles).where(inArray(catalogProductStyles.productId, goingIds));
    await tx.delete(catalogProducts).where(inArray(catalogProducts.id, goingIds));

    // The sample size lists that no product uses now.
    const used = sql`select ${catalogProducts.sizeListId} from ${catalogProducts} where ${catalogProducts.sizeListId} is not null`;
    const unused = (
      await tx
        .select({ id: sizeLists.id })
        .from(sizeLists)
        .where(and(like(sizeLists.name, `${LIST_PREFIX}%`), sql`${sizeLists.id} not in (${used})`))
    ).map((row) => row.id);
    if (unused.length) {
      await tx.delete(sizeValues).where(inArray(sizeValues.listId, unused));
      await tx.delete(sizeLists).where(inArray(sizeLists.id, unused));
    }
    return { going, skipped: mine.filter((row) => real.has(row.id)).map((row) => row.code) };
  });

  // The rows are gone; a file that will not delete is reported, and the rest still go.
  const results = await Promise.all(keys.map((key) => storage.remove(key).then(() => true, () => false)));
  return { removed: removable.going.length, skipped: removable.skipped, fileFailures: results.filter((ok) => !ok).length };
}

export type SampleArgs = { command: 'add'; count: number } | { command: 'remove' };

/** Parses the arguments; a leading `--` (as pnpm may pass it on) is ignored. */
export function parseSampleArgs(argv: readonly string[]): SampleArgs | null {
  const args = argv[0] === '--' ? argv.slice(1) : [...argv];
  const [command, ...rest] = args;
  if (command === 'remove' && rest.length === 0) return { command: 'remove' };
  if (command !== 'add') return null;
  if (rest.length === 0) return { command: 'add', count: 12 };
  const [flag, value, ...more] = rest;
  if (flag !== '--count' || value === undefined || more.length > 0 || !/^[0-9]{1,4}$/.test(value)) return null;
  const count = Number(value);
  return count >= 1 && count <= MAX_COUNT ? { command: 'add', count } : null;
}

/** Takes one `--yes` out of the arguments (the question is skipped); a second one stays, and is refused. */
function withoutYes(argv: readonly string[]): { rest: readonly string[]; yes: boolean } {
  const at = argv.indexOf('--yes');
  return at === -1 ? { rest: argv, yes: false } : { rest: [...argv.slice(0, at), ...argv.slice(at + 1)], yes: true };
}

/** Reads one line from the person at the terminal, or null when there is no terminal to ask. */
export type Ask = (question: string) => Promise<string | null>;

/** Only a short error code (such as ECONNREFUSED) is ever printed, never a message. */
const plainCode = (error: unknown): string | null => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code) ? code : null;
};

const UNUSABLE_ADDRESS =
  'DATABASE_URL is not a usable address. Check it (special characters in the user name or password must be percent-encoded), then run this again.';

/**
 * What the script runs. Returns the exit code. Refuses in production before the database is opened,
 * prints the database's host, port and name (never the user name or password) before acting, and
 * never prints an error object: those can carry the database address and its password.
 */
export async function sampleShopCommand(
  argv: readonly string[],
  io: { out: (line: string) => void; err: (line: string) => void },
  env: Record<string, string | undefined>,
  ask?: Ask,
): Promise<number> {
  const { rest, yes } = withoutYes(argv);
  const args = parseSampleArgs(rest);
  if (!args) {
    io.err(USAGE);
    return 1;
  }
  if (env.APP_ENV?.trim().toLowerCase() === 'production') {
    io.err('The sample shop is for a developer computer. It is never run on the live site (APP_ENV is production).');
    return 1;
  }

  let config: AppConfig;
  let storage: PhotoStorage | null;
  try {
    config = loadConfig(env);
    storage = photoStorage(config);
  } catch (error) {
    // The names of the settings, never their values.
    const named = error instanceof ConfigError ? error.problems.map((p) => p.split(':')[0]).join(', ') : '';
    io.err(`The settings are not usable${named ? ` (${named})` : ''}. Check them, then run this again.`);
    return 1;
  }
  if (userInfoSpills(config.databaseUrl)) {
    io.err(UNUSABLE_ADDRESS);
    return 1;
  }
  let db: Database;
  let client: { options: ClientTarget; end: () => Promise<void> };
  try {
    // postgres.js connects lazily: building the client reads the address but opens nothing.
    db = getDb(config.databaseUrl);
    client = (db as unknown as { $client: typeof client }).$client;
  } catch {
    io.err(UNUSABLE_ADDRESS);
    return 1;
  }
  let plain = false;
  try {
    plain = targetIsPlain(client.options);
  } catch {
    plain = false;
  }
  if (!plain) {
    await client.end().catch(() => undefined);
    io.err(UNUSABLE_ADDRESS);
    return 1;
  }
  io.out(`Database: ${describeTarget(client.options)}`);

  // Nothing is changed until the person has seen which database this is and typed yes.
  if (!yes) {
    let answer: string | null = null;
    try {
      answer = ask ? await ask('Type yes to go on with this database: ') : null;
    } catch {
      answer = null;
    }
    if (answer === null && !ask) {
      await client.end().catch(() => undefined);
      io.err('There is no terminal to ask at. Check the database above, then run this again with --yes to go on.');
      return 1;
    }
    if (answer !== 'yes') {
      await client.end().catch(() => undefined);
      io.err('Nothing was changed.');
      return 1;
    }
  }

  try {
    const deps = { db, storage, appEnv: config.appEnv };
    if (args.command === 'add') {
      const { added } = await addSamples(deps, args.count);
      io.out(added === 0 ? `Nothing to add: the shop already has ${args.count} sample products.` : `Added ${added} sample products (SAMPLE-1 to SAMPLE-${args.count}).`);
      return 0;
    }
    const result = await removeSamples(deps);
    io.out(`Removed ${result.removed} sample products.`);
    for (const code of result.skipped) io.out(`Left ${code} alone: it doesn't look like a sample.`);
    if (result.fileFailures > 0) io.err(`${result.fileFailures} stored picture files could not be deleted. Their records are gone; delete the files by hand if you want them off the disk.`);
    return result.fileFailures > 0 ? 1 : 0;
  } catch (error) {
    if (error instanceof SampleShopRefusal) {
      io.err(error.message);
      return 1;
    }
    const code = plainCode(error);
    io.err(`The command failed${code ? ` (${code})` : ''}. Some sample products may have been added or removed; run it again to finish.`);
    return 1;
  } finally {
    await client.end().catch(() => undefined);
  }
}
