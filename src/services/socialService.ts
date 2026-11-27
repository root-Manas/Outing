import { stableUserIdFromUuid, useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';

export type SocialAction = 'follow' | 'unfollow' | 'block' | 'unblock';
let revision = 0;

let inFlight: { owner: string; request: Promise<string[] | undefined> } | undefined;

export function refreshRelationships(owner: string) {
  if (inFlight?.owner === owner) return inFlight.request;
  const request = readRelationships(owner).finally(() => {
    if (inFlight?.request === request) inFlight = undefined;
  });
  inFlight = { owner, request };
  return request;
}

async function readRelationships(owner: string) {
  if (useAppStore.getState().session?.user?.id !== owner) return;
  const request = ++revision;
  const [follows, blocks] = await Promise.all([
    supabase.from('follows').select('follower_id,following_id,status').or(`follower_id.eq.${owner},following_id.eq.${owner}`),
    supabase.from('blocks').select('blocked_id').eq('blocker_id', owner),
  ]);
  if (request !== revision || useAppStore.getState().session?.user?.id !== owner || follows.error || blocks.error) return;
  const rows = follows.data;
  useAppStore.setState({
    follows: rows.filter(r => r.follower_id === owner && r.status === 'accepted').map(r => stableUserIdFromUuid(r.following_id)),
    incomingFollows: rows.filter(r => r.following_id === owner && r.status === 'accepted').map(r => stableUserIdFromUuid(r.follower_id)),
    followRequests: rows.filter(r => r.follower_id === owner && r.status === 'pending').map(r => stableUserIdFromUuid(r.following_id)),
    // Legacy device-only blocks have no reversible UUID. Keep them until explicitly cleared.
    blockedUsers: Array.from(new Set([...useAppStore.getState().blockedUsers, ...blocks.data.map(r => stableUserIdFromUuid(r.blocked_id))])),
  });
  return blocks.data.map(row => String(row.blocked_id));
}

export async function applySocialAction(owner: string, target: string, action: SocialAction) {
  if (!owner || !target || useAppStore.getState().session?.user?.id !== owner) return false;
  try {
    const { error } = await supabase.rpc('apply_social_action_v1', { p_owner: owner, p_target: target, p_action: action });
    if (error || useAppStore.getState().session?.user?.id !== owner) return false;
    ++revision;
    const id = stableUserIdFromUuid(target);
    useAppStore.setState(state => ({
      blockedUsers: action === 'block' ? [...new Set([...state.blockedUsers, id])] :
        action === 'unblock' ? state.blockedUsers.filter(member => member !== id) : state.blockedUsers,
      follows: action === 'follow' ? [...new Set([...state.follows, id])] :
        action === 'unfollow' || action === 'block' ? state.follows.filter(member => member !== id) : state.follows,
      incomingFollows: action === 'block' ? state.incomingFollows.filter(member => member !== id) : state.incomingFollows,
      followRequests: state.followRequests.filter(member => member !== id),
    }));
    return true;
  } catch {
    return false;
  }
}
