/**
 * Context-independent case folding shared by the in-memory evaluator and SQL compiler.
 * Normalizes Greek final sigma (U+03C2) to medial sigma (U+03C3) so word-final
 * comparisons align between JavaScript and database engines.
 */
export function foldQueryCase(value: string): string {
  return value.toLowerCase().replace(/\u03c2/g, '\u03c3');
}

const ASYMMETRIC_NON_ASCII_FOLD_SOURCES: Readonly<Record<string, readonly string[]>> = {
  k: ['\u212a'],
  '\u00df': ['\u1e9e'],
  '\u03c3': ['\u03c2'],
  '\u03b8': ['\u03f4'],
  '\u03c9': ['\u2126'],
  '\u00e5': ['\u212b'],
  '\u01c6': ['\u01c5'],
  '\u01c9': ['\u01c8'],
  '\u01cc': ['\u01cb'],
  '\u01f3': ['\u01f2'],
  '\u1f80': ['\u1f88'],
  '\u1f81': ['\u1f89'],
  '\u1f82': ['\u1f8a'],
  '\u1f83': ['\u1f8b'],
  '\u1f84': ['\u1f8c'],
  '\u1f85': ['\u1f8d'],
  '\u1f86': ['\u1f8e'],
  '\u1f87': ['\u1f8f'],
  '\u1f90': ['\u1f98'],
  '\u1f91': ['\u1f99'],
  '\u1f92': ['\u1f9a'],
  '\u1f93': ['\u1f9b'],
  '\u1f94': ['\u1f9c'],
  '\u1f95': ['\u1f9d'],
  '\u1f96': ['\u1f9e'],
  '\u1f97': ['\u1f9f'],
  '\u1fa0': ['\u1fa8'],
  '\u1fa1': ['\u1fa9'],
  '\u1fa2': ['\u1faa'],
  '\u1fa3': ['\u1fab'],
  '\u1fa4': ['\u1fac'],
  '\u1fa5': ['\u1fad'],
  '\u1fa6': ['\u1fae'],
  '\u1fa7': ['\u1faf'],
  '\u1fb3': ['\u1fbc'],
  '\u1fc3': ['\u1fcc'],
  '\u1ff3': ['\u1ffc'],
};

/**
 * Collects [source, foldedTarget] replacements needed for SQLite's ASCII-only LOWER()
 * to match foldQueryCase() equivalence classes without conflating distinct characters
 * whose .toUpperCase() happens to collide (such as micro sign U+00B5 and Greek Mu U+039C).
 */
export function collectNonAsciiFoldSources(values: readonly string[]): Array<[string, string]> {
  const seen = new Map<string, string>();
  for (const val of values) {
    const folded = foldQueryCase(val);
    for (const ch of folded) {
      const upper = ch.toUpperCase();
      if (
        upper !== ch &&
        [...upper].length === 1 &&
        (upper.codePointAt(0) ?? 0) > 0x7f &&
        foldQueryCase(upper) === ch &&
        !seen.has(upper)
      ) {
        seen.set(upper, ch);
      }
      const extras = ASYMMETRIC_NON_ASCII_FOLD_SOURCES[ch];
      if (extras) {
        for (const alt of extras) {
          if (foldQueryCase(alt) === ch && !seen.has(alt)) {
            seen.set(alt, ch);
          }
        }
      }
      if ((ch === 'i' || ch === '\u0307') && !seen.has('\u0130')) {
        seen.set('\u0130', 'i\u0307');
      }
    }
  }
  return [...seen.entries()];
}
