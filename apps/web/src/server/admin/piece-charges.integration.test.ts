// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
// Changes that would leave a piece's own charges naming a charge that is gone, the way out when that
// has already happened, and copying a product whose category is deactivated.
import { catalogProducts, categories, silverCategories } from '@argiva/db';
import type { ChargeLine, ChargeOverride } from '@argiva/pricing';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, designLine, ok } from '../../../test/catalog-fixtures';
import { updatePiece } from './pieces';
import { savePrice, suggestPrice, suggestPrices } from './prices';
import { copyProduct, updateProduct } from './products';

const f = catalogFixtures('piece-charges');

beforeAll(() => f.setUp());
afterAll(async () => {
  await f.emptyCatalog();
  if (made.length) await db.delete(silverCategories).where(inArray(silverCategories.id, made));
  await f.tearDown();
});

const polish: ChargeLine = { id: 'polish', name: 'Polish', basis: 'fixed', value: 5000, customerVisible: true };
const added: ChargeOverride[] = [{ kind: 'add', line: polish }];
const dearerPolish: ChargeOverride[] = [{ kind: 'change', id: 'polish', value: 9000 }];
const noDesign: ChargeOverride[] = [{ kind: 'remove', id: 'design' }];

const made: string[] = [];
async function silver(lines: ChargeLine[] = [designLine]) {
  const [row] = await db
    .insert(silverCategories)
    .values({ name: f.next(), ratePaisePerGram: 10000, purity: '80', purityVerified: true, finish: 'oxidised', lines })
    .returning();
  made.push(row!.id);
  return row!.id;
}
const setLines = (id: string, lines: ChargeLine[]) => db.update(silverCategories).set({ lines }).where(eq(silverCategories.id, id));
/** A calculator product by piece, with one piece per entry of `charges`. */
async function kada(
  charges: ChargeOverride[][],
  over: { lineOverrides?: ChargeOverride[]; silverCategoryId?: string; state?: 'available' | 'sold' } = {},
) {
  const { state = 'available', ...draft } = over;
  const { product, size } = await f.withSize(f.calculator(draft));
  const pieces = [];
  for (const lineOverrides of charges) pieces.push(await f.addPiece(product.id, size.id, { lineOverrides, state }));
  return { product, size, pieces };
}

const orphans = (codes: string) =>
  `Some pieces change a charge that this would take away: ${codes}. First open Offers and charges, set that charge back to “Keep as usual” for each of these pieces and save, then make this change. If a piece has a saved price, ask the Owner to do this.`;

describe('changes that would orphan a piece’s own charges', () => {
  it('are refused to every role that could make them, naming the pieces', async () => {
    const other = await silver([]);
    for (const actor of [f.owner, f.manager]) {
      const { product, pieces } = await kada([[{ kind: 'change', id: 'design', value: 1 }], []]);
      expect(await updateProduct(actor, { ...product, silverCategoryId: other })).toEqual({
        ok: false,
        reason: 'invalid_lines',
        message: orphans(pieces[0]!.code),
      });
      expect((await f.product(product.id)).silverCategoryId).toBe(f.silverId);
    }
    // The Catalog Editor is refused any charge-losing change, as before.
    const { product } = await kada([noDesign]);
    expect(await updateProduct(f.editor, { ...product, silverCategoryId: other })).toMatchObject({ reason: 'charges_locked' });
  });

  it('include removing a product’s added charge that a piece changes, and leaving out one', async () => {
    const { product, pieces } = await kada([dearerPolish], { lineOverrides: added });
    expect(await updateProduct(f.owner, { ...product, lineOverrides: [] })).toMatchObject({
      reason: 'invalid_lines',
      message: orphans(pieces[0]!.code),
    });
    const second = await kada([noDesign]);
    expect(await updateProduct(f.manager, { ...second.product, lineOverrides: noDesign })).toMatchObject({
      reason: 'invalid_lines',
      message: orphans(second.pieces[0]!.code),
    });
  });

  it('name three pieces at most', async () => {
    const { product, pieces } = await kada([dearerPolish, dearerPolish, dearerPolish, dearerPolish, dearerPolish], {
      lineOverrides: added,
    });
    const codes = pieces.map((piece) => piece.code).sort((a, b) => a.length - b.length || a.localeCompare(b));
    expect(await updateProduct(f.owner, { ...product, lineOverrides: [] })).toMatchObject({
      message: orphans(`${codes.slice(0, 3).join(', ')} and 2 more`),
    });
  });

  it('are allowed once the pieces’ charges are cleared', async () => {
    const { product, pieces } = await kada([dearerPolish], { lineOverrides: added });
    ok(await updatePiece(f.owner, { pieceId: pieces[0]!.id, expectedVersion: pieces[0]!.version, lineOverrides: [] }));
    ok(await updateProduct(f.owner, { ...product, lineOverrides: [] }));
  });

  it('are allowed when nothing is orphaned: the charge is still there, or the piece is sold', async () => {
    const same = await silver();
    const kept = await kada([[{ kind: 'change', id: 'design', value: 1 }]]);
    ok(await updateProduct(f.owner, { ...kept.product, silverCategoryId: same }));
    const own = await kada([[{ kind: 'add', line: { ...polish, id: 'extra' } }]], { lineOverrides: added });
    ok(await updateProduct(f.owner, { ...own.product, lineOverrides: [] }));
    // A sold piece has no charges form, so it must not block.
    const sold = await kada([dearerPolish], { lineOverrides: added, state: 'sold' });
    ok(await updateProduct(f.owner, { ...sold.product, lineOverrides: [] }));
  });
});

