import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans } from '../Wordmark.tsx';
import { confirmedVenue, outingVenue, searchVenue, venueInputText, venueError, venueWithPin } from '../../features/outings/outingVenue.ts';
import { getCurrentCoordinates, requestLocationPermissionOS } from '../../features/outings/locationService.ts';

export function OutingVenueInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTheme();
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof searchVenue>>>([]);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const [draft, setDraft] = useState<string | null>(null);
  const pin = confirmedVenue(value);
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
        if (request === generation.current) select(venueWithPin(/^https:\/\//i.test(value.trim()) ? '' : value, point.latitude, point.longitude));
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
  return (
    <View style={{ gap: 8 }}>
      <TextInput accessibilityLabel="Address or Google Maps link" placeholder="Address or Google Maps link"
        autoCapitalize="none" autoCorrect={false} placeholderTextColor={t.textDim}
        value={draft ?? displayValue} onFocus={() => setDraft(displayValue)} onBlur={() => setDraft(null)}
        onChangeText={text => { const next = venueInputText(text); setDraft(next); change(next); }} maxLength={2048}
        returnKeyType="search" onSubmitEditing={() => { if (!pin && !venueError(value)) void find(false); }}
        style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text }} />
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        {!pin && !venueError(value) && <Pressable accessibilityRole="button" disabled={working} onPress={() => find(false)} style={{ minHeight: 40, justifyContent: 'center' }}>
          <Sans size={12} color={t.accent} weight="700">Find venue pin</Sans>
        </Pressable>}
        <Pressable accessibilityRole="button" accessibilityLabel="Use current location for venue" disabled={working} onPress={() => find(true)} style={{ minHeight: 40, justifyContent: 'center' }}>
          <Sans size={12} color={t.accent} weight="700">Use my location</Sans>
        </Pressable>
      </View>
      {working && <Sans size={12} color={t.textSub}>Finding location…</Sans>}
      {notice !== '' && <Sans accessibilityLiveRegion="polite" size={12} color={t.textSub}>{notice}</Sans>}
      {choices.map((place, i) => <Pressable key={i} accessibilityRole="button" onPress={() => select(venueWithPin(place.label, place.latitude, place.longitude))} style={{ paddingVertical: 10 }}>
        <Sans size={13} color={t.text}>{place.label}</Sans>
      </Pressable>)}
    </View>
  );
}
