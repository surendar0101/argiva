import Link from 'next/link';
import { AdminShell } from '../../../components/admin/admin-shell';
import styles from '../../../components/admin/admin.module.css';
import { ShowGuide } from '../../../components/admin/guide/show-guide';
import { explainChange, finalOf } from '../../../components/admin/playground/explain-change';
import { Refused } from '../../../components/admin/refused';
import { PIECE_STATE_LABELS } from '../../../lib/product-labels';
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
  const { kada, price, risen, gst, handSet, stock } = example;
  const weight = weightText(kada.weightCentigrams!);

  return (
    <AdminShell viewer={page.viewer} current="help" title="Help">
      <div className={help.help}>
        <p>
          The examples use made-up numbers. Try your own in the <Link href="/admin/playground">playground</Link>, which
          changes nothing real.
        </p>
        <p>
          Products, sizes, stock and prices can be entered now, starting on <Link href="/admin/products">Products</Link>. The
          Owner and Managers set prices; a Manager’s price waits for the Owner. Shoppers do not see any of these products yet.
          That comes in stage 4.
        </p>
        <p>
          To practise first, open <Link href="/admin/playground?tab=products">the Products tab of the playground</Link>. It
          follows the same rules, keeps everything on this device and changes nothing real. One difference: practice does not
          ask for or check a GST number, while the real Settings screen needs one before GST can be switched on.
        </p>

        <h2>By piece and by count</h2>
        <p>You choose one of these for each product. It says how you keep count of what you have.</p>
        <dl className={styles.details}>
          <div>
            <dt>By piece</dt>
            <dd>
              Every single item is entered on its own, with its own code (such as CODE-3), size and price, and often its own
              weight. A sold piece is marked sold. A code is never used again.
            </dd>
          </div>
          <div>
            <dt>By count</dt>
            <dd>Items of one size are alike. Each size has one price and a number in stock, which you change as it changes.</dd>
          </div>
        </dl>
        <p>The way of counting and of pricing can change only while the product is a draft with no pieces, stock or prices.</p>

        <h2>Piece rate and calculator</h2>
        <p>You also choose one of these for each product. It says where the price comes from.</p>
        <dl className={styles.details}>
          <div>
            <dt>Piece rate</dt>
            <dd>
              You type the price, for example {formatRupees(example.ring.finalPaise)} for a small item such as a toe ring. The
              silver rate and charges never change it. GST, when on at the time it is saved, is added to it.
            </dd>
          </div>
          <div>
            <dt>Calculator</dt>
            <dd>
              The price is worked out from the weight, the silver category’s rate and the charges. It is a suggestion until
              someone saves it, or types a different price over it. A weight is needed for each piece, or for each size of a
              product kept by count.
            </dd>
          </div>
        </dl>

        <h2>Restocking: what waits for the Owner and what does not</h2>
        <p>
          Everyday restocking does not wait for the Owner: changing a number in stock, adding pieces and marking a piece sold
          apply at once, for every role. What waits is a new price.
        </p>
        <ol className={styles.charges}>
          <li>
            Size 6 of a made-up piece-rate toe ring, kept by piece, has an approved price of{' '}
            {formatRupees(example.ring.finalPaise)}. A Catalog Editor adds {stock.added} pieces of size 6: each of the {stock.added} new pieces takes{' '}
            {formatRupees(stock.pieceRate.price!.finalPaise)} and is {PIECE_STATE_LABELS[stock.pieceRate.state]} at once.
            Nobody has to approve anything.
          </li>
          <li>
            The same Editor adds a made-up calculator kada of {weight} g, also kept by piece. It is {PIECE_STATE_LABELS[stock.calculator.state]}.
            The calculator suggests {formatRupees(price.finalPaise)}. If the Owner saves that price, the piece becomes
            available at once. If a Manager saves it, it goes to the Owner and the piece waits until it is approved.
          </li>
        </ol>
        <p>
          A piece-rate piece of a size with no approved price waits too. By count, a new number in stock keeps the size’s
          price.
        </p>

        <h2>Low stock</h2>
        <p>
          A product shows as low when it has the limit or fewer left. By count, each size is checked, so one size running
          out is enough. By piece, all the available pieces of the product are counted together. A product kept by piece shows
          only once it has had a piece. An archived product never shows.
        </p>
        <p>
          The limit starts at 1. The Owner or a Manager changes it for everything on the Lists screen. A product can have its
          own limit, in its details, which is used instead.
        </p>
        <p>
          For example, a product kept by piece has {stock.added} pieces. With {stock.added} pieces available and a limit of {stock.limit},
          it is {stock.lowBefore ? 'low' : 'not low'}. After {stock.sold} are sold, {stock.left} is left, so it{' '}
          {stock.lowAfter ? 'shows as low' : 'does not show as low'}.
        </p>

        <h2>Saved prices stay as they are</h2>
        <ul className={styles.charges}>
          <li>A later change to a silver rate, a charge, rounding or GST changes no saved price yet.</li>
          <li>
            Changing the weight of a calculator piece or size clears its price. The price was worked out from that weight, so
            a new one is needed. Changing the charges of one piece clears that piece’s price too.
          </li>
          <li>A Catalog Editor can never change a saved price or charges.</li>
          <li>
            If what a Manager’s price was worked out from changes before the Owner approves it, it cannot be approved and has
            to be sent again.
          </li>
        </ul>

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
          Saving a new rate does not change any saved product price. Reviewing and publishing product prices comes in a later
          stage.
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

        <h2>When there is no price</h2>
        <p>
          A calculated price needs both a weight and a silver rate. If either is missing there is no new price; nothing is
          guessed.
        </p>

        <h2>Who can do what</h2>
        <dl className={styles.details}>
          <div>
            <dt>Owner</dt>
            <dd>
              Changes categories, charges, settings and prices at once, approves or rejects Managers’ requests, and manages
              staff. Does everything with products, stock and lists.
            </dd>
          </div>
          <div>
            <dt>Manager</dt>
            <dd>
              Sends prices, and changes to categories and charge templates, to the Owner. What is sent takes effect only
              when the Owner approves it. A newer request for the same item replaces the earlier one. Edits products
              (including a product’s own charges), stock and lists, and archives and restores products, without approval.
              Some of those edits clear a saved price at once, without approval: changing the weight of a calculator piece
              or size, changing one piece’s charges, or removing a priced size.
            </dd>
          </div>
          <div>
            <dt>Catalog Editor</dt>
            <dd>
              Creates and edits draft products, but not the details of a published one. Adds pieces, changes numbers in
              stock and marks pieces sold, on live products too; the Owner or a Manager undoes a sale. Cannot set or send
              prices, change charges, archive, or manage lists. Looks at categories and uses the playground and this page.
            </dd>
          </div>
        </dl>

        <h2>Getting started</h2>
        <p>The guide on the Home page lists the first things to do for your role.</p>
        <ShowGuide show={showGuideAction} />
      </div>
    </AdminShell>
  );
}
