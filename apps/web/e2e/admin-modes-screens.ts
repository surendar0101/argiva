/**
 * Made-up categories, lists, history and people for the both-modes screenshots, so each of those
 * screens has rows of every kind. Names hold a tag of their own, so no two tests share a row.
 */
import { chargeTemplates, occasions, silverCategories, silverRateHistory, sizeLists, sizeValues, styles, users } from '@argiva/db';
import type { Page } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { expect, openForm, sendNewCategory, signIn } from './admin-fixtures';
import { removeLater } from './admin-modes-cleanup';
import { addOwnPerson, type TestDatabase, type TestPerson } from './test-people';

const newTag = () => randomBytes(4).toString('hex');
const LINES = [
  { id: 'd', name: 'Design charge', basis: 'fixed' as const, value: 30000, customerVisible: true },
  { id: 'm', name: 'Making charge', basis: 'per_gram' as const, value: 2000, customerVisible: false },
];

/** Two categories (one deactivated) and two templates. The ids are of the ones in use. */
export async function seedPricing(db: TestDatabase) {
  const tag = newTag();
  const categoryRows = await db
    .insert(silverCategories)
    .values([
      { name: `Modes plain ${tag}`, ratePaisePerGram: 11000, purity: '92.5', finish: 'plain', lines: LINES },
      { name: `Modes old ${tag}`, ratePaisePerGram: 9000, purity: '92.5', purityVerified: true, finish: 'oxidised', lines: [], active: false },
    ])
    .returning();
  const templateRows = await db
    .insert(chargeTemplates)
    .values([
      { name: `Modes charges ${tag}`, lines: LINES },
      { name: `Modes unused ${tag}`, lines: [], active: false },
    ])
    .returning();
  removeLater(async () => {
    await db.delete(chargeTemplates).where(inArray(chargeTemplates.id, templateRows.map((row) => row.id)));
    await db.delete(silverCategories).where(inArray(silverCategories.id, categoryRows.map((row) => row.id)));
  });
  return { category: categoryRows[0]!.id, template: templateRows[0]!.id };
}

export async function seedLists(db: TestDatabase) {
  const tag = newTag();
  const [list] = await db.insert(sizeLists).values({ name: `Modes rings ${tag}` }).returning();
  await db.insert(sizeValues).values(['12', '14'].map((label, position) => ({ listId: list!.id, label, position, retired: position === 1 })));
  const occasionRows = await db.insert(occasions).values([{ name: `Modes wedding ${tag}` }, { name: `Modes festival ${tag}`, retired: true }]).returning();
  const styleRows = await db.insert(styles).values({ name: `Modes temple ${tag}` }).returning();
  removeLater(async () => {
    await db.delete(sizeValues).where(eq(sizeValues.listId, list!.id));
    await db.delete(sizeLists).where(eq(sizeLists.id, list!.id));
    await db.delete(occasions).where(inArray(occasions.id, occasionRows.map((row) => row.id)));
    await db.delete(styles).where(inArray(styles.id, styleRows.map((row) => row.id)));
  });
  return tag;
}

/** Signs in a new Owner and makes two changes on the screens, so the newest history has old and new values. */
export async function makeHistory(page: Page, db: TestDatabase) {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  const name = `Modes history ${newTag()}`;
  removeLater(async () => {
    const rows = await db.select({ id: silverCategories.id }).from(silverCategories).where(eq(silverCategories.name, name));
    for (const { id } of rows) {
      await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, id));
      await db.delete(silverCategories).where(eq(silverCategories.id, id));
    }
  });
  await sendNewCategory(page, name);
  await expect(page.getByRole('status').filter({ hasText: /saved|added/i }).first()).toBeVisible();
  const [row] = await db.select({ id: silverCategories.id }).from(silverCategories).where(eq(silverCategories.name, name));
  await openForm(page, `/admin/categories/${row!.id}`, 'Save category');
  await page.getByLabel('Silver rate per gram (rupees)').fill('130');
  await page.getByRole('button', { name: 'Save category' }).click();
  await expect(page.getByRole('status').filter({ hasText: /saved|changed/i }).first()).toBeVisible();
}

/** A person with a temporary password and a switched-off one, beside the Owner who looks. */
export async function seedPeople(db: TestDatabase): Promise<{ temporary: TestPerson; off: TestPerson }> {
  const temporary = await addOwnPerson(db, 'manager', { temporary: true, authenticator: false });
  const off = await addOwnPerson(db, 'catalog_editor');
  await db.update(users).set({ active: false }).where(eq(users.id, off.id));
  return { temporary, off };
}
