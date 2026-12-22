import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export function GmapsPin({ lifted = false }: { lifted?: boolean }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={26} height={32} viewBox="0 0 24 26">
        <Path
          d="M12 1.5C7.86 1.5 4.5 4.86 4.5 9c0 5.45 6.45 12.68 7.05 13.34a.6.6 0 0 0 .9 0C13.05 21.68 19.5 14.45 19.5 9c0-4.14-3.36-7.5-7.5-7.5Z"
          fill="#EA4335"
          stroke="#FFFFFF"
          strokeWidth={1.6}
        />
        <Path
          d="M12 6.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2Z"
          fill="#991B1B"
        />
      </Svg>
      <View
        style={{
          width: lifted ? 10 : 7,
          height: 3,
          borderRadius: 3,
          backgroundColor: 'rgba(0,0,0,0.32)',
          marginTop: lifted ? 4 : -2,
        }}
      />
    </View>
  );
}
