import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { HistoryEntry } from '../../../server/admin/history';
import { HistoryFilters, HistoryList } from './history-list';

afterEach(cleanup);

const entry = (id: string, action: string, details: Record<string, unknown> = {}): HistoryEntry => ({
  id,
  at: new Date('2026-03-10T05:30:00Z'),
  action,
  actor: { id: 'u1', name: 'Priya' },
  entityType: 'product',
  entityId: 'p1',
  details,
  names: new Map([['p1', 'Silver Kada']]),
});

describe('the history list', () => {
  it('shows each entry with its time in India time, its kind, a sentence and the old and new values', () => {
    render(
      <HistoryList
        entries={[entry('a', 'stock.quantity_changed', { from: 5, to: 3 }), entry('b', 'product.published'), entry('c', 'something.new')]}
        olderHref={null}
        filtered={false}
      />,
    );
    const items = within(screen.getByRole('list', { name: 'History, newest first' })).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByText(/10 Mar 2026/)).toHaveAttribute('datetime', '2026-03-10T05:30:00.000Z');
    expect(within(items[0]!).getByText(/11:00 am/i)).toBeInTheDocument();
    expect(items[0]).toHaveTextContent('Stock');
    expect(items[0]).toHaveTextContent('Priya changed the stock of Silver Kada.');
    expect(within(items[0]!).getByRole('table')).toHaveTextContent('Quantity');
    expect(items[1]).toHaveTextContent('Priya published Silver Kada.');
    expect(within(items[1]!).queryByRole('table')).toBeNull();
    // An action this version does not know still shows, with no kind.
    expect(items[2]).toHaveTextContent('Priya made a change the history does not describe.');
  });

  it('links to older entries only when there are some', () => {
    const { rerender } = render(<HistoryList entries={[entry('a', 'product.published')]} olderHref="/admin/history?before=x" filtered={false} />);
    expect(screen.getByRole('link', { name: 'Older entries' })).toHaveAttribute('href', '/admin/history?before=x');
    rerender(<HistoryList entries={[entry('a', 'product.published')]} olderHref={null} filtered={false} />);
    expect(screen.queryByRole('link', { name: 'Older entries' })).toBeNull();
  });

  it('says plainly when there is nothing', () => {
    const { rerender } = render(<HistoryList entries={[]} olderHref={null} filtered={false} />);
    expect(screen.getByText('Nothing has been recorded yet.')).toBeInTheDocument();
    rerender(<HistoryList entries={[]} olderHref={null} filtered />);
    expect(screen.getByText('Nothing in the history matches.')).toBeInTheDocument();
  });
});

describe('the filters', () => {
  it('is a form that sends its choices in the address, with every field labelled', () => {
    render(
      <HistoryFilters
        kinds={['prices', 'products', 'stock', 'staff']}
        people={[{ id: 'u1', name: 'Priya' }]}
        shown={{ kind: 'stock', person: 'u1', from: '2026-03-01', to: '' }}
      />,
    );
    const form = screen.getByRole('search', { name: 'Filter the history' });
    expect(form).toHaveAttribute('method', 'get');
    expect(screen.getByLabelText('What')).toHaveValue('stock');
    expect(screen.getByLabelText('Who')).toHaveValue('u1');
    expect(screen.getByLabelText('From (India time)')).toHaveValue('2026-03-01');
    expect(screen.getByLabelText('To (India time)')).toHaveValue('');
    expect(within(screen.getByLabelText('What')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Everything',
      'Prices',
      'Products',
      'Stock',
      'People',
    ]);
  });
});
