---
name: outing-rn-ui-ux
description: >-
  UI/UX, theming, navigation, and state-management conventions for Outing
  React Native screens and components.
---

# Outing React Native UI/UX & State

Use this skill when building or modifying screens, components, navigation, or client state in `src/`.

## Design System & Theming
- Always consume colors via `const { t } = useTheme()` from `src/theme/ThemeContext.tsx` and spacing via `sp` (`xs: 4, sm: 8, md: 16, lg: 20, xl: 24, xxl: 32`) from `src/theme/tokens.ts`.
- Support both `light` and `dark` themes; never hardcode hex colors.
- Reuse existing primitives in `src/components/`: `NeoCard`, `NeoBtn`, `NeoInput`, `Header`, `Tags`, `SLabel`, `FadeInUp`, `ErrorBoundary`, `ui/ErrorToast`, `PermissionGate`.
- Respect safe areas (`react-native-safe-area-context`) and keyboard visibility (see `BottomTabBar` in `src/navigation/AppNavigator.tsx`).

## State & Request Efficiency
- Keep `src/store/appStore.ts` mutations optimistic with a single throttled bootstrap refresh (`get_bootstrap_state_v1`) rather than refetch storms.
- Wrap authenticated Supabase calls with `withAuthRetry` / `ensureValidSession` from `src/services/supabaseRequest.ts`.
- Surface user-friendly errors via `ErrorToast` — never expose raw infra/Postgres errors to users.
