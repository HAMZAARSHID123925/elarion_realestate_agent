/** The exact same vectors are consumed by JavaScript and embedded PostgreSQL tests. */
export const identifierVectors = [
  [" A-01 ", "a-01"],
  ["\t\nA-01\r", "a-01"],
  ["\u00a0A-01\u00a0", "a-01"],
  ["\ufeff\u3000A-01\u202f", "a-01"],
  ["001", "001"],
  ["A 01", "a 01"],
  ["بلاک ۱۲", "بلاک ۱۲"],
  ["ا\u0653", "آ"],
  ["I", "i"],
  [" É-01 ", "é-01"],
  ["e\u0301-01", "é-01"],
  ["ÆØŸ", "æøÿ"],
] as const;
export const unsupportedIdentifiers = [
  "",
  "\t\u00a0",
  "A\t01",
  "A\u00a001",
  "İ",
  "ı",
  "ß",
  "Σ",
  "Ａ",
  "\u200b101",
  "101🙂",
  "\u0000",
];
