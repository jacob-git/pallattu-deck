/**
 * Context-independent case folding shared by the in-memory evaluator and SQL compiler.
 * Normalizes Greek final sigma (U+03C2) to medial sigma (U+03C3) so word-final
 * comparisons align between JavaScript and database engines.
 */
export function foldQueryCase(value: string): string {
  return value.toLowerCase().replace(/\u03c2/g, '\u03c3');
}
