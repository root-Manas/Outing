import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { BoundedVideo } from './BoundedVideo.tsx';
import { FeedGlyph } from './FeedGlyph.tsx';
import { Sans } from '../Wordmark.tsx';

export function FeedVideo({
  uri,
  poster,
  active,
  onActivate,
  startPaused = false,
  mutedByDefault = true,
  showCoverPreview = true,
}: {
  uri: string;
  poster?: string;
  active: boolean;
  onActivate?: () => void;
  startPaused?: boolean;
  mutedByDefault?: boolean;
  showCoverPreview?: boolean;
}) {
  const [paused, setPaused] = useState(startPaused);
  const [muted, setMuted] = useState(mutedByDefault);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const togglePlayback = () => setPaused(value => !value);
  if (!active) {
    return (
      <View style={styles.frame}>
        {showCoverPreview && poster && <Image accessibilityIgnoresInvertColors source={{ uri: poster }} resizeMode="contain" style={StyleSheet.absoluteFill} />}
        {onActivate ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Play this video" onPress={() => { setPaused(false); onActivate(); }} style={styles.control}>
            <FeedGlyph name="play" size={22} color="#fff" filled />
          </Pressable>
        ) : <FeedGlyph name="play" size={22} color="#fff" filled />}
      </View>
    );
  }
  return (
    <View style={styles.frame}>
      <BoundedVideo key={attempt} uri={uri} poster={poster ? { source: { uri: poster }, resizeMode: 'contain' } : undefined} controls={false} paused={paused || failed} muted={muted}
        style={StyleSheet.absoluteFill} resizeMode="contain" repeat onError={() => setFailed(true)} />
      {failed ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Retry video" onPress={() => {
          setFailed(false); setAttempt(value => value + 1);
        }} style={{ padding: 14 }}>
          <Sans color="#fff" size={14}>Retry video</Sans>
        </Pressable>
      ) : (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Play video' : 'Pause video'}
            onPress={togglePlayback} style={StyleSheet.absoluteFill} />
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
  frame: { width: '100%', aspectRatio: 1, backgroundColor: '#151619', justifyContent: 'center', alignItems: 'center' },
  actions: { position: 'absolute', bottom: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' },
  control: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#141517ac', alignItems: 'center', justifyContent: 'center' },
});
