/** Raw Drizzle execute returns timestamptz text; pg query may return Date. No
 * numeric coercion, infinity, timezone-less or arbitrary object acceptance. */
export function databaseInstant(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(
      value,
    )
  )
    return NaN;
  return Date.parse(value);
}
