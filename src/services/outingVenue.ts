const pinPattern = /^(?:(.+?)\s+@\s+)?(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/;

export function outingVenue(value: string) {
  const match = value.trim().match(pinPattern);
  if (!match || Math.abs(Number(match[2])) > 90 || Math.abs(Number(match[3])) > 180) {
    return { label: value.trim(), query: value.trim() };
  }
  const pin = `${match[2]}, ${match[3]}`;
  return { label: match[1] || pin, query: pin };
}

export function venueWithPin(value: string, latitude: number, longitude: number) {
  const match = value.trim().match(pinPattern);
  const label = (match ? match[1] || '' : value).trim();
  const pin = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  return label ? `${label.slice(0, 120 - pin.length - 3)} @ ${pin}` : pin;
}
