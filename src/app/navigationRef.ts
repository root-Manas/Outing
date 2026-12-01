import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef();

export const devControls = {
  setReady: (_ready: boolean) => {},
};
