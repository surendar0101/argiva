import type { CategoryView } from '../../../server/admin/categories';
import type { SizeListView, TagView } from '../../../server/admin/lists';
import type { ShopCategory } from '../../../server/admin/product-reads';

/** What the details step offers to choose from. */
export interface ProductChoices {
  categories: ShopCategory[];
  silver: CategoryView[];
  sizeLists: SizeListView[];
  occasions: TagView[];
  styles: TagView[];
}
