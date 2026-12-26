import Link from 'next/link';
import { PageHeader } from '../../../../components/admin/frame/page-header';
import styles from '../../../../components/admin/admin.module.css';
import { ShowGuide } from '../../../../components/admin/guide/show-guide';
import { explainChange, finalOf } from '../../../../components/admin/playground/explain-change';
import { Refused } from '../../../../components/admin/refused';
import { MAX_PHOTO_BYTES, MAX_PHOTOS } from '../../../../lib/photo-files';
import { PIECE_STATE_LABELS } from '../../../../lib/product-labels';
import { formatPercent, formatRupees, weightText } from '../../../../lib/rupees';
import { openAdminPage } from '../../../../server/admin/open-admin';
import { showGuideAction } from '../../guide/actions';
import { helpExamples } from './examples';
import help from './help.module.css';
import { LinkPending } from '../../../../components/admin/frame/waiting';

export const metadata = { title: 'Help' };

const money = (paise: number | null) => (paise === null ? 'No price' : formatRupees(paise));

export default async function HelpPage() {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const example = helpExamples();
  const { kada, price, risen, gst, handSet, stock } = example;
  const weight = weightText(kada.weightCentigrams!);

  return (
    <>
      <PageHeader title="Help" />
      <div className={help.help}>
        <p>
          The examples use made-up numbers. Try your own in <Link href="/admin/playground">Practice<LinkPending /></Link>, which
          changes nothing real.
        </p>
        <p>
          Products, sizes, stock and prices can be entered now, starting on <Link href="/admin/products">Products<LinkPending /></Link>. The
          Owner and Managers set prices; a Manager’s price waits for the Owner. Shoppers see a product once it is published.
        </p>
        <p>
          Each product can have up to {MAX_PHOTOS} photos of its own, and up to {MAX_PHOTOS} for each piece, added under Photos on the product’s page or in Quick add. They stay private to staff
          while the product is a draft; once it is published, shoppers see them. Only the Owner and Managers can publish a product, with the bar at the foot of its page, once nothing is
          missing, and unpublish it again.
        </p>
        <p>
          To practise first, open <Link href="/admin/playground?tab=products">the Products tab of Practice<LinkPending /></Link>. It
          follows the same rules and changes nothing real. What you practise stays on this device only and is cleared when you
          sign out. Photos you add in practice are shown from your device only: they are never uploaded and are gone when you leave the page. One difference: practice does not ask for or check a GST number, while the real Settings screen needs one before GST can be switched on.
        </p>

        <h2>Adding and changing a product</h2>
        <ul className={styles.charges}>
          <li>
            On <Link href="/admin/products">Products<LinkPending /></Link>, <strong>Add product</strong> opens one sheet: photos, name, category,
            code, silver, sizes, stock, price, description and care.
          </li>
          <li>
            A product then has one page: Photos, Basics, Sizes and stock, Price and More details. Words and ticks save by themselves. Stock,
            sizes, pieces and prices are saved with their own button.
          </li>
          <li>
            “Not saved” means the shop does not have it yet. Press Try again. Words and ticks you typed stay on this phone, so open
            the product again if you left it. Prices, stock rows and photos that are not saved yet do not stay: finish them before you close the
            page. Signing out removes everything not saved, and asks first.
          </li>
          <li>
            <strong>Preview</strong> shows the product as a customer would see it. Customers cannot see a preview.
          </li>
          <li>After Publish or Archive, <strong>Undo</strong> stays for 10 seconds.</li>
        </ul>

        <h2>All the same, or each one different</h2>
        <p>Under Sizes and stock you choose one of these for each product. It says how you keep count of what you have.</p>
        <dl className={styles.details}>
          <div>
            <dt>Each one is different</dt>
            <dd>
              Every single item is entered on its own, with its own code (such as CODE-3), size and price, and often its own
              weight. A sold piece is marked sold. A code is never used again.
            </dd>
          </div>
          <div>
            <dt>All the same</dt>
            <dd>Items of one size are alike. Each size has one price and a number in stock, which you change as it changes.</dd>
          </div>
        </dl>
        <p>This choice, and how the price is set, can change only while the product is a draft with no pieces, stock or prices.</p>
        <p>Quick add makes products that are all the same. For one-off pieces, set How many to 0 with no price, then choose Save draft and open the full page.</p>

        <h2>Typing a price, or working it out from the weight</h2>
        <p>You also choose one of these for each product, under More details. It says where the price comes from.</p>
        <dl className={styles.details}>
          <div>
            <dt>I type the price</dt>
            <dd>
              You type the price, for example {formatRupees(example.ring.finalPaise)} for a small item such as a toe ring. The
              silver rate and charges never change it. GST, when on at the time it is saved, is added to it.
            </dd>
          </div>
          <div>
            <dt>Work it out from the weight</dt>
            <dd>
              The price is worked out from the weight, the silver category’s rate and the charges. It is a suggestion until
              someone saves it, or types a different price over it. A weight is needed for each piece, or for each size of a
              product where all are the same.
            </dd>
          </div>
        </dl>

        <h2>Photos and publishing</h2>
        <ul className={styles.charges}>
          <li>
            A product has up to {MAX_PHOTOS} photos, and each piece up to {MAX_PHOTOS} more. The first photo is the main one. Each photo has a
            description that is read aloud to people who cannot see it. JPEG, PNG or WebP, up to {MAX_PHOTO_BYTES / (1024 * 1024)} MB each.
          </li>
          <li>
            Photos of a draft are private to staff. Once the product is published, shoppers see its photos.
          </li>
          <li>
            A Catalog Editor can add and change photos while a product is a draft. Once it is published, only the Owner and
            Managers can change its details or photos; an Editor can still restock.
          </li>
          <li>
            The Owner and Managers publish a product when the bar at the foot of its page shows nothing missing: a name, a code, a
            category, a product photo, the silver details, a description, care instructions, and a priced size or an available
            piece.
          </li>
          <li>
            A published product must keep those items. A change that would take one away, such as removing its last product
            photo, is refused and names the item. Unpublish it first. Losing a price or stock is allowed.
          </li>
          <li>Archiving a product unpublishes it. Bring back as a draft restores it later.</li>
          <li>If a price changed since you saw it, Publish says so and publishes nothing. Check the price, then publish again.</li>
        </ul>

        <h2>Restocking: what waits for the Owner and what does not</h2>
        <p>
          Everyday restocking does not wait for the Owner: changing a number in stock, adding pieces and marking a piece sold
          apply at once, for every role. What waits is a new price.
        </p>
        <ol className={styles.charges}>
          <li>
            Size 6 of a made-up toe ring with a typed price, each one different, has an approved price of{' '}
            {formatRupees(example.ring.finalPaise)}. A Catalog Editor adds {stock.added} pieces of size 6: each of the {stock.added} new pieces takes{' '}
            {formatRupees(stock.pieceRate.price!.finalPaise)} and is {PIECE_STATE_LABELS[stock.pieceRate.state]} at once.
            Nobody has to approve anything.
          </li>
          <li>
            The same Editor adds a made-up kada of {weight} g, priced from its weight and also each one different. It is {PIECE_STATE_LABELS[stock.calculator.state]}.
            The shop suggests {formatRupees(price.finalPaise)}. If the Owner saves that price, the piece becomes
            available at once. If a Manager saves it, it goes to the Owner and the piece waits until it is approved.
          </li>
        </ol>
        <p>
          With a typed price, a new piece of a size with no approved price waits too. Where all are the same, a new number in stock keeps the
          size’s price.
        </p>

        <h2>Low stock</h2>
        <p>
          A product shows as low when it has the limit or fewer left. Where all are the same, each size is checked, so one size running
          out is enough. Where each one is different, all the available pieces of the product are counted together, and the product shows
          only once it has had a piece. An archived product never shows.
        </p>
        <p>
          The limit starts at 1. The Owner or a Manager changes it for everything on the Size lists and tags screen. A product can have its
          own limit, under More details, which is used instead.
        </p>
        <p>
          For example, a product whose pieces are each different has {stock.added} pieces. With {stock.added} pieces available and a limit of {stock.limit},
          it is {stock.lowBefore ? 'low' : 'not low'}. After {stock.sold} are sold, {stock.left} is left, so it{' '}
          {stock.lowAfter ? 'shows as low' : 'does not show as low'}.
        </p>

        <h2>Saved prices stay as they are</h2>
        <ul className={styles.charges}>
          <li>A later change to a silver rate, a charge, rounding or GST changes no saved price yet.</li>
          <li>
            Changing the weight of a piece or size priced from its weight clears its price. The price was worked out from that weight, so
            a new one is needed. Changing the charges of one piece clears that piece’s price too.
          </li>
          <li>
            Only the Owner can make a change that clears or removes a saved price. A Manager or Catalog Editor is told to
            ask the Owner. That covers the weight of a piece or size priced from its weight, one piece’s charges and removing a priced
            size.
          </li>
          <li>A price that is only waiting for approval is not a saved price.</li>
          <li>While a price for a size waits for the Owner, a Manager or Catalog Editor cannot change that size’s weight.</li>
          <li>A Catalog Editor can never change a saved price or charges.</li>
          <li>
            If what a Manager’s price was worked out from changes before the Owner approves it, it cannot be approved and has
            to be sent again.
          </li>
        </ul>

        <h2>How a price is worked out from the weight</h2>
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
          A new rate changes no price by itself. You see each new price and publish it (see the next part).
        </p>

        <h2>Changing the silver rate in three steps</h2>
        <p>
          Open <Link href="/admin/prices">Prices<LinkPending /></Link>, then <strong>Rate change</strong>. The Owner and Managers can open it.
        </p>
        <ol className={styles.charges}>
          <li>
            <strong>Rate.</strong> Type only the rates that changed. The Owner’s rate is saved when they press <em>Next: check prices</em>. A
            Manager’s rate is not saved yet: it goes to the Owner together with the prices. If one is already waiting, this step says so.
            Sending more prices at the same rate in the same browser tab adds them to the same card.
          </li>
          <li>
            <strong>Check.</strong> Each price that would change is listed with the price now and the new one. A worked-out price is ticked.
            One marked <em>Typed by hand</em> is not, and neither is a price already waiting for the Owner. For one typed by hand, choose <em>Keep my price</em> (your typed price, worked out again with today’s settings)
            or <em>Use worked-out price</em>, then tick it. A change over 15% says “Big change. Check it.” The buttons and filters above the
            list never change a tick.
          </li>
          <li>
            <strong>Publish</strong>, or <strong>Send</strong> for a Manager. Read the summary, then confirm. The Owner’s prices show in the shop
            at once, and there is no undo. A price that changed while you were looking, or whose piece was sold, is left as it was and named,
            and the rest go ahead. More than 200 go in groups of 200.
          </li>
        </ol>
        <p>
          <strong>why?</strong> beside a price shows the sums behind it and the product’s tile as the shop would show it.
        </p>
        <p>
          Saving a rate, charge, rounding or GST changes no saved price. After a change to charges, rounding or GST, the same check lists the
          prices that no longer match. Today and the menu show how many there are.
        </p>

        <h2>Approving a Manager’s prices</h2>
        <p>
          Prices a Manager sends together wait on Today as one card, with the new rate if there is one. The Owner can approve them all, look at
          each, or send them back. A new rate is applied first: if it can no longer be applied, none of the prices with it are approved. A price
          that no longer matches is left out and stays waiting. If a card says a newer request asks for the same silver rate, approve the newer
          one first.
        </p>

        <h2>Changing many prices at once</h2>
        <p>
          On <Link href="/admin/prices?tab=many">Prices, Change many<LinkPending /></Link>, tick prices you typed and raise or lower them by an
          amount in rupees or a percentage, or type a new price into a row. A percentage follows your rounding rule; a typed price is used exactly
          as typed. With GST on, the changes and typed prices are before GST. The new price, as the customer pays it, shows before anything is
          published. A price worked out from the weight is changed in Rate change instead.
        </p>
        <p>
          You can also start from the product list: press <strong>Select</strong>, tick products, then <strong>Change prices</strong>.
        </p>

        <h2>Offers</h2>
        <ul className={styles.charges}>
          <li>
            To put several products on offer, open <Link href="/admin/products">Products<LinkPending /></Link>, press <strong>Select</strong>, tick
            them, then <strong>Put on offer</strong>. Type the percent off and the dates, check what each price becomes, then confirm.
          </li>
          <li>
            An offer on one size or piece is made on the product page, under More details, Offers and charges. It is a price before GST, which must
            be lower than the normal price.
          </li>
          <li>
            Dates are whole days in India time. Leave the end empty to run until you remove it. An offer that has not started or has ended does
            nothing, and no one has to switch it off.
          </li>
          <li>Each item has one offer. Saving a new one replaces it. A piece’s offer beats its size’s, and a size’s beats the whole product’s.</li>
          <li>The Owner’s offers apply at once. A Manager’s are sent to the Owner to approve. A Catalog Editor can only look.</li>
          <li>
            <Link href="/admin/prices?tab=offers">Prices, Offers<LinkPending /></Link> lists offers that are running, upcoming or ended, and ends
            them. Shoppers see an offer while it runs, with the normal price struck through.
          </li>
        </ul>

        <h2>History</h2>
        <p>
          <Link href="/admin/history">History<LinkPending /></Link> lists changes to rates, prices, offers and approvals: what changed, who did it and
          when, in India time. The Owner and Managers can open it.
        </p>
        <p>
          You can practise all of this first on{' '}
          <Link href="/admin/playground?tab=products&view=prices">Prices in Practice<LinkPending /></Link>. It uses made-up products, and nothing
          real changes.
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
          {formatRupees(gst.chosenPaise)} and the total is rounded to the nearest whole rupee: {formatRupees(gst.finalPaise)}.
        </p>
        <p>The rounding step above shapes suggested prices only. It does not change the total after GST.</p>

        <h2>A price typed over a worked-out one</h2>
        <p>
          You may type a price in place of the worked-out one. Say you set {money(finalOf(handSet.before))} and the rate
          then rises: your price stays {money(finalOf(handSet.after))}, although the worked-out price is now{' '}
          {money(finalOf(handSet.proposed))}. In Rate change, a price like this is marked <em>Typed by hand</em> and left
          unticked, so it only changes if you tick it.
        </p>

        <h2>When there is no price</h2>
        <p>
          A worked-out price needs both a weight and a silver rate. If either is missing there is no new price; nothing is
          guessed.
        </p>

        <h2>Who can do what</h2>
        <dl className={styles.details}>
          <div>
            <dt>Owner</dt>
            <dd>
              Changes categories, charges, settings and prices at once, approves or rejects Managers’ requests, and manages
              staff. Does everything with products, stock, size lists and tags, and publishes products.
            </dd>
          </div>
          <div>
            <dt>Manager</dt>
            <dd>
              Sends prices, and changes to categories and charge templates, to the Owner. What is sent takes effect only
              when the Owner approves it. A newer request for the same item replaces the earlier one. Edits products
              (including a product’s own charges), stock, size lists and tags, publishes, unpublishes, archives and restores products, without approval.
              Cannot make a change that clears or removes a saved price: asks the Owner to make it.
            </dd>
          </div>
          <div>
            <dt>Catalog Editor</dt>
            <dd>
              Creates and edits draft products and their photos, but not the details or photos of a published one. Adds pieces, changes numbers in
              stock and marks pieces sold, on live products too; the Owner or a Manager undoes a sale. Cannot set or send
              prices, change charges, archive, or manage size lists and tags. Looks at categories and uses Practice and this page.
            </dd>
          </div>
        </dl>

        <h2>Getting started</h2>
        <p>The guide on Today lists the first things to do for your role.</p>
        <ShowGuide show={showGuideAction} />
      </div>
    </>
  );
}
