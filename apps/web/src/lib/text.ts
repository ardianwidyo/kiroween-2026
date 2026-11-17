const MAX_TRUNCATE_LEN = 200;

export function stripTags(htmlOrText: string): string {
  if (!htmlOrText) {
    return '';
  }
  const doc = new DOMParser().parseFromString(htmlOrText, 'text/html');
  for (const el of doc.querySelectorAll('script, style')) {
    el.remove();
  }
  return doc.body.textContent ?? '';
}

export function truncate(text: string, maxLen = MAX_TRUNCATE_LEN): string {
  if (text.length <= maxLen) {
    return text;
  }
  return `${text.slice(0, maxLen)}…`;
}
