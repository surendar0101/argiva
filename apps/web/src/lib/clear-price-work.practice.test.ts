import { afterEach, describe, expect, it } from 'vitest';
import { clearPractice } from '../components/admin/playground/clear-practice';
import { clearPriceWork } from './clear-price-work';

const PICKED = ['argiva.practice.picked.me owner', 'argiva.practice.picked.ticks.me owner'];
const fill = () => PICKED.forEach((key) => window.sessionStorage.setItem(key, '["x"]'));

afterEach(() => window.sessionStorage.clear());

describe('practice’s picked products', () => {
  it('are wiped at sign-out', () => {
    fill();
    clearPriceWork();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('go when practice is cleared, and real work stays', () => {
    fill();
    window.sessionStorage.setItem('argiva.admin.picked.u1', '["y"]');
    clearPractice(null);
    expect(Object.keys(window.sessionStorage)).toEqual(['argiva.admin.picked.u1']);
  });

  it('go with the rates and prices typed in practice, and real typing stays', () => {
    const real = ['argiva.change-many.u1', 'argiva.rate-change.u1'];
    [...real, 'argiva.change-many.practice.me owner', 'argiva.rate-change.practice.me owner'].forEach((key) =>
      window.sessionStorage.setItem(key, '{}'),
    );
    clearPractice(null);
    expect(Object.keys(window.sessionStorage).sort()).toEqual(real);
  });
});
