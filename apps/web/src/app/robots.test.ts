import { describe, expect, it, vi } from 'vitest';
import robots from './robots';

const config = vi.hoisted(() => ({ appEnv: 'production', baseUrl: 'https://shop.example.test' }));
vi.mock('@argiva/config', () => ({ getConfig: () => config }));

const disallowed = () => [robots().rules].flat().flatMap((rule) => [rule.disallow ?? []].flat());

describe('robots.txt', () => {
  it('disallows /admin in production and still allows the shop', () => {
    config.appEnv = 'production';
    expect(disallowed()).toEqual(['/admin', '/api/admin', '/search-suggestions']);
    expect([robots().rules].flat()[0]!.allow).toBe('/');
  });

  it('disallows everything, /admin included, elsewhere', () => {
    config.appEnv = 'staging';
    expect(disallowed()).toEqual(['/', '/admin', '/api/admin']);
  });
});
