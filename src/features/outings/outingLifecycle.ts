import { supabase } from '../../lib/supabaseClient';

export interface CreateOutingInput {
  request_id: string;
  title: string;
  activity: string;
  group_name: string;
  location: string;
  details: string;
  start_time: Date;
  capacity: number;
  join_mode: 'instant' | 'host_review';
  invited_user_ids: string[];
  invited_group_ids: number[];
}

export async function createOuting(input: CreateOutingInput): Promise<number> {
  const { data, error } = await supabase.rpc('create_outing_v2', {
    p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    p_request_id: input.request_id,
    p_title: input.title,
    p_activity: input.activity,
    p_group_name: input.group_name,
    p_location: input.location,
    p_details: input.details,
    p_start_time: input.start_time.toISOString(),
    p_capacity: input.capacity,
    p_private: false,
    p_join_mode: input.join_mode,
    p_people: input.invited_user_ids,
    p_groups: input.invited_group_ids,
  });
  if (error) throw error;
  const id = Number(data?.outing_id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('The server did not return an outing ID.');
  return id;
}

export async function setOutingCover(outingId: number, coverUrl: string): Promise<void> {
  const { error } = await supabase.rpc('set_outing_cover_v1', {
    p_outing: outingId,
    p_cover_url: coverUrl,
  });
  if (error && error.code !== 'PGRST202') throw error;
}

export async function setOutingScheduleOptions(
  outingId: number,
  endTime?: Date | null,
  joinClosesAt?: Date | null,
): Promise<void> {
  const { error } = await supabase.rpc('set_outing_schedule_options_v1', {
    p_outing: outingId,
    p_end_time: endTime ? endTime.toISOString() : null,
    p_join_closes_at: joinClosesAt ? joinClosesAt.toISOString() : null,
  });
  if (error && error.code !== 'PGRST202') throw error;
}

export interface EditOutingInput {
  outing_id: number;
  title: string;
  start_time: Date;
  location: string;
  details: string;
  private: boolean;
  join_mode: 'instant' | 'host_review';
  capacity: number;
}

export async function editOuting(input: EditOutingInput): Promise<void> {
  const { error } = await supabase.rpc('edit_outing_v1', {
    p_outing: input.outing_id, p_title: input.title, p_start_time: input.start_time.toISOString(),
    p_location: input.location, p_details: input.details, p_private: input.private,
    p_join_mode: input.join_mode, p_capacity: input.capacity,
  });
  if (error) throw error;
}