describe('a charge change naming a charge that is gone', () => {
  const productWords =
    'This product changes a charge that is no longer in its silver category. Open Offers and charges, and under “Charges for this product” choose “Save charges”. Then work out the price again.';
  const pieceWords = (code: string) =>
    `Piece ${code} changes a charge that is no longer there. Open Offers and charges, open “Charges for ${code} only” and choose “Save charges for ${code}”. Then work out the price again. If the piece has a saved price, ask the Owner to do this.`;

  it('says in plain words what to do for a product, and saving its charges works', async () => {
    const id = await silver();
    const { product, size } = await f.withSize(
      f.calculator({ tracking: 'count', silverCategoryId: id, lineOverrides: [{ kind: 'change', id: 'design', value: 1 }, ...added] }),
      { weightCentigrams: 1000 },
    );
    await setLines(id, []);
    const target = { type: 'size' as const, id: size.id };
    expect(ok(await suggestPrice(f.owner, target)).result).toMatchObject({ ok: false, detail: productWords });
    expect(ok(await suggestPrices(f.owner, product.id)).results[size.id]).toMatchObject({ detail: productWords });
    expect(await savePrice(f.owner, { target, expectedVersion: size.priceVersion })).toMatchObject({
      reason: 'no_price',
      message: productWords,
    });
    // What the screen sends: the changes to charges there are, and the added ones.
    ok(await updateProduct(f.owner, { ...product, lineOverrides: added }));
    expect(ok(await suggestPrice(f.owner, target)).result).toMatchObject({ ok: true });
  });

  it('says so for a piece, and saving that piece’s charges works', async () => {
    const id = await silver();
    const { pieces } = await kada([[{ kind: 'remove', id: 'design' }]], { silverCategoryId: id });
    const piece = pieces[0]!;
    await setLines(id, []);
    const target = { type: 'piece' as const, id: piece.id };
    expect(ok(await suggestPrice(f.owner, target)).result).toMatchObject({ ok: false, detail: pieceWords(piece.code) });
    expect(await savePrice(f.manager, { target, expectedVersion: piece.priceVersion })).toMatchObject({
      reason: 'no_price',
      message: pieceWords(piece.code),
    });
    ok(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: piece.version, lineOverrides: [] }));
    expect(ok(await suggestPrice(f.owner, target)).result).toMatchObject({ ok: true });
  });
});

describe('copying a product whose category is deactivated', () => {
  it('is refused with the reason, for the silver category and the shop category', async () => {
    const id = await silver();
    const calculator = await f.make(f.calculator({ silverCategoryId: id }));
    await db.update(silverCategories).set({ active: false }).where(eq(silverCategories.id, id));
    const count = () => db.$count(catalogProducts);
    const before = await count();
    expect(await copyProduct(f.editor, calculator.id, crypto.randomUUID())).toEqual({
      ok: false,
      reason: 'invalid_silver_category',
      message:
        'This product’s silver category is deactivated, so it cannot be copied. Activate it on Categories, or add a new product with an active one.',
    });
    const plain = await f.make();
    await db.update(categories).set({ isActive: false }).where(eq(categories.id, f.categoryId));
    expect(await copyProduct(f.owner, plain.id, crypto.randomUUID())).toEqual({
      ok: false,
      reason: 'invalid_category',
      message: 'This product’s shop category is deactivated, so it cannot be copied. Add a new product in an active category.',
    });
    await db.update(categories).set({ isActive: true }).where(eq(categories.id, f.categoryId));
    expect(await count()).toBe(before + 1);
  });
});
