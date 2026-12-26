/** A waiting request set out for the approvals list, for Today and for practice. */
import { categoryChanges, offerChanges, priceChanges, templateChanges } from '../../../lib/change-view';
import { formatWhen } from '../../../lib/when';
import { priceText } from '../products/price-views';
import type { PendingRequest } from '../../../server/admin/change-requests';
import type { ApprovalView } from './approval-list';

export function approvalView(request: PendingRequest): ApprovalView {
  const common = {
    id: request.id,
    kind: request.targetType,
    name: request.name,
    requestedBy: request.requestedBy.name,
    when: formatWhen(request.createdAt),
    stale: request.stale,
    nameTaken: request.nameTaken,
    batchId: request.batchId,
  };
  switch (request.targetType) {
    case 'silver_category':
      return {
        ...common,
        isNew: request.targetId === null,
        rows: categoryChanges(request.before, request.after),
        ...(request.before ? { rate: { before: request.before.ratePaisePerGram, after: request.after.ratePaisePerGram } } : {}),
      };
    case 'charge_template':
      return { ...common, isNew: request.targetId === null, rows: templateChanges(request.before, request.after) };
    case 'product_offer':
    case 'size_offer':
    case 'piece_offer':
      return {
        ...common,
        target: request.target,
        productCode: request.product.code,
        removes: request.removes,
        ...(request.normal ? { normalText: priceText(request.normal) } : {}),
        isNew: request.before === null,
        unreadable: request.after === null && !request.removes,
        rows: request.after === null && !request.removes ? [] : offerChanges(request.before, request.after),
      };
    default:
      return {
        ...common,
        target: request.target,
        productCode: request.product.code,
        waitingPieces: request.waitingPieces,
        ...(request.overtaken ? { overtaken: true } : {}),
        isNew: request.before === null,
        unreadable: request.after === null,
        ...(request.before && request.after ? { amounts: { before: request.before.finalPaise, after: request.after.finalPaise } } : {}),
        rows: request.after ? priceChanges(request.before, request.after) : [],
      };
  }
}
