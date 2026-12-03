/** Format of the `date` field in blog post frontmatter, e.g. "05.04.2026" for the 5th of April 2026. */
export const BLOG_DATE_PATTERN = /^(\d{2})\.(\d{2})\.(\d{4})$/;

/**
 * Parses a "DD.MM.YYYY" date string into a timestamp (ms since epoch, UTC).
 *
 * `new Date("05.04.2026")` must not be used for this: JS reads it as MM.DD.YYYY (4th of May)
 * and returns an Invalid Date for any day greater than 12.
 */
export function parseBlogDate(date: string): number {
  const match = BLOG_DATE_PATTERN.exec(date);
  if (!match) {
    throw new Error(`Invalid blog date "${date}", expected format DD.MM.YYYY`);
  }
  const [, day, month, year] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day));
}
