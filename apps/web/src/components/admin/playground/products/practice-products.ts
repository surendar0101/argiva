/**
 * Practice products: made-up samples a person can change on this device only, by the same rules as
 * the real screens. Nothing here talks to the server, and server code is imported only for its types.
 * Every action takes the data, the role being tried and the change, and answers the new data or why
 * not. Photos are held by `PhotoUrls` for as long as the page is open and are never stored or sent.
 */
export { archive, copyProduct, reset, saveList, saveProduct, suggestCode, type SaveListInput } from './catalog-actions';
export { copyRealProduct } from './copy-real';
export { addPhoto, removePhoto, reorderPhotos, replacePhoto, setPhotoAlt } from './photo-actions';
export { PhotoUrls } from './photo-urls';
export { setPublished } from './publish-actions';
export { saveOffer } from './offer-actions';
export { decideRequest, decideRequests, publishPrices, savePrice, saveSettings, saveSilver, suggestPrice } from './price-actions';
export { saveWhatsapp } from './whatsapp-action';
export { pieceRateRows, reviewRows } from './review';
export { sampleProducts } from './samples';
export { addPieces, movePiece, saveSizes, setLowStockLimit, setQuantity, updatePiece } from './stock-actions';
export { loadProducts, PRODUCTS_KEY, resetProducts, saveProducts, type LoadedProducts } from './store';
export type * from './types';
export { practiceChoices, practiceOffers, practiceRequests, practiceSummaries, practiceView } from './views';
