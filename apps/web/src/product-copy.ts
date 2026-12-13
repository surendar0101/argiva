/**
 * Product page wording, copied word for word from docs/brand-content.md.
 * Each entry names its source section. Nothing here is invented: product-copy.test.ts
 * checks every string against that file.
 */
export const productCopy = {
  // Section 8, "Caring for Your Silver Jewellery": the five care lines.
  careDefault: [
    'Store your jewellery in a clean, dry place, preferably in a separate pouch or jewellery box.',
    'Avoid direct contact with perfumes, lotions, household chemicals and cleaning products.',
    'Remove jewellery before swimming, bathing or strenuous activities, where appropriate for the item.',
    'Gently wipe your jewellery with a suitable soft cloth after use.',
    'Take extra care with plated or coloured finishes, including rose-gold finishes. Abrasive cleaners and polishing compounds may damage the finish.',
  ],
  // Section 8.
  tarnishNote:
    'Silver may naturally tarnish over time depending on its composition, finish, storage and exposure to the environment. If your jewellery needs attention, contact ARGIVA to ask about re-polishing options.',
  // Section 7, Damaged Products (proposed).
  damaged: 'If you receive a damaged product, contact ARGIVA within 2 days of delivery.',
  // Section 7, Exchanges (proposed).
  noPreferenceReturns: 'We do not offer exchanges based solely on a change of preference after purchase.',
  // Section 6, Order packaging.
  packingVideo:
    'For transparency, ARGIVA records a video of the product packaging process and shares it with the customer along with the online invoice.',
  // Section 7, Exchanges (proposed).
  contactHelp:
    'If you are unsure about a product before ordering, please contact us for additional photographs, product details or a video call to help you make an informed choice.',
  // Section 5, composition rules: "State the verified silver content and explain the remainder is other metals."
  // Only the fixed phrase "the remainder is other metals" is in the source; the percentage is the product's own.
  restOfMetals: (silverPercent: string) => `${silverPercent}% silver; the remainder is other metals.`,
};
