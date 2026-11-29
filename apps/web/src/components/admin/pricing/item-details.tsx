import type { ChargeLine } from '@argiva/pricing';
import { describeLine } from '../../../lib/change-view';
import { FINISH_LABELS, PURITY_LABELS } from '../../../lib/pricing-labels';
import { formatRupees } from '../../../lib/rupees';
import type { CategoryDraft } from '../../../server/admin/categories';
import type { TemplateDraft } from '../../../server/admin/templates';
import styles from '../admin.module.css';

/* A category or template for someone who may look but not change. */

function Facts({ facts }: { facts: [string, string][] }) {
  return (
    <dl className={styles.details}>
      {facts.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Charges({ lines }: { lines: ChargeLine[] }) {
  return (
    <>
      <h2>Charges</h2>
      {lines.length === 0 ? (
        <p>No charges.</p>
      ) : (
        <ol className={styles.charges}>
          {lines.map((line) => (
            <li key={line.id}>{describeLine(line)}</li>
          ))}
        </ol>
      )}
    </>
  );
}

export function CategoryDetails({ category }: { category: CategoryDraft }) {
  return (
    <>
      <Facts
        facts={[
          ['Silver rate per gram', formatRupees(category.ratePaisePerGram)],
          ['Purity', PURITY_LABELS[category.purity]],
          ['Purity checked', category.purityVerified ? 'Yes' : 'No'],
          ['Finish', FINISH_LABELS[category.finish]],
          ['Status', category.active ? 'Active' : 'Deactivated'],
        ]}
      />
      <Charges lines={category.lines} />
    </>
  );
}

export function TemplateDetails({ template }: { template: TemplateDraft }) {
  return (
    <>
      <Facts facts={[['Status', template.active ? 'Active' : 'Deactivated']]} />
      <Charges lines={template.lines} />
    </>
  );
}
