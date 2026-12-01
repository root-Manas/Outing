import { createOuting, editOuting } from '../src/features/outings/outingLifecycle';
import { supabase } from '../src/lib/supabaseClient';

jest.mock('../src/lib/supabaseClient', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;
const start = new Date('2031-02-15T05:30:00Z');
const input = {
  request_id: 'repeat-create', title: 'Walk', activity: 'hike', group_name: 'Weekend crew', location: 'Park',
  details: 'Meet at the gate', start_time: start, capacity: 12, join_mode: 'host_review' as const,
  invited_user_ids: ['guest'], invited_group_ids: [9],
};
beforeEach(() => rpc.mockReset());

it('creates with the full versioned RPC contract and reads a numeric receipt', async () => {
  rpc.mockResolvedValue({ data: { outing_id: '42' } });
  await expect(createOuting(input)).resolves.toBe(42);
  expect(rpc).toHaveBeenCalledWith('create_outing_v2', {
    p_request_id: 'repeat-create', p_title: 'Walk', p_activity: 'hike', p_group_name: 'Weekend crew',
    p_location: 'Park', p_details: 'Meet at the gate', p_start_time: start.toISOString(),
    p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, p_capacity: 12, p_private: false,
    p_join_mode: 'host_review', p_people: ['guest'], p_groups: [9],
  });
});

it('preserves edit permissions, schedule and capacity in one RPC', async () => {
  rpc.mockResolvedValue({ error: null });
  await editOuting({ outing_id: 42, title: input.title, start_time: start, location: input.location,
    details: input.details, private: true, join_mode: 'instant', capacity: 9 });
  expect(rpc).toHaveBeenCalledWith('edit_outing_v1', { p_outing: 42, p_title: 'Walk',
    p_start_time: start.toISOString(), p_location: 'Park', p_details: input.details,
    p_private: true, p_join_mode: 'instant', p_capacity: 9 });
});

it('does not open a nonexistent or rounded outing from a bad receipt', async () => {
  rpc.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: { outing_id: '9007199254740993' } });
  await expect(createOuting(input)).rejects.toThrow('outing ID');
  await expect(createOuting(input)).rejects.toThrow('outing ID');
});

