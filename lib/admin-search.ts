/**
 * Sanitizes free-text search terms before interpolating them into PostgREST .or() filters.
 * Removes filter delimiters and wildcard characters that could alter filter grammar.
 */
export function sanitizePostgrestSearch(raw: string | null | undefined, maxLength = 80): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/[,()%\\_]/g, '')
    .slice(0, maxLength);
}
