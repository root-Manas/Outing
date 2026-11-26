import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getCurrentCoordinates, requestLocationPermissionOS } from '../services/locationService';
import { venueWithPin } from '../services/outingVenue';
import { Sans } from './Wordmark';

export function OutingVenueInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pin = async () => {
    setBusy(true);
    setError('');
    try {
      if (await requestLocationPermissionOS() !== 'granted') {
        setError('Allow location to pin this spot, or enter the venue address.');
        return;
      }
      const coords = await getCurrentCoordinates();
      onChange(venueWithPin(value, coords.latitude, coords.longitude));
    } catch {
      setError('Could not get your position. Enter the address or try again outdoors.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View>
      <TextInput accessibilityLabel="Venue name, address, or coordinates" placeholder="Venue name or address"
        placeholderTextColor={t.textDim} value={value} onChangeText={onChange} maxLength={120} editable={!busy}
        style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text }} />
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void pin()} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Sans size={13} weight="700" color={t.accent}>{busy ? 'Finding your position…' : 'Pin my current spot'}</Sans>
      </Pressable>
      {error ? <Sans size={12} color={t.danger}>{error}</Sans> : null}
    </View>
  );
}
