import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reloadPage } from '../navigate';
import type { DecisionState } from '../form-state';
import { ApprovalList, type ApprovalView } from './approval-list';

vi.mock('../navigate', () => ({ reloadPage: vi.fn() }));

const request: ApprovalView = {
  id: 'r1',
  kind: 'silver_category',
  name: 'Hand-made',
  isNew: false,
  requestedBy: 'Meena',
  when: '27 Nov 2026, 3:00 pm',
  stale: false,
  nameTaken: false,
  rows: [
    { label: 'Silver rate per gram', before: '₹100', after: '₹110', change: 'Changed' },
    { label: 'Charge “Polish”', before: null, after: 'Polish: ₹50 fixed amount; hidden from customers', change: 'Added' },
    { label: 'Finish', before: 'Plain', after: 'Plain', change: null },
  ],
};
const second: ApprovalView = { ...request, id: 'r2', name: 'Cast', isNew: true, kind: 'charge_template' };

type Action = (data: FormData) => Promise<DecisionState>;
const action = (state: DecisionState = { status: 'success', requestId: 'r1', message: 'Approved. “Hand-made” is changed.' }) =>
  vi.fn<Action>().mockResolvedValue(state);
const card = (name: RegExp) => within(screen.getByRole('listitem', { name }));
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ApprovalList for the Owner', () => {
  it('shows who asked and the old and new values, marked in words', () => {
    render(<ApprovalList requests={[request, second]} canDecide action={action()} />);
    const first = card(/Change to category: Hand-made/);
    expect(first.getByText(/Asked by Meena on 27 Nov 2026/)).toBeInTheDocument();
    const table = within(first.getByRole('table', { name: /Hand-made/ }));
    expect(table.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['What', 'Old', 'New']);
    const rate = table.getByRole('row', { name: /Silver rate per gram/ });
    expect(rate).toHaveTextContent('Changed');
    expect(rate).toHaveTextContent('₹100');
    expect(rate).toHaveTextContent('₹110');
    expect(table.getByRole('row', { name: /Polish/ })).toHaveTextContent('Nothing');
    expect(table.getByRole('row', { name: /Finish/ })).not.toHaveTextContent(/Changed|Added/);
    expect(screen.getByRole('listitem', { name: /New charge template: Cast/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Note about Hand-made')).toHaveAccessibleDescription(/optional/i);
  });

  it('approves with the note', async () => {
    const decide = action();
    const view = render(<ApprovalList requests={[request]} canDecide action={decide} />);
    await userEvent.type(screen.getByLabelText('Note about Hand-made'), 'Looks right');
    await click('Approve the change to Hand-made');
    await waitFor(() => expect(decide).toHaveBeenCalled());
    expect(Object.fromEntries(decide.mock.calls[0]![0])).toEqual({ requestId: 'r1', decision: 'approve', note: 'Looks right' });
    // The request leaves the list; the answer stays, announced and focused.
    view.rerender(<ApprovalList requests={[]} canDecide action={decide} />);
    await waitFor(() => expect(screen.getByText('Approved. “Hand-made” is changed.')).toHaveFocus());
    expect(screen.getByText('Nothing is waiting for your approval.')).toBeInTheDocument();
  });

  it('rejects', async () => {
    const decide = action({ status: 'success', requestId: 'r1', message: 'Rejected. Nothing changed.' });
    render(<ApprovalList requests={[request]} canDecide action={decide} />);
    await click('Reject the change to Hand-made');
    expect(await screen.findByText('Rejected. Nothing changed.')).toBeInTheDocument();
    expect(decide.mock.calls[0]![0].get('decision')).toBe('reject');
  });

  it.each([
    [{ stale: true }, /changed after the request was made/i],
    [{ nameTaken: true }, /name is already used/i],
  ])('says why %j cannot be approved and offers only to reject it', (flags, why) => {
    render(<ApprovalList requests={[{ ...request, ...flags }]} canDecide action={action()} />);
    expect(screen.getByText(why)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject the change to Hand-made' })).toBeInTheDocument();
  });

  it('puts a note problem beside the note', async () => {
    const decide = action({ status: 'error', requestId: 'r1', message: 'Keep the note to 500 characters.', field: 'note' });
    render(<ApprovalList requests={[request, second]} canDecide action={decide} />);
    await click('Reject the change to Hand-made');
    const note = screen.getByLabelText('Note about Hand-made');
    await waitFor(() => expect(note).toHaveFocus());
    expect(note).toHaveAttribute('aria-invalid', 'true');
    expect(note).toHaveAccessibleDescription(/500 characters/);
    expect(screen.getByLabelText('Note about Cast')).not.toHaveAttribute('aria-invalid');
  });

  it('keeps the note and offers to reload when the request was already decided', async () => {
    const decide = action({ status: 'error', requestId: 'r1', message: 'This request has already been approved or rejected.', reload: true });
    const view = render(<ApprovalList requests={[request]} canDecide action={decide} />);
    await userEvent.type(screen.getByLabelText('Note about Hand-made'), 'Too high');
    await click('Approve the change to Hand-made');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    expect(screen.getByLabelText('Note about Hand-made')).toHaveValue('Too high');
    // Even if the page is drawn again without the request, the message and the note are still there.
    view.rerender(<ApprovalList requests={[]} canDecide action={decide} />);
    expect(screen.getByRole('alert')).toHaveTextContent('already been approved or rejected');
    expect(screen.getByText(/Your note was not saved: Too high/)).toBeInTheDocument();
    await click('Reload this page');
    expect(reloadPage).toHaveBeenCalled();
  });
});

describe('a note problem for a request that has left the list', () => {
  it('is still shown', async () => {
    const decide = action({ status: 'error', requestId: 'r1', message: 'Keep the note to 500 characters.', field: 'note' });
    const view = render(<ApprovalList requests={[request]} canDecide action={decide} />);
    await click('Reject the change to Hand-made');
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    view.rerender(<ApprovalList requests={[]} canDecide action={decide} />);
    expect(screen.getByRole('alert')).toHaveTextContent('500 characters');
  });
});

describe('ApprovalList for a Manager', () => {
  it('shows what is waiting, with no way to decide', () => {
    render(<ApprovalList requests={[request]} canDecide={false} action={action()} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('says when nothing is waiting', () => {
    render(<ApprovalList requests={[]} canDecide={false} action={action()} />);
    expect(screen.getByText('Nothing is waiting for the Owner.')).toBeInTheDocument();
  });
});

describe('ApprovalList for a Manager, with a request that cannot be approved', () => {
  it.each([
    [{ stale: true }, /changed after the request was made, so it can no longer be approved\. Send the change again\./],
    [{ nameTaken: true }, /name is already used by another category, so this cannot be approved\. Send the change again with a different name\./],
    [{ stale: true, nameTaken: true }, /Send the change again with a different name\./],
  ])('tells them to send it again (%j), never to wait or reject', (flags, words) => {
    render(<ApprovalList requests={[{ ...request, ...flags }]} canDecide={false} action={action()} />);
    const only = screen.getByRole('listitem', { name: /Hand-made/ });
    expect(only).toHaveTextContent(words);
    expect(only).not.toHaveTextContent(/Waiting for the Owner|Reject/);
  });

  it('still says a request that can be approved is waiting', () => {
    render(<ApprovalList requests={[request]} canDecide={false} action={action()} />);
    expect(screen.getByText('Waiting for the Owner.')).toBeInTheDocument();
  });
});

describe('ApprovalList with price requests', () => {
  const price: ApprovalView = {
    ...request,
    id: 'p1',
    kind: 'size_price',
    name: 'Kada',
    target: 'Size 12',
    isNew: false,
    rows: [{ label: 'Final amount', before: '₹800', after: '₹1,300', change: 'Changed' }],
  };

  it('names the product and the size or piece, with the old and new price', () => {
    render(
      <ApprovalList
        requests={[price, { ...price, id: 'p2', kind: 'piece_price', target: 'Piece KADA-3', isNew: true }]}
        canDecide
        action={action()}
      />,
    );
    const first = card(/^Price change: Kada, Size 12/);
    expect(first.getByRole('row', { name: /Final amount/ })).toHaveTextContent(/₹800.*₹1,300/);
    expect(screen.getByRole('listitem', { name: /^New price: Kada, Piece KADA-3/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve the change to Kada, Size 12' })).toBeInTheDocument();
  });

  it('says why an out-of-date price cannot be approved', () => {
    render(<ApprovalList requests={[{ ...price, stale: true }]} canDecide action={action()} />);
    expect(card(/Kada/).getByText(/worked out from .*has changed since the request/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
  });
});

describe('ApprovalList: what a price card tells the Owner', () => {
  const price: ApprovalView = { ...request, id: 'p1', kind: 'size_price', name: 'Toe ring', target: 'Size 6', productCode: 'TR-1' };

  it('shows the product code and how many waiting pieces will become available', () => {
    render(<ApprovalList requests={[{ ...price, waitingPieces: 3 }]} canDecide action={action()} />);
    const only = card(/Toe ring/);
    expect(only.getByText(/Product code TR-1/)).toBeInTheDocument();
    expect(only.getByText('Approving also puts 3 waiting pieces of this size on sale at this price.')).toBeInTheDocument();
  });

  it('counts one piece in the singular, and says nothing when none are waiting', () => {
    const view = render(<ApprovalList requests={[{ ...price, waitingPieces: 1 }]} canDecide action={action()} />);
    expect(screen.getByText('Approving also puts 1 waiting piece of this size on sale at this price.')).toBeInTheDocument();
    view.rerender(<ApprovalList requests={[{ ...price, waitingPieces: 0 }]} canDecide action={action()} />);
    expect(screen.queryByText(/waiting piece/)).not.toBeInTheDocument();
  });

  it('says a price that cannot be read, and offers only to reject it', () => {
    render(<ApprovalList requests={[{ ...price, stale: true, rows: [], unreadable: true }]} canDecide action={action()} />);
    expect(screen.getByText(/The requested price cannot be read/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Reject/ })).toBeInTheDocument();
  });
});
