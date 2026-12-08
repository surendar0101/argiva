/** The lists screen's forms, for the real screen and practice. */
import type { SizeListView, TagKind, TagView } from '../../../server/admin/lists';
import styles from '../admin.module.css';
import { SizeListForm, TagForm } from './list-forms';
import type { FormAction } from './step-form';

function Tags({ kind, title, tags, save }: { kind: TagKind; title: string; tags: TagView[]; save: FormAction }) {
  return (
    <>
      <h2>{title}</h2>
      <ul className={styles.people}>
        {tags.map((tag) => (
          <li key={tag.id} className={styles.card}>
            <TagForm action={save} kind={kind} tag={tag} />
          </li>
        ))}
        <li className={styles.card}>
          <TagForm action={save} kind={kind} />
        </li>
      </ul>
    </>
  );
}

export function ListsPanel({
  lists,
  saveSizeList,
  saveTag,
}: {
  lists: { sizeLists: SizeListView[]; occasions: TagView[]; styles: TagView[] };
  saveSizeList: FormAction;
  saveTag: FormAction;
}) {
  return (
    <>
      <h2>Size lists</h2>
      <p>For example ring sizes. A product uses one list and ticks the sizes you make.</p>
      <ul className={styles.people}>
        {lists.sizeLists.map((list) => (
          <li key={list.id} className={styles.card}>
            <h3>{list.name}</h3>
            <SizeListForm action={saveSizeList} list={list} />
          </li>
        ))}
        <li className={styles.card}>
          <h3>New size list</h3>
          <SizeListForm action={saveSizeList} />
        </li>
      </ul>
      <Tags kind="occasion" title="Occasions" tags={lists.occasions} save={saveTag} />
      <Tags kind="style" title="Styles" tags={lists.styles} save={saveTag} />
    </>
  );
}
