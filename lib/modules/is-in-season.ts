type Season = {
  /** First day, as `MM-DD`. */
  start: string;
  /** Last day, included, as `MM-DD`. A day before `start` means the season crosses the new year. */
  end: string;
  /** The IANA time zone the days are read in. Default: the device's own. */
  timeZone?: string;
};

const DAY_PATTERN = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Tells whether a moment falls in a season that returns every year. */
const isInSeason = (
  { start, end, timeZone }: Season,
  date: Date = new Date()
): boolean => {
  for (const day of [start, end]) {
    if (!DAY_PATTERN.test(day)) {
      throw new RangeError(
        `isInSeason: expected a day as "MM-DD", received "${day}"`
      );
    }
  }
  // en-CA writes the date as YYYY-MM-DD, so days compare as text.
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(date)
    .slice(-5);
  return start <= end
    ? today >= start && today <= end
    : today >= start || today <= end;
};

export type { Season };
export default isInSeason;
