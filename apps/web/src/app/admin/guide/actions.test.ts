import { beforeEach, describe, expect, it, vi } from 'vitest';
import { showGuideAction, skipGuideAction } from './actions';

const m = vi.hoisted(() => ({ openAdminAction: vi.fn(), setGuideDismissed: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('../../../server/admin/open-admin', () => ({ openAdminAction: m.openAdminAction }));
vi.mock('../../../server/admin/guide', () => ({ setGuideDismissed: m.setGuideDismissed }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));

const viewer = { id: 'me', name: 'Meena', email: 'm@example.test', role: 'manager' as const };

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
  m.setGuideDismissed.mockResolvedValue({ ok: true });
});

it('says where the guide now is', async () => {
  expect(await showGuideAction()).toEqual({ status: 'success', message: 'The guide is on Today again.' });
});

describe.each([
  ['skip', skipGuideAction, true],
  ['show again', showGuideAction, false],
] as const)('%s', (_name, action, dismissed) => {
  it('checks access first and changes only the signed-in person, whatever the form says', async () => {
    const form = new FormData();
    form.set('userId', 'someone-else');
    form.set('id', 'someone-else');
    const answer = await (action as (data: FormData) => ReturnType<typeof action>)(form);
    expect(answer.status).toBe('success');
    expect(m.openAdminAction).toHaveBeenCalledWith('pricing.view');
    expect(m.setGuideDismissed).toHaveBeenCalledWith(viewer, dismissed);
    expect(m.openAdminAction.mock.invocationCallOrder[0]).toBeLessThan(m.setGuideDismissed.mock.invocationCallOrder[0]!);
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('does nothing when refused', async () => {
    m.openAdminAction.mockResolvedValue({ allowed: false, message: 'Your role does not allow this.' });
    expect(await action()).toEqual({ status: 'error', message: 'Your role does not allow this.' });
    expect(m.setGuideDismissed).not.toHaveBeenCalled();
  });

  it('passes on a failure and redraws nothing', async () => {
    m.setGuideDismissed.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    expect(await action()).toEqual({ status: 'error', message: 'Something went wrong.' });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});
