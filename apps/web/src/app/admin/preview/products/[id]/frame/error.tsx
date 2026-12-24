'use client';

/** No links, and nothing that leaves the frame: the band page around it carries the way out. */
export default function FrameError({ retry }: { retry: () => void }) {
  return (
    <div role="alert">
      <p>Could not load the preview.</p>
      <button type="button" onClick={() => retry()}>
        Try again
      </button>
    </div>
  );
}
