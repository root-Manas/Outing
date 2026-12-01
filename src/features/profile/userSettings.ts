import { supabase } from '../../lib/supabaseClient';

export async function getProfilePrivacy(owner: string): Promise<boolean> {
  const { data, error } = await supabase.from('user_settings').select('profile_private')
    .eq('user_id', owner).maybeSingle();
  if (error) throw error;
  return !!data?.profile_private;
}

export async function setProfilePrivacy(owner: string, hidden: boolean): Promise<void> {
  const { error } = await supabase.from('user_settings').upsert({ user_id: owner, profile_private: hidden });
  if (error) throw error;
}
