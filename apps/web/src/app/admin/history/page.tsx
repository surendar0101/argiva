import { AdminShell } from '../../../components/admin/admin-shell';
import { HistoryFilters, HistoryList } from '../../../components/admin/history/history-list';
import { Unavailable } from '../../../components/admin/pricing/unavailable';
import { Refused } from '../../../components/admin/refused';
import { isKind, kindsFor } from '../../../lib/history-kinds';
import { listHistory } from '../../../server/admin/history';
import { openAdminPage } from '../../../server/admin/open-admin';
import { isId } from '../../../server/admin/pricing-shared';

export const metadata = { title: 'History' };

type Query = Partial<Record<'kind' | 'person' | 'from' | 'to' | 'before', string | string[]>>;

/** One value from the address; anything else (missing, repeated) is nothing. */
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value.slice(0, 120) : '');
const day = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '');

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Query> }) {
  const page = await openAdminPage('audit.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const query = await searchParams;
  const kinds = kindsFor(page.viewer.role);
  // The address is the person's to edit. The service checks it again against their role in the database.
  const person = one(query.person);
  const shown = {
    kind: isKind(query.kind) && kinds.includes(query.kind) ? query.kind : '',
    person: isId(person) ? person : '',
    from: day(one(query.from)),
    to: day(one(query.to)),
  };
  const before = one(query.before);
  const result = await listHistory(page.viewer, {
    kind: shown.kind,
    userId: shown.person,
    from: shown.from,
    to: shown.to,
    before,
  });
  if (!result.ok && result.reason === 'forbidden') return <Refused viewer={page.viewer} />;

  const older = (marker: string) => {
    const params = new URLSearchParams({
      ...(shown.kind ? { kind: shown.kind } : {}),
      ...(shown.person ? { person: shown.person } : {}),
      ...(shown.from ? { from: shown.from } : {}),
      ...(shown.to ? { to: shown.to } : {}),
      before: marker,
    });
    return `/admin/history?${params.toString()}`;
  };

  return (
    <AdminShell viewer={page.viewer} current="history" title="History">
      <p>Who changed what, and when, newest first. This is a record only: nothing here can be changed. Times are India time.</p>
      {result.ok ? (
        <>
          <HistoryFilters kinds={kinds} people={result.people} shown={shown} />
          <HistoryList
            entries={result.entries}
            olderHref={result.next ? older(result.next) : null}
            filtered={Boolean(shown.kind || shown.person || shown.from || shown.to || before)}
          />
        </>
      ) : (
        <Unavailable message={result.message} />
      )}
    </AdminShell>
  );
}
