export function chatLocationParts(text: string) {
  const match = /(?:^|\s)(https:\/\/www\.google\.com\/maps\?q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?))$/.exec(text);
  if (!match) return;
  const latitude = Number(match[2]), longitude = Number(match[3]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
  const before = text.slice(0, match.index);
  const lines = before.split('\n');
  const label = text[match.index] === '\n' ? lines.pop() || 'Shared location' : 'Shared location';
  return { latitude, longitude, label, caption: lines.join('\n').trim() };
}

export function chatPreviewText(text: string) {
  const place = chatLocationParts(text);
  return place ? [place.caption, place.label].filter(Boolean).join(' · ') : text;
}
