// @vitest-environment node
// The plan for the sample shop and the command's refusals, which need no database.
import { missingForPublishing } from '@argiva/domain';
import { describe, expect, it, vi } from 'vitest';
import { sampleShopCommand, samplePlan } from './sample-shop';

const SHOP_CATEGORIES = ['anklets', 'bangles-and-bracelets', 'chains-and-pendants', 'earrings', 'rings', 'silver-gifting'];

describe('samplePlan', () => {
  it('spreads 12 products across the six categories, codes from SAMPLE-1', () => {
    const plan = samplePlan(12);
    expect(plan).toHaveLength(12);
    expect(plan.map((p) => p.code)).toEqual(Array.from({ length: 12 }, (_, i) => `SAMPLE-${i + 1}`));
    expect([...new Set(plan.map((p) => p.categorySlug))].sort()).toEqual(SHOP_CATEGORIES);
    expect(new Set(plan.map((p) => p.name)).size).toBe(12);
  });

  it('has sizes, a piece product, an offer and a sold-out product', () => {
    const plan = samplePlan(12);
    expect(plan.some((p) => p.tracking === 'count' && p.sizes.length > 1)).toBe(true);
    expect(plan.some((p) => p.tracking === 'piece')).toBe(true);
    expect(plan.some((p) => p.offerBasisPoints !== null)).toBe(true);
    expect(plan.some((p) => p.tracking === 'count' && p.quantity === 0)).toBe(true);
  });

  it('numbers repeated names and keeps prices as whole paise', () => {
    const plan = samplePlan(30);
    expect(new Set(plan.map((p) => p.name)).size).toBe(30);
    expect(new Set(plan.map((p) => p.code)).size).toBe(30);
    for (const p of plan) expect(Number.isInteger(p.pricePaise) && p.pricePaise > 0).toBe(true);
    expect(new Set(plan.map((p) => p.pricePaise))).toEqual(new Set([89000, 99000, 129000, 165000, 340000, 425000]));
  });

  it('describes every product as a sample and claims nothing about purity', () => {
    for (const p of samplePlan(12)) {
      expect(p.description).toContain('A sample piece for trying out the shop.');
      expect(p.careInstructions).toContain('sample');
    }
  });

  it('has everything the publishing rule asks for', () => {
    for (const p of samplePlan(12)) {
      const view = {
        name: p.name,
        code: p.code,
        categoryId: p.categorySlug,
        tracking: p.tracking,
        method: 'piece_rate' as const,
        silverCategoryId: null,
        purity: p.purity,
        finish: 'plain' as const,
        description: p.description,
        careInstructions: p.careInstructions,
        photos: [{ pieceId: null }],
        sizes: [{ price: p.tracking === 'count' ? {} : null }],
        pieces: p.tracking === 'piece' ? [{ state: 'available' as const }] : [],
      };
      expect(missingForPublishing(view)).toEqual([]);
    }
  });
});

describe('sampleShopCommand', () => {
  const io = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) } };
  };

  it('refuses in production before the database is looked at', async () => {
    const run = io();
    const code = await sampleShopCommand(['add'], run.io, { APP_ENV: 'production', DATABASE_URL: 'postgres://u:secretpw@db.invalid:5432/shop' });
    expect(code).toBe(1);
    expect(run.err.join('\n')).toMatch(/production/i);
    expect(run.out).toEqual([]);
  });

  it('shows usage for an unknown command or a bad count', async () => {
    for (const argv of [[], ['wipe'], ['add', '--count', 'x'], ['add', '--count', '0'], ['remove', '--count', '3']]) {
      const run = io();
      expect(await sampleShopCommand(argv, run.io, { APP_ENV: 'local' })).toBe(1);
      expect(run.err.join('\n')).toMatch(/^Usage: pnpm sample-shop/);
    }
  });

  it('never prints the password, and prints no error object, when the database cannot be reached', async () => {
    const run = io();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = {
      APP_ENV: 'local',
      APP_BASE_URL: 'http://localhost:3000',
      DATABASE_URL: 'postgres://someone:hunter2pw@127.0.0.1:1/nowhere',
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_DIR: './.data/uploads',
      AUTH_SECRET: 'local-only-sample-shop-test-secret-0123456789',
    };
    const code = await sampleShopCommand(['remove', '--yes'], run.io, env);
    spy.mockRestore();
    expect(code).toBe(1);
    expect(run.out).toEqual(['Database: 127.0.0.1:1/nowhere']);
    expect([...run.out, ...run.err].join('\n')).not.toMatch(/hunter2pw|someone/);
  });

  describe('asking first', () => {
    const env = {
      APP_ENV: 'local',
      APP_BASE_URL: 'http://localhost:3000',
      DATABASE_URL: 'postgres://someone:hunter2pw@127.0.0.1:1/nowhere',
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_DIR: './.data/uploads',
      AUTH_SECRET: 'local-only-sample-shop-test-secret-0123456789',
    };

    it('goes on only when the answer is exactly yes', async () => {
      const run = io();
      const ask = vi.fn(() => Promise.resolve('yes'));
      await sampleShopCommand(['remove'], run.io, env, ask);
      expect(ask).toHaveBeenCalledTimes(1);
      // It got past the question, so it tried the database (which is not there).
      expect(run.err.join('\n')).toMatch(/The command failed/);
    });

    for (const answer of ['y', 'Yes', 'yes ', '', 'no']) {
      it(`changes nothing for the answer "${answer}"`, async () => {
        const run = io();
        const code = await sampleShopCommand(['remove'], run.io, env, () => Promise.resolve(answer));
        expect(code).toBe(1);
        expect(run.out).toEqual(['Database: 127.0.0.1:1/nowhere']);
        expect(run.err).toEqual(['Nothing was changed.']);
      });
    }

    it('does not ask with --yes', async () => {
      const run = io();
      const ask = vi.fn(() => Promise.resolve('no'));
      await sampleShopCommand(['add', '--count', '3', '--yes'], run.io, env, ask);
      expect(ask).not.toHaveBeenCalled();
      expect(run.err.join('\n')).toMatch(/The command failed/);
    });

    it('refuses, saying to add --yes, when there is no terminal to ask and no --yes', async () => {
      const run = io();
      const code = await sampleShopCommand(['remove'], run.io, env);
      expect(code).toBe(1);
      expect(run.err.join('\n')).toMatch(/--yes/);
      expect(run.err.join('\n')).not.toMatch(/The command failed/);
    });

    it('keeps the arguments strict: --yes is only allowed once and not as a count', async () => {
      for (const argv of [['--yes'], ['add', '--yes', '--yes'], ['add', '--count', '--yes']]) {
        const run = io();
        expect(await sampleShopCommand(argv, run.io, { APP_ENV: 'local' }, () => Promise.resolve('yes'))).toBe(1);
        expect(run.err.join('\n')).toMatch(/^Usage: pnpm sample-shop/);
      }
    });
  });
});
