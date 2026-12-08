/**
 * Practice products: made-up samples a person can change on this device only, by the same rules as
 * the real screens. Nothing here talks to the server, and server code is imported only for its types.
 * Every action takes the data, the role being tried and the change, and answers the new data or why
 * not. Photos and publishing join in a later release.
 */
export { archive, copyProduct, reset, saveList, saveProduct, suggestCode, type SaveListInput } from './catalog-actions';
export { copyRealProduct } from './copy-real';
export { decideRequest, savePrice, saveSettings, saveSilver, suggestPrice } from './price-actions';
export { sampleProducts } from './samples';
export { addPieces, movePiece, saveSizes, setLowStockLimit, setQuantity, updatePiece } from './stock-actions';
export { loadProducts, PRODUCTS_KEY, resetProducts, saveProducts, type LoadedProducts } from './store';
export type * from './types';
export { practiceChoices, practiceRequests, practiceSummaries, practiceView } from './views';
