export type ImageData = {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Other sizes of the same picture, so the browser loads the smallest that is sharp enough. */
  srcSet?: string;
  sizes?: string;
};
