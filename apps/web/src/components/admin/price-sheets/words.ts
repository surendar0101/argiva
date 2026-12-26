/** Days as the sheets say them, "25 Dec", in India's calendar. */
const DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

/** A moment, or a 'YYYY-MM-DD' date (read as midnight UTC, which is the same day in India). */
export const shortDay = (when: Date | string): string => DAY.format(new Date(when));
