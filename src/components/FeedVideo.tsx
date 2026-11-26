import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Video from 'react-native-video';
import { FeedGlyph } from './FeedGlyph';
import { Sans } from './Wordmark';

export function FeedVideo({ uri, active, onOpen }: { uri: string; active: boolean; onOpen?: () => void }) {
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const togglePlayback = () => setPaused(value => !value);
  return (
    <View style={{ width: '100%', aspectRatio: 1, backgroundColor: '#151619', justifyContent: 'center', alignItems: 'center' }}>
      <Video key={attempt} source={{ uri }} controls={false} paused={!active || paused || failed} muted={muted}
        style={StyleSheet.absoluteFill} resizeMode="contain" repeat playInBackground={false}
        playWhenInactive={false} onError={() => setFailed(true)} />
      {failed ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Retry video" onPress={() => {
          setFailed(false); setAttempt(value => value + 1);
        }} style={{ padding: 14 }}>
          <Sans color="#fff" size={14}>Retry video</Sans>
        </Pressable>
      ) : (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel={onOpen ? 'Open post' : paused ? 'Play video' : 'Pause video'}
            onPress={onOpen || togglePlayback} style={StyleSheet.absoluteFill} />
          <View pointerEvents="box-none" style={styles.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Play' : 'Pause'} onPress={togglePlayback} style={styles.control}>
              <FeedGlyph name={paused ? 'play' : 'pause'} size={16} color="#fff" filled={paused} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute video' : 'Mute video'} onPress={() => setMuted(value => !value)} style={styles.control}>
              <FeedGlyph name={muted ? 'muted' : 'sound'} size={17} color="#fff" />
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { position: 'absolute', bottom: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' },
  control: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#141517ac', alignItems: 'center', justifyContent: 'center' },
});
