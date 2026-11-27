import React from 'react';
import Svg, { Path } from 'react-native-svg';

const marks = {
  heart: 'M20.8 4.7a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.5a5.5 5.5 0 0 0 0-7.8Z',
  comment: 'M21 11a8.5 8.5 0 0 1-9 9 11 11 0 0 1-4.1-.8L3 21l1.6-4.7A8.5 8.5 0 0 1 3 11a9 9 0 0 1 18 0Z',
  share: 'm21 3-7 18-3.7-7.3L3 10l18-7Zm-10.7 10.7L21 3',
  bookmark: 'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',
  play: 'm8 5 11 7-11 7Z',
  pause: 'M8 5v14M16 5v14',
  muted: 'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  add: 'M12 5v14M5 12h14',
};

export function FeedGlyph({ name, color, filled = false, size = 21 }: {
  name: keyof typeof marks; color: string; filled?: boolean; size?: number;
}) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
    <Path d={marks[name]} fill={filled ? color : 'none'} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
