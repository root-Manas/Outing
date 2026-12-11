import { myProfileStats, profilePage } from '../src/features/profile/profileContent';
import { supabase } from '../src/lib/supabaseClient';

jest.mock('../src/lib/supabaseClient', () => ({
  supabase: {
    rpc: jest.fn(),
  },
}));

jest.mock('../src/store/appStore', () => ({
  normalizeMediaUrl: (url: string) => url || '',
}));

describe('Me profile backend helpers', () => {
  const rpc = supabase.rpc as jest.Mock;

  beforeEach(() => {
    rpc.mockReset();
  });

  it('loads and normalizes owner stats from get_my_profile_stats_v1', async () => {
    rpc.mockResolvedValueOnce({
      data: [
        {
          points: 245,
          skill_level: 'intermediate',
          sessions: 6,
          streak: 3,
          city_rank: 2,
          attended_count: 4,
          recent: [{ event: 'Hosted Trail Run', pts: 50, date: 'Dec 09, 2026' }],
        },
      ],
      error: null,
    });

    const stats = await myProfileStats();
    expect(rpc).toHaveBeenCalledWith('get_my_profile_stats_v1');
    expect(stats).toEqual({
      points: 245,
      skill_level: 'intermediate',
      sessions: 6,
      streak: 3,
      city_rank: 2,
      attended_count: 4,
      recent: [{ event: 'Hosted Trail Run', pts: 50, date: 'Dec 09, 2026' }],
    });
  });

  it('returns null gracefully when get_my_profile_stats_v1 is not deployed yet', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'not found' } });
    await expect(myProfileStats()).resolves.toBeNull();
  });

  it('paginates attended outings from get_profile_attended_outings_v1', async () => {
    rpc.mockResolvedValueOnce({
      data: [
        {
          id: 42,
          title: 'Morning Coffee',
          start_time: '2026-12-01T08:00:00Z',
          location_name: 'Bandra',
          attendance_count: 5,
          max_attendees: 10,
          status: 'upcoming',
        },
      ],
      error: null,
    });

    const items = await profilePage('user-1', 'Attended');
    expect(rpc).toHaveBeenCalledWith('get_profile_attended_outings_v1', {
      p_before: null,
      p_before_id: null,
    });
    expect(items).toEqual([
      {
        kind: 'outing',
        id: 42,
        stamp: '2026-12-01T08:00:00Z',
        title: 'Morning Coffee',
        place: 'Bandra',
        going: 5,
        max: 10,
        status: 'upcoming',
      },
    ]);
  });
});
