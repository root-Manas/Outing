import React from 'react';
import Svg, { Path } from 'react-native-svg';

export function BackArrow({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
      <Path d="M19 12H5m7-7-7 7 7 7" fill="none" stroke={color}
        strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
