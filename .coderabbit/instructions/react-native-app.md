---
id: react-native-app
name: React Native and TypeScript conventions
paths:
  - "App.tsx"
  - "src/**/*"
  - "__tests__/**/*"
  - "types/**/*"
---
- Target React 19 + React Native 0.84 (`strict` TypeScript, Zustand v5, React Navigation v7).
- Flag async race conditions, uncancelled subscriptions/timers/listeners on unmount, and stale closures in hooks/effects.
- Check Zustand store updates for unintended reference mutations or unnecessary re-renders (missing selectors).
- Verify user inputs, deep links, and external URLs are validated before navigation or network calls.
- Ensure no hardcoded secrets, API keys, or environment-specific URLs are committed.
- For UI screens, check safe-area handling, keyboard avoidance, and loading/error/empty states.
