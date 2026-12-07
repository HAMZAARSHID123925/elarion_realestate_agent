/** Identifier v1: explicit whitespace, NFC and locale-independent case pairs. */
export const identifierCaseFrom =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞŸ";
export const identifierCaseTo =
  "abcdefghijklmnopqrstuvwxyzàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ";
export const identifierWhitespace =
  "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";
export const identifierAlphabet =
  Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("") +
  "ءآأؤإئابةتثجحخدذرزسشصضطظعغفقكلمنهويىپچژکگںھہۃےۓٹڈڑ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹" +
  identifierCaseFrom +
  identifierCaseTo;
const whitespace = new Set(identifierWhitespace);
const alphabet = new Set(identifierAlphabet);
const casePairs = new Map(
  [...identifierCaseFrom].map((char, index) => [
    char,
    [...identifierCaseTo][index]!,
  ]),
);
export function trimIdentifier(value: string): string {
  const chars = Array.from(value);
  let start = 0,
    end = chars.length;
  while (start < end && whitespace.has(chars[start]!)) start++;
  while (end > start && whitespace.has(chars[end - 1]!)) end--;
  return chars.slice(start, end).join("");
}
export function identifierKey(value: string): string {
  const normalized = trimIdentifier(value).normalize("NFC");
  if (!normalized || [...normalized].some((char) => !alphabet.has(char)))
    throw new Error(
      "Use printable ASCII, supported Latin letters or Urdu letters/digits for identifiers. Interior controls/Unicode whitespace and other scripts or locale-sensitive case mappings are unsupported.",
    );
  return [...normalized].map((char) => casePairs.get(char) ?? char).join("");
}
// SQL literals are generated from constants only, never request values.
// Unicode escapes also avoid raw control characters/quotes in Drizzle's DDL serializer.
const literal = (value: string) =>
  "U&'" +
  [...value]
    .map((c) => "\\" + c.codePointAt(0)!.toString(16).padStart(4, "0"))
    .join("") +
  "'";
export function identifierSql(column: string): string {
  if (!["name", "label", "unit_number"].includes(column))
    throw new Error("Unknown identifier column");
  return `pg_catalog.translate(normalize(pg_catalog.btrim("${column}", ${literal(identifierWhitespace)}), NFC), ${literal(identifierCaseFrom)}, ${literal(identifierCaseTo)}) COLLATE "C"`;
}
export function identifierCheckSql(keyColumn: string): string {
  if (!["name_key", "label_key", "unit_number_key"].includes(keyColumn))
    throw new Error("Unknown identifier key");
  return `length("${keyColumn}") > 0 AND pg_catalog.translate("${keyColumn}", ${literal(identifierAlphabet)}, '') = ''`;
}
