export function searchScore(query: string, title: string, secondary = '') {
  const normalize = (text: string) =>
    text.normalize('NFKC').toLowerCase().trim();
  const needle = normalize(query).replace(/^@/, '');
  if (!needle) return 0;
  const name = normalize(title);
  const haystack = name + ' ' + normalize(secondary);
  const words = needle.split(/\s+/);
  if (!words.every(word => haystack.includes(word))) return -1;
  if (name === needle) return 100;
  if (name.startsWith(needle)) return 85;
  if (name.includes(needle)) return 70;
  return words.every(word => name.includes(word)) ? 55 : 30;
}
