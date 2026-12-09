/** What `missingForPublishing` finds, said as things to do and where. */
import { missingForPublishing, type PublishItem, type PublishView } from '@argiva/domain';

const TO_DO: Record<Exclude<PublishItem, 'priced_stock'>, string> = {
  name: 'Add a name (step 1).',
  code: 'Add a product code (step 1).',
  category: 'Choose a shop category (step 1).',
  photo: 'Add at least one product photo (step 2). A photo of a single piece does not count.',
  silver: 'Record the silver composition (step 1).',
  description: 'Add a description (step 1).',
  care: 'Add care instructions (step 1).',
};

function priceAndStock({ tracking, sizes }: PublishView): string {
  if (tracking === 'piece') {
    return 'Have at least one available piece: add pieces (step 3) and give them an approved price (step 4).';
  }
  return sizes.length
    ? 'Give at least one size an approved price (step 4).'
    : 'Choose at least one size (step 3) and give it an approved price (step 4).';
}

export const stillMissing = (product: PublishView): string[] =>
  missingForPublishing(product).map((item) => (item === 'priced_stock' ? priceAndStock(product) : TO_DO[item]));
