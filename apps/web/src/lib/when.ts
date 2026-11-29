const WHEN = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  // The business works in Indian time, wherever the server runs.
  timeZone: 'Asia/Kolkata',
});

export const formatWhen = (date: Date): string => WHEN.format(date);
