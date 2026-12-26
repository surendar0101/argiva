import { formatWhen } from '../../../lib/when';
import { ProductLink } from '../../../modules/products/nav';
import type { PendingRequest } from '../../../server/admin/change-requests';
import type { PendingFor } from '../../../server/admin/pending-for';
import styles from '../admin.module.css';
import { Unavailable } from './unavailable';
import { LinkPending } from '../frame/waiting';

/*
 * Said on an item's page about a change to it that has not been decided. The form below may hold
 * values that were typed or sent and are not in use, so nothing here calls them the values in use.
 */

const today = (words: string) => (
  <ProductLink className={styles.cardLink} href="/admin">
    {words}<LinkPending />
  </ProductLink>
);

function PendingNotice({ request, own, canDecide }: { request: PendingRequest; own: boolean; canDecide: boolean }) {
  const asked = `A change to this, asked by ${request.requestedBy.name} on ${formatWhen(request.createdAt)},`;
  const why = request.stale
    ? 'this was changed after it was asked for'
    : request.nameTaken
      ? 'the name it asks for is already used'
      : null;
  if (why) {
    return (
      <div className={styles.notice}>
        <p>
          {asked} can no longer be approved, because {why}.
        </p>
        {canDecide ? (
          <p>{today('Reject it on Today')}.</p>
        ) : (
          <p>{request.nameTaken ? 'Send the change again with a different name.' : 'Send the change again.'}</p>
        )}
      </div>
    );
  }
  return (
    <div className={styles.notice}>
      <p>{asked} is waiting for the Owner.</p>
      {canDecide ? (
        <>
          <p>
            Nothing in the form below is in use until you save it. If you save a change here first, the waiting one can no
            longer be approved.
          </p>
          {'batchRate' in request && request.batchRate ? (
            <p>
              It was sent with a new silver rate, so it is approved with its batch.{' '}
              {today('Approve or send back the batch on Today')}.
            </p>
          ) : (
            <p>{today('Approve or reject it on Today')}.</p>
          )}
        </>
      ) : (
        <>
          <p>Nothing in the form below is in use until it is saved and the Owner approves it.</p>
          <p>
            Saving different values replaces the waiting change. Saving the values in use now{' '}
            {own ? 'withdraws it.' : 'leaves it waiting, because someone else asked for it.'}
          </p>
          <p>{today('Compare the old and new values on Today')}.</p>
        </>
      )}
    </div>
  );
}

/** The waiting change, if there is one; or that it could not be checked. */
export function PendingState({ pending, canDecide }: { pending: PendingFor; canDecide: boolean }) {
  if (!pending.ok) return <Unavailable message="Whether a change is waiting for approval could not be checked." />;
  return pending.request ? <PendingNotice request={pending.request} own={pending.own} canDecide={canDecide} /> : null;
}
