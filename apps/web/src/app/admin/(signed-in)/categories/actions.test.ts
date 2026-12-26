// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decideBatchAction, decideRequestAction, decideRequestsAction } from '../../approvals/actions';
import { saveSettingsAction } from '../settings/actions';
import { saveCategoryAction } from './actions';
import { saveTemplateAction } from './templates/actions';

const m = vi.hoisted(() => ({
  openAdminAction: vi.fn(),
  saveCategory: vi.fn(),
  saveTemplate: vi.fn(),
  saveSettings: vi.fn(),
  getPricingSettings: vi.fn(),
  decideRequest: vi.fn(),
  decideRequests: vi.fn(),
  decideBatch: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminAction: m.openAdminAction }));
vi.mock('../../../../server/admin/categories', () => ({ saveCategory: m.saveCategory }));
vi.mock('../../../../server/admin/templates', () => ({ saveTemplate: m.saveTemplate }));
vi.mock('../../../../server/admin/settings', () => ({ saveSettings: m.saveSettings, getPricingSettings: m.getPricingSettings }));
vi.mock('../../../../server/admin/change-requests', () => ({ decideRequest: m.decideRequest, decideRequests: m.decideRequests }));
vi.mock('../../../../server/admin/price-batches', () => ({ decideBatch: m.decideBatch }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));

const viewer = { id: 'owner-id', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const category = (over: Record<string, string> = {}) =>
  form({ name: 'Hand-made', rate: '100', purity: '92.5', finish: 'plain', active: 'yes', ...over });
const settings = () => form({ step: '100', mode: 'nearest', gstRate: '3', gstNumber: '', expectedVersion: '0' });
const decision = (over: Record<string, string> = {}) => form({ requestId: 'r1', decision: 'approve', note: '', ...over });
const decisions = (decisionValue = 'approve', ids = ['r1', 'r2'], note = '') => {
  const data = form({ decision: decisionValue, note });
  for (const id of ids) data.append('requestId', id);
  return data;
};

const batch = (over: Record<string, string> = {}) => form({ batchId: 'b1', token: 't1', decision: 'approve', note: '', ...over });

const cases = [
  ['saveCategoryAction', () => saveCategoryAction(category()), 'pricing.edit'],
  ['saveTemplateAction', () => saveTemplateAction(form({ name: 'Usual', active: 'yes' })), 'pricing.edit'],
  ['saveSettingsAction', () => saveSettingsAction(settings()), 'settings.edit'],
  ['decideRequestAction', () => decideRequestAction(decision()), 'pricing.approve'],
  ['decideRequestsAction', () => decideRequestsAction(decisions()), 'pricing.approve'],
  ['decideBatchAction', () => decideBatchAction(batch()), 'pricing.approve'],
] as const;
const services = () => [m.saveCategory, m.saveTemplate, m.saveSettings, m.decideRequest, m.decideRequests, m.decideBatch, m.getPricingSettings];

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
  m.saveCategory.mockResolvedValue({ ok: true, status: 'applied', id: 'c1', version: 2 });
  m.saveTemplate.mockResolvedValue({ ok: true, status: 'applied', id: 't1', version: 1 });
  m.saveSettings.mockResolvedValue({ ok: true, version: 1 });
  m.decideRequest.mockResolvedValue({ ok: true, status: 'approved', targetType: 'silver_category', targetId: 'c1', version: 2 });
});

