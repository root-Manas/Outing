import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Linking, Pressable, TextInput, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans } from '../Wordmark.tsx';
import { MapPreviewCard } from '../MapPreviewCard.tsx';
import { MapPinPickerModal } from './MapPinPickerModal.tsx';
import {
  confirmedVenue,
  outingVenue,
  searchVenue,
  venueCoordinates,
  venueError,
  venueInputText,
  venueMapsUrl,
  venueWithPin,
} from '../../features/outings/outingVenue.ts';

export function OutingVenueInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTheme();
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof searchVenue>>>([]);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const generation = useRef(0);
  const [draft, setDraft] = useState<string | null>(null);
  const pin = confirmedVenue(value);
  const coords = venueCoordinates(value);
  const displayValue = pin ? outingVenue(pin).label : value;
  useEffect(() => () => { generation.current++; }, []);

  useEffect(() => {
    const q = (draft ?? displayValue).trim();
    if (pin || venueError(q) || q.length < 3 || /^https:\/\//i.test(q)) return;
    const timer = setTimeout(() => {
      void find(true);
    }, 380);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, displayValue, pin]);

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

  async function openGoogleMaps() {
    Keyboard.dismiss();
    const targetUrl = value.trim() ? venueMapsUrl(value) : 'https://www.google.com/maps';
    try {
      await Linking.openURL(targetUrl);
      setNotice('Pick a place in Google Maps, copy or share its link, and paste it above.');
    } catch {
      setNotice('Could not open Google Maps. Paste a Google Maps link or address above.');
    }
  }

  async function find(silent = false) {
    const request = ++generation.current;
    if (!silent) setNotice('');
    setWorking(true);
    try {
      const results = await searchVenue(value);
      if (request !== generation.current) return;
      setChoices(results);
      if (!results.length && !silent) setNotice('No matching pin. Try Pick on map.');
    } catch {
      if (request === generation.current && !silent) setNotice('Pin lookup is unavailable. Use Pick on map.');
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
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: t.surface,
          borderRadius: 12,
          borderWidth: 2,
          borderBottomWidth: 4,
          borderColor: t.borderHi,
          paddingRight: 10,
        }}
      >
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
          onSubmitEditing={() => { if (!pin && !venueError(value)) void find(); }}
          style={{
            flex: 1,
            padding: 14,
            color: t.text,
            fontFamily: 'DMSans_500Medium',
            fontSize: 14,
          }}
        />
        {(draft ?? displayValue).length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear location"
            onPress={() => { setDraft(''); change(''); }}
            style={{ paddingHorizontal: 8, paddingVertical: 6 }}
          >
            <Sans size={14} weight="700" color={t.textMute}>✕</Sans>
          </Pressable>
        )}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Pick location on in-app map" disabled={working} onPress={() => { Keyboard.dismiss(); setMapPickerOpen(true); }} style={[pillStyle, { backgroundColor: t.invBg }]}>
          <Sans size={12} color={t.inv} weight="700">{coords ? 'Adjust pin' : 'Pick on map'}</Sans>
        </Pressable>
        {!pin && !venueError(value) && (
          <Pressable accessibilityRole="button" disabled={working} onPress={() => find(false)} style={pillStyle}>
            <Sans size={12} color={t.text} weight="700">Find pin</Sans>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Open Google Maps" disabled={working} onPress={() => { void openGoogleMaps(); }} style={pillStyle}>
          <Sans size={12} color={t.text} weight="700">Google Maps</Sans>
        </Pressable>
      </View>

      <MapPinPickerModal
        visible={mapPickerOpen}
        initialLatitude={coords?.latitude}
        initialLongitude={coords?.longitude}
        initialQuery={!coords && !/^https:\/\//i.test(displayValue.trim()) ? displayValue.trim() : ''}
        onClose={() => setMapPickerOpen(false)}
        onConfirm={select}
      />

      {working && <Sans size={12} color={t.textSub}>Finding location…</Sans>}
      {notice !== '' && <Sans accessibilityLiveRegion="polite" size={12} color={t.textSub}>{notice}</Sans>}

      {choices.length > 0 && (
        <View
          style={{
            borderRadius: 12,
            borderWidth: 2,
            borderBottomWidth: 4,
            borderColor: t.borderHi,
            backgroundColor: t.surface,
            overflow: 'hidden',
          }}
        >
          {choices.map((place, i) => {
            const parts = place.label.split(',').map(p => p.trim()).filter(Boolean);
            const title = parts[0] || place.label;
            const subtitle = parts.slice(1).join(', ');
            return (
              <Pressable
                key={`${place.latitude}-${place.longitude}-${i}`}
                accessibilityRole="button"
                onPress={() => select(venueWithPin(place.label, place.latitude, place.longitude))}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 11,
                  borderBottomWidth: i < choices.length - 1 ? 1 : 0,
                  borderBottomColor: t.border,
                  gap: 2,
                }}
              >
                <Sans size={13} weight="700" color={t.text} numberOfLines={1}>{title}</Sans>
                {!!subtitle && <Sans size={11} color={t.textMute} numberOfLines={1}>{subtitle}</Sans>}
              </Pressable>
            );
          })}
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
