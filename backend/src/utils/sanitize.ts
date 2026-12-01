/**
 * Message/bio text is stored as plain text and rendered as plain text by the
 * client, so we do not run an HTML sanitizer on it — we simply remove control
 * characters, collapse excessive blank space and cap the length. This keeps
 * user content inert while preserving emoji and unicode.
 */
export function cleanText(input: string, maxLength = 4000): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
    .slice(0, maxLength);
}

export function cleanSingleLine(input: string, maxLength = 200): string {
  return cleanText(input, maxLength).replace(/\s+/g, ' ').trim();
}

/** Escapes text for safe embedding in generated HTML (WebView bootstrap pages). */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
