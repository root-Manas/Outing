jest.mock('../src/components/AppDialog.tsx', () => ({ showAppAlert: jest.fn() }));
import { Platform, Share } from 'react-native';
import { shareContent } from '../src/features/people/shareContent.ts';
import { readRecommendationPreferences, setRecommendationPreferences } from '../src/features/outings/recommendationPreferences.ts';

const mockRpc = jest.fn();
let mockOwner = 'viewer';
jest.mock('../src/store/appStore.ts', () => ({useAppStore: { getState: () => ({session: {user: {id: mockOwner}}}) }}));
jest.mock('../src/lib/supabaseClient.ts', () => ({supabase: {rpc: (...args: unknown[]) => mockRpc(...args)}}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: jest.fn()}));
jest.mock('react-native', () => ({ Alert: {alert: jest.fn()}, Platform: {OS: 'android'},
  Share: {share: jest.fn(), sharedAction: 'sharedAction', dismissedAction: 'dismissedAction'} }));

const share = Share.share as jest.Mock;
beforeEach(async () => {
  mockOwner='viewer';
  mockRpc.mockReset().mockResolvedValue({data:{enabled:true,weights:{football:0.5}}});
  await readRecommendationPreferences('viewer');
  mockRpc.mockClear();
  share.mockReset().mockResolvedValue({action:'sharedAction'});
});
it('records only opening the Android chooser and never includes the title or destination', async () => {
  Platform.OS='android';
  await shareContent('outing',42,'Private picnic');
  expect(mockRpc).toHaveBeenCalledWith('record_recommendation_share_v1',{
    p_owner:'viewer',p_kind:'outing',p_id:42,p_outcome:'sheet_opened',p_platform:'android',
  });
});
it('skips iOS dismissal and records a completed iOS share', async () => {
  Platform.OS='ios';
  share.mockResolvedValueOnce({action:'dismissedAction'});
  await shareContent('post',51);
  expect(mockRpc).not.toHaveBeenCalled();
  await shareContent('post',51);
  expect(mockRpc).toHaveBeenCalledWith('record_recommendation_share_v1',expect.objectContaining({p_outcome:'completed',p_platform:'ios'}));
});
it('keeps sharing usable after opt-out and across identity changes without uploading a signal', async () => {
  share.mockImplementationOnce(async () => { mockOwner='second'; return {action:'sharedAction'}; });
  await shareContent('outing',42);
  expect(mockRpc).not.toHaveBeenCalled();
  mockOwner='viewer';
  await setRecommendationPreferences('viewer',false);
  mockRpc.mockClear();
  await shareContent('outing',42);
  expect(mockRpc).not.toHaveBeenCalled();
  expect(share).toHaveBeenCalledTimes(2);
});