describe('pricing actions', () => {
  it.each(cases)('%s asks the guard first and does nothing when refused', async (_name, run, action) => {
    m.openAdminAction.mockResolvedValue({ allowed: false, message: 'Your role does not allow this.' });
    expect(await run()).toMatchObject({ status: 'error', message: 'Your role does not allow this.' });
    expect(m.openAdminAction).toHaveBeenCalledWith(action);
    for (const service of services()) expect(service).not.toHaveBeenCalled();
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(cases)('%s lets the guard’s redirect through and does nothing', async (_name, run) => {
    m.openAdminAction.mockRejectedValue(new Error('REDIRECT /admin/code'));
    await expect(run()).rejects.toThrow('REDIRECT /admin/code');
    for (const service of services()) expect(service).not.toHaveBeenCalled();
  });
});

describe('saving a category or template', () => {
  it('gives the service exact paise and the guard’s viewer, and reports an applied change', async () => {
    expect(await saveCategoryAction(category({ rate: '1,200.5', id: 'c1', expectedVersion: '1' }))).toEqual({
      status: 'saved',
      message: 'Saved. The change applies now.',
      target: { id: 'c1', version: 2 },
    });
    expect(m.saveCategory).toHaveBeenCalledWith(viewer, expect.objectContaining({ ratePaisePerGram: 120050, id: 'c1', expectedVersion: 1 }));
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('does not call the service when a box is wrong', async () => {
    expect(await saveCategoryAction(category({ rate: '1.005' }))).toEqual({
      status: 'error',
      field: 'rate',
      message: expect.stringMatching(/2 digits/) as string,
    });
    expect(await saveTemplateAction(form({ name: '' }))).toMatchObject({ status: 'error', field: 'name' });
    expect(m.saveCategory).not.toHaveBeenCalled();
    expect(m.saveTemplate).not.toHaveBeenCalled();
  });

  it('says a Manager’s change was sent for approval', async () => {
    m.saveCategory.mockResolvedValue({ ok: true, status: 'requested', requestId: 'r1' });
    expect(await saveCategoryAction(category())).toEqual({
      status: 'saved',
      message: expect.stringMatching(/^Sent for approval\. Nothing changes until the Owner approves it\./) as string,
    });
  });

  it('says a waiting request was withdrawn', async () => {
    m.saveTemplate.mockResolvedValue({ ok: true, status: 'withdrawn', requestId: 'r1' });
    expect(await saveTemplateAction(form({ name: 'Usual' }))).toEqual({
      status: 'saved',
      message: expect.stringMatching(/withdrawn.*Nothing needs approval/) as string,
    });
    expect(m.revalidatePath).toHaveBeenCalled();
  });

  it.each([
    ['invalid_name', { field: 'name' }],
    ['duplicate_name', { field: 'name' }],
    ['invalid_rate', { field: 'rate' }],
    ['invalid_purity', { field: 'purity' }],
    ['invalid_finish', { field: 'finish' }],
    ['invalid_status', { field: 'active' }],
    ['invalid_lines', {}],
    ['nothing_changed', {}],
    ['busy', {}],
    ['unavailable', {}],
    ['stale', { reload: true }],
    ['not_found', { reload: true }],
    ['invalid_details', { reload: true }],
  ])('shows the refusal %s in the right place, without redrawing the page', async (reason, extra) => {
    m.saveCategory.mockResolvedValue({ ok: false, reason, message: 'Plain words.' });
    expect(await saveCategoryAction(category())).toEqual({ status: 'error', message: 'Plain words.', ...extra });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('saving settings', () => {
  it('saves and gives back the new version', async () => {
    expect(await saveSettingsAction(settings())).toEqual({ status: 'saved', message: 'Saved. The settings apply now.', target: { version: 1 } });
    expect(m.saveSettings).toHaveBeenCalledWith(viewer, expect.objectContaining({ expectedVersion: 0 }));
    expect(m.getPricingSettings).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid_gst', 'gstEnabled'],
    ['invalid_gst_rate', 'gstRate'],
    ['invalid_gst_number', 'gstNumber'],
    ['gst_number_required', 'gstNumber'],
    ['invalid_rounding', 'step'],
  ])('shows the refusal %s beside %s', async (reason, field) => {
    m.saveSettings.mockResolvedValue({ ok: false, reason, message: 'Plain words.' });
    expect(await saveSettingsAction(settings())).toEqual({ status: 'error', message: 'Plain words.', field });
  });
});

describe('deciding a request', () => {
  it('approves without a note', async () => {
    expect(await decideRequestAction(decision())).toEqual({
      status: 'success',
      requestId: 'r1',
      message: 'Approved. The change applies now.',
    });
    expect(m.decideRequest).toHaveBeenCalledWith(viewer, 'r1', 'approve', '');
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('rejects with a note, keeping line breaks as one character each', async () => {
    m.decideRequest.mockResolvedValue({ ok: true, status: 'rejected' });
    expect(await decideRequestAction(decision({ decision: 'reject', note: 'a\r\nb' }))).toMatchObject({
      status: 'success',
      message: 'Rejected. Nothing changed.',
    });
    expect(m.decideRequest).toHaveBeenCalledWith(viewer, 'r1', 'reject', 'a\nb');
  });

  it('refuses a long note beside the note box, without deciding', async () => {
    expect(await decideRequestAction(decision({ note: 'x'.repeat(501) }))).toEqual({
      status: 'error',
      requestId: 'r1',
      field: 'note',
      message: 'Keep the note to 500 characters of ordinary text.',
    });
    expect(m.decideRequest).not.toHaveBeenCalled();
    await decideRequestAction(decision({ note: `${'x'.repeat(249)}\r\n${'y'.repeat(250)}` }));
    expect(m.decideRequest).toHaveBeenCalled();
  });

  it('does not treat an unknown choice as approval', async () => {
    m.decideRequest.mockResolvedValue({ ok: false, reason: 'invalid_decision', message: 'Choose to approve or reject.' });
    await decideRequestAction(form({ requestId: 'r1' }));
    expect(m.decideRequest).toHaveBeenCalledWith(viewer, 'r1', '', '');
  });

  it.each([
    ['stale', true],
    ['already_decided', true],
    ['superseded', true],
    ['not_found', true],
    ['busy', false],
  ])('shows %s without redrawing, offering reload: %s', async (reason, reload) => {
    m.decideRequest.mockResolvedValue({ ok: false, reason, message: 'Plain words.' });
    expect(await decideRequestAction(decision())).toEqual({
      status: 'error',
      requestId: 'r1',
      message: 'Plain words.',
      ...(reload ? { reload: true } : {}),
    });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ['duplicate_name', /already used.*Reject it/],
    ['invalid_lines', /can no longer be approved.*Reject it/],
  ])('explains %s as something to reject', async (reason, message) => {
    m.decideRequest.mockResolvedValue({ ok: false, reason, message: 'Service words.' });
    expect(await decideRequestAction(decision())).toMatchObject({ status: 'error', message: expect.stringMatching(message) as string });
  });
});

describe('deciding several requests', () => {
  it('sends every ticked request with the decision and the note, and reports the skipped ones', async () => {
    m.decideRequests.mockResolvedValue({ ok: true, done: 1, skipped: [{ id: 'r2', name: 'Kada, One size', message: 'Plain words.' }] });
    expect(await decideRequestsAction(decisions('reject', ['r1', 'r2'], 'a\r\nb'))).toEqual({
      status: 'done',
      done: 1,
      skipped: [{ id: 'r2', name: 'Kada, One size', message: 'Plain words.' }],
      message: 'Rejected 1 request. 1 could not be rejected and was left as it was.',
    });
    expect(m.decideRequests).toHaveBeenCalledWith(viewer, ['r1', 'r2'], 'reject', 'a\nb');
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('refuses a long note without deciding, and shows a refusal with a reload where the screen is out of step', async () => {
    expect(await decideRequestsAction(decisions('approve', ['r1'], 'x'.repeat(501)))).toMatchObject({ status: 'error' });
    expect(m.decideRequests).not.toHaveBeenCalled();
    m.decideRequests.mockResolvedValue({ ok: false, reason: 'invalid_details', message: 'Plain words.' });
    expect(await decideRequestsAction(decisions())).toEqual({ status: 'error', message: 'Plain words.', reload: true });
  });
});

describe('deciding a batch', () => {
  it('sends the batch with its token and note, and says how many are still to do', async () => {
    const step = { done: 200, decided: ['r1'], remaining: 2, newer: 0, skipped: [] };
    m.decideBatch.mockResolvedValue({ ok: true, ...step });
    const data = batch({ note: 'a\r\nb' });
    data.append('id', 'r1');
    data.append('id', 'r2');
    expect(await decideBatchAction(data)).toEqual({ status: 'done', ...step });
    expect(m.decideBatch).toHaveBeenCalledWith(viewer, { token: 't1', batchId: 'b1', ids: ['r1', 'r2'], decision: 'approve', note: 'a\nb' });
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('refuses a long note without deciding, and shows a refusal with a reload where the screen is out of step', async () => {
    expect(await decideBatchAction(batch({ note: 'x'.repeat(501) }))).toMatchObject({ status: 'error' });
    expect(m.decideBatch).not.toHaveBeenCalled();
    m.decideBatch.mockResolvedValue({ ok: false, reason: 'stale', message: 'Plain words.' });
    expect(await decideBatchAction(batch({ decision: 'reject' }))).toEqual({ status: 'error', message: 'Plain words.', reload: true });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});
