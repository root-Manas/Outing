import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans } from '../Wordmark.tsx';
import { MapPreviewCard } from '../MapPreviewCard.tsx';
import {
  confirmedVenue,
  outingVenue,
  searchVenue,
  venueCoordinates,
  venueError,
  venueInputText,
  venueWithPin,
} from '../../features/outings/outingVenue.ts';
import { getCurrentCoordinates, requestLocationPermissionOS, reverseGeocodePlace } from '../../features/outings/locationService.ts';

export function OutingVenueInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTheme();
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof searchVenue>>>([]);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const [draft, setDraft] = useState<string | null>(null);
  const pin = confirmedVenue(value);
  const coords = venueCoordinates(value);
  const displayValue = pin ? outingVenue(pin).label : value;
  useEffect(() => () => { generation.current++; }, []);

  function change(next: string) {
    generation.current++;
    setChoices([]);
    setNotice('');
    setWorking(false);
    onChange(next);
  }

  function select(next: string) {
    Keyboard.dismiss();
    setDraft(null);
    change(next);
  }

  async function find(here: boolean) {
    const request = ++generation.current;
    setNotice('');
    setChoices([]);
    setWorking(true);
    try {
      if (here) {
        if (await requestLocationPermissionOS() !== 'granted') throw new Error('Allow precise location to pin the venue here.');
        const point = await getCurrentCoordinates();
        const existingLabel = /^https:\/\//i.test(value.trim()) ? '' : value.trim();
        const resolvedLabel = existingLabel || await reverseGeocodePlace(point.latitude, point.longitude).catch(() => '');
        if (request === generation.current) select(venueWithPin(resolvedLabel, point.latitude, point.longitude));
      } else {
        const results = await searchVenue(value);
        if (request !== generation.current) return;
        setChoices(results);
        if (!results.length) setNotice('No matching pin. You can use the address as entered.');
      }
    } catch (error) {
      if (request === generation.current) setNotice(here && error instanceof Error ? error.message : 'Pin lookup is unavailable. You can use the location as entered.');
    } finally {
      if (request === generation.current) setWorking(false);
    }
  }

  const pillStyle = {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: t.borderHi,
    backgroundColor: t.surface,
    justifyContent: 'center' as const,
  };

  return (
    <View style={{ gap: 10 }}>
      <TextInput
        accessibilityLabel="Address or Google Maps link"
        placeholder="Address or Google Maps link"
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={t.textMute}
        value={draft ?? displayValue}
        onFocus={() => setDraft(displayValue)}
        onBlur={() => setDraft(null)}
        onChangeText={text => { const next = venueInputText(text); setDraft(next); change(next); }}
        maxLength={2048}
        returnKeyType="search"
        onSubmitEditing={() => { if (!pin && !venueError(value)) void find(false); }}
        style={{
          backgroundColor: t.surface,
          borderRadius: 12,
          borderWidth: 2,
          borderBottomWidth: 4,
          borderColor: t.borderHi,
          padding: 14,
          color: t.text,
          fontFamily: 'DMSans_500Medium',
          fontSize: 14,
        }}
      />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {!pin && !venueError(value) && (
          <Pressable accessibilityRole="button" disabled={working} onPress={() => find(false)} style={pillStyle}>
            <Sans size={12} color={t.text} weight="700">Find pin</Sans>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Use current location for venue" disabled={working} onPress={() => find(true)} style={pillStyle}>
          <Sans size={12} color={t.text} weight="700">Use my location</Sans>
        </Pressable>
      </View>

      {working && <Sans size={12} color={t.textSub}>Finding location…</Sans>}
      {notice !== '' && <Sans accessibilityLiveRegion="polite" size={12} color={t.textSub}>{notice}</Sans>}

      {choices.length > 0 && (
        <View style={{ gap: 8 }}>
          {choices.map((place, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              onPress={() => select(venueWithPin(place.label, place.latitude, place.longitude))}
              style={{
                padding: 12,
                borderRadius: 10,
                borderWidth: 2,
                borderBottomWidth: 3.5,
                borderColor: t.borderHi,
                backgroundColor: t.surface,
              }}
            >
              <Sans size={13} weight="600" color={t.text}>{place.label}</Sans>
              <Sans size={11} color={t.textMute}>{place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}</Sans>
            </Pressable>
          ))}
        </View>
      )}

      {coords ? (
        <MapPreviewCard
          latitude={coords.latitude}
          longitude={coords.longitude}
          label={outingVenue(value).label}
          mapsQuery={value}
          height={150}
        />
      ) : null}
    </View>
  );
}
