import Link from 'next/link';
import { AdminShell } from '../../../components/admin/admin-shell';
import styles from '../../../components/admin/admin.module.css';
import { ShowGuide } from '../../../components/admin/guide/show-guide';
import { explainChange, finalOf } from '../../../components/admin/playground/explain-change';
import { Refused } from '../../../components/admin/refused';
import { formatPercent, formatRupees, weightText } from '../../../lib/rupees';
import { openAdminPage } from '../../../server/admin/open-admin';
import { showGuideAction } from '../guide/actions';
import { helpExamples } from './examples';
import help from './help.module.css';

export const metadata = { title: 'Help' };

const money = (paise: number | null) => (paise === null ? 'No price' : formatRupees(paise));

export default async function HelpPage() {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const example = helpExamples();
  const { kada, price, risen, gst, handSet } = example;
  const weight = weightText(kada.weightCentigrams!);

  return (
    <AdminShell viewer={page.viewer} current="help" title="Help">
      <div className={help.help}>
        <p>
          The examples use made-up numbers. Try your own in the <Link href="/admin/playground">playground</Link>, which
          changes nothing real.
        </p>

        <h2>How a calculator price is worked out</h2>
        <p>
          A piece weighs {weight} g. Its silver category has a made-up rate of {formatRupees(kada.ratePaisePerGram!)} per
          gram, a design charge and a making charge.
        </p>
        <ol className={styles.charges}>
          <li>
            Silver: {formatRupees(price.silverValuePaise!)} ({weight} g × {formatRupees(kada.ratePaisePerGram!)} per gram)
          </li>
          {price.lines.map((line) => (
            <li key={line.id}>
              {line.name}: {formatRupees(line.amountPaise)} ({line.explanation})
            </li>
          ))}
          <li>
            Total {formatRupees(price.subtotalPaise!)}, rounded to the nearest rupee: {formatRupees(price.finalPaise)}
          </li>
        </ol>
        <p>Charges are worked out in order. A percentage can be of the silver value alone, or also of the charges above it.</p>

        <h2>When the silver rate changes</h2>
        <p>
          At {formatRupees(11000)} per gram the same piece comes to {formatRupees(risen.finalPaise)}.{' '}
          {explainChange(example.rise)}
        </p>
        <p>
          Saving a new rate does not change any price in the shop by itself. Reviewing and publishing product prices comes
          in a later stage.
        </p>

        <h2>Rounding</h2>
        <table className={help.table}>
          <caption>Rounding {formatRupees(risen.subtotalPaise!)}</caption>
          <thead>
            <tr>
              <th scope="col">Step</th>
              <th scope="col">To the nearest</th>
              <th scope="col">Always up</th>
            </tr>
          </thead>
          <tbody>
            {example.rounding.map((row) => (
              <tr key={row.stepPaise}>
                <th scope="row">{formatRupees(row.stepPaise)}</th>
                <td>{formatRupees(row.nearest)}</td>
                <td>{formatRupees(row.up)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>To the nearest step, exactly half a step goes up. A price above zero never rounds to zero.</p>

        <h2>GST</h2>
        <p>
          GST is off until the Owner switches it on in settings. At an example rate of {formatPercent(example.gstRate)}{' '}
          (confirm yours with your accountant), GST {formatRupees(gst.gstPaise)} is added to{' '}
          {formatRupees(gst.chosenPaise)} and the total is rounded: {formatRupees(gst.finalPaise)}.
        </p>
        <p>With a large rounding step, the rounded total can be well away from price plus GST.</p>

        <h2>A price typed over a calculated one</h2>
        <p>
          You may type a price in place of the calculated one. Say you set {money(finalOf(handSet.before))} and the rate
          then rises: your price stays {money(finalOf(handSet.after))}, although the calculated price is now{' '}
          {money(finalOf(handSet.proposed))}. When prices are reviewed, a price like this will be marked as hand-set and left
          unticked, so it only changes if you tick it.
        </p>

        <h2>Piece rate</h2>
        <p>
          Small pieces such as toe rings can have a typed price, for example {formatRupees(example.ring.finalPaise)}. The
          silver rate and charges never change it. GST, when on, is added to it.
        </p>

        <h2>When there is no price</h2>
        <p>
          A calculated price needs both a weight and a silver rate. If either is missing there is no new price; nothing is
          guessed.
        </p>

        <h2>Who can do what</h2>
        <dl className={styles.details}>
          <div>
            <dt>Owner</dt>
            <dd>Changes categories, charges and settings at once, approves or rejects Managers’ requests, and manages staff.</dd>
          </div>
          <div>
            <dt>Manager</dt>
            <dd>
              Sends changes to categories and charge templates to the Owner. Nothing changes until the Owner approves it. A
              newer request for the same item replaces the earlier one.
            </dd>
          </div>
          <div>
            <dt>Catalog Editor</dt>
            <dd>Looks at categories and charges, and uses the playground and this page.</dd>
          </div>
        </dl>

        <h2>Getting started</h2>
        <p>The guide on the Home page lists the first things to do for your role.</p>
        <ShowGuide show={showGuideAction} />
      </div>
    </AdminShell>
  );
}
