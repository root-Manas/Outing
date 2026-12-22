import React, { useEffect, useState } from 'react';
import { Linking, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { showAppAlert } from './AppDialog.tsx';
import { Sans } from './Wordmark.tsx';
import { outingVenue, venueCoordinates, venueMapsUrl } from '../features/outings/outingVenue.ts';
import { reverseGeocodePlace } from '../features/outings/locationService.ts';
import { useTheme } from '../theme/ThemeContext.tsx';

type Props = {
  value?: string | null;
  label?: string | null;
  coords?: { latitude: number; longitude: number } | null;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
};

export function PlaceLink({ value, label, coords, size = 13, color, style }: Props) {
  const { t } = useTheme();
  const [resolvedName, setResolvedName] = useState('');
  const pin = coords && Number.isFinite(coords.latitude) && Math.abs(coords.latitude) <= 90
    && Number.isFinite(coords.longitude) && Math.abs(coords.longitude) <= 180
    ? `${coords.latitude},${coords.longitude}` : '';
  const destination = pin || value?.trim() || label?.trim();
  const baseTitle = destination ? outingVenue(label?.trim() || value?.trim() || destination).label : '';
  const parsedCoords = coords ?? (destination ? venueCoordinates(destination) : undefined);
  const parsedLat = parsedCoords?.latitude;
  const parsedLon = parsedCoords?.longitude;
  const needsResolve = /^pinned location$/i.test(baseTitle);

  useEffect(() => {
    setResolvedName('');
    if (!needsResolve || parsedLat === undefined || parsedLon === undefined) return;
    let active = true;
    void reverseGeocodePlace(parsedLat, parsedLon).then((name) => {
      if (active && name) setResolvedName(name);
    });
    return () => { active = false; };
  }, [needsResolve, parsedLat, parsedLon]);

  if (!destination) return null;
  const title = (needsResolve && resolvedName) ? resolvedName : baseTitle;
  if (/^(nearby area|tbd|venue to be announced|unknown location|pinned location|current location)$/i.test(destination)) {
    return <Sans color={color ?? t.textMute} size={size}>{title}</Sans>;
  }
  return (
    <Pressable
      style={[{ alignSelf: 'flex-start', flexShrink: 1 }, style]}
      accessibilityRole="link"
      accessibilityLabel={`Open ${title} in Maps`}
      onPress={event => {
        event.stopPropagation();
        void Linking.openURL(venueMapsUrl(destination)).catch(() => showAppAlert('Could not open Maps', 'Try again in a moment.'));
      }}>
      <Sans size={size} color={color ?? t.accent} numberOfLines={1} style={{ textDecorationLine: 'underline' }}>{title}</Sans>
    </Pressable>
  );
}
