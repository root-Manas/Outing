import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { optedInRecommendationOwner, useRecommendationPreferences } from './recommendationPreferences';
import { supabase } from './supabaseClient';

// A small in-memory set avoids calling the server again on a follow-up detail visit.
let daily = { owner: '', day: '', activities: new Set<string>() };

export function useOutingViewInterest(owner: string | undefined, id: number | undefined, activity: string | undefined, visible: boolean) {
  const { enabled } = useRecommendationPreferences(visible ? owner : undefined);
  useEffect(() => {
    if (visible && !enabled && daily.owner === owner) daily = { owner: '', day: '', activities: new Set() };
    if (!owner || !id || !activity || !enabled || !visible) return;
    const account = owner;
    const activityId = activity;
    let foreground = AppState.currentState === 'active';
    let interactive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function stop() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    }
    function start() {
      if (timer !== undefined || !foreground || !interactive) return;
      timer = setTimeout(async () => {
        if (AppState.currentState !== 'active' || !interactive || optedInRecommendationOwner() !== owner) return;
        const day = new Date().toISOString().slice(0,10);
        if (daily.owner !== account || daily.day !== day) daily = { owner: account, day, activities: new Set() };
        const sent = daily.activities;
        if (sent.size >= 64 || sent.has(activityId)) return;
        sent.add(activityId);
        try {
          const { error } = await supabase.rpc('record_outing_interest_v1', { p_owner: owner, p_outing: id });
          if (error) sent.delete(activityId);
        } catch { sent.delete(activityId); }
      }, 8000);
    }
    const state = AppState.addEventListener('change', next => {
      foreground = next === 'active';
      if (foreground) start(); else stop();
    });
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', () => { interactive = false; stop(); }) : undefined;
    const focus = Platform.OS === 'android' ? AppState.addEventListener('focus', () => { interactive = true; start(); }) : undefined;
    start();
    return () => { stop(); state.remove(); blur?.remove(); focus?.remove(); };
  }, [owner,id,activity,visible,enabled]);
}
