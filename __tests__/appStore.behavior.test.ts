jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('@env', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
}), { virtual: true });

jest.mock('../src/lib/supabaseClient.ts', () => {
  const chain = {
    select: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    maybeSingle: jest.fn(async () => ({ data: null, error: null })),
    limit: jest.fn(async () => ({ data: [], error: null })),
    insert: jest.fn(async () => ({ data: null, error: null })),
    update: jest.fn(() => chain),
    delete: jest.fn(() => chain),
    upsert: jest.fn(async () => ({ data: null, error: null })),
    order: jest.fn(async () => ({ data: [], error: null })),
  };
  return {
    supabase: {
      auth: {
        onAuthStateChange: jest.fn(),
        getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
        getUser: jest.fn(),
        refreshSession: jest.fn(async () => ({ data: { session: null }, error: null })),
        signInWithPassword: jest.fn(),
        signUp: jest.fn(),
        signOut: jest.fn(async () => ({ error: null })),
        signInWithOAuth: jest.fn(),
      },
      channel: jest.fn(),
      removeChannel: jest.fn(async () => "ok"),
      from: jest.fn(() => chain),
      rpc: jest.fn(async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } })),
    },
  };
});

import { useAppStore, Group, Outing, Post } from '../src/store/appStore.ts';
import { restoreAppSession, watchAppSession } from '../src/features/auth/appSession.ts';
import { supabase } from '../src/lib/supabaseClient.ts';
import { createCustomActivity, resolveActivityIds } from '../src/features/activities/activityService.ts';
import { saveProfileEdits } from '../src/features/people/profileService.ts';

describe('custom activity persistence', () => {
  const owner = 'account-a';
  const legacy = { id: 'custom-star-gazing-1700000000000', label: 'Star Gazing', emoji: '🌟', category: 'Other' };
  const saved = { ...legacy, id: 'custom:account-a:canonical' };

  beforeEach(() => {
    useAppStore.getState().resetStore();
    useAppStore.setState({ session: { user: { id: owner } }, customActivities: [legacy] });
    jest.clearAllMocks();
  });

  it('writes canonical IDs for saved local selections and collapses duplicates', async () => {
    (supabase.rpc as jest.Mock)
      .mockReturnValueOnce({ single: async () => ({ data: saved, error: null }) })
      .mockResolvedValueOnce({ data: null, error: null });
    await expect(saveProfileEdits(owner, { activities: ['football', legacy.id, saved.id] })).resolves.toBe(true);
    expect(supabase.rpc).toHaveBeenNthCalledWith(1, 'create_custom_activity_v1', {
      p_owner: owner, p_label: 'Star Gazing', p_emoji: '🌟',
    });
    expect(supabase.rpc).toHaveBeenNthCalledWith(2, 'update_my_profile_v1', {
      p_owner: owner, p_patch: { activities: ['football', saved.id] },
    });
    expect(useAppStore.getState().profile.activities).toEqual(['football', saved.id]);
  });

  it('keeps the saved profile when the database rejects creating an activity', async () => {
    (supabase.rpc as jest.Mock).mockReturnValueOnce({ single: async () => ({ data: null, error: { message: 'offline' } }) });
    await expect(saveProfileEdits(owner, { activities: [legacy.id] })).resolves.toBe(false);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().profile.activities).toEqual([]);
  });

  it('reuses built-ins and reconstructs legacy labels absent from the cache', async () => {
    (supabase.rpc as jest.Mock).mockReturnValueOnce({ single: async () => ({ data: saved, error: null }) });
    await expect(createCustomActivity(owner, ' Football ', '✨')).resolves.toMatchObject({ id: 'football' });
    await expect(resolveActivityIds(owner, ['custom-star-gazing-10'])).resolves.toEqual([saved.id]);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith('create_custom_activity_v1', {
      p_owner: owner, p_label: 'star gazing', p_emoji: '✨',
    });
  });
});

describe('restoring authenticated app data', () => {
  const session = { user: { id: 'account-b' }, access_token: 'token-b' };

  beforeEach(() => {
    useAppStore.getState().resetStore();
    useAppStore.setState({ currentUserUid: 'account-a', savedPosts: [123], onboardingComplete: true });
    jest.clearAllMocks();
  });

  it('clears persisted account data when the auth session is gone', async () => {
    await expect(restoreAppSession()).resolves.toBe('signedOut');
    expect(useAppStore.getState()).toMatchObject({ currentUserUid: null, savedPosts: [], onboardingComplete: false });
  });

  it('preserves persisted data on a transient auth check error', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({ data: { session }, error: null });
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({ error: { message: 'Network request failed', status: 503 } });
    await expect(restoreAppSession()).resolves.toBe('unavailable');
    expect(useAppStore.getState().savedPosts).toEqual([123]);
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('keeps locally persisted state if refreshing an expired JWT fails offline', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({ data: { session }, error: null });
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({ error: { message: 'Expired JWT', status: 401 } });
    (supabase.auth.refreshSession as jest.Mock).mockResolvedValueOnce({ data: { session: null }, error: { message: 'Network request failed', status: 503 } });
    await expect(restoreAppSession()).resolves.toBe('unavailable');
    expect(useAppStore.getState().savedPosts).toEqual([123]);
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('clears the prior account before syncing a new identity', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({ data: { session }, error: null });
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({ data: { user: session.user }, error: null });
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({data: {
      profile: {id:'account-b', onboarding_completed_at:'2026-01-01'}, activities:[{activity_id:'cycling'}]
    }, error:null});
    await expect(restoreAppSession()).resolves.toBe('signedIn');
    expect(useAppStore.getState()).toMatchObject({currentUserUid:'account-b', savedPosts:[], session,
      onboardingComplete:true, profile:{activities:['cycling']}});
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith('get_my_onboarding_state_v1');
  });

  it('never resumes onboarding from an unavailable profile', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({ data: { session }, error: null });
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({ data: { user: session.user }, error: null });
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({data:null,error:{code:'57014',message:'timeout'}});
    await expect(restoreAppSession()).resolves.toBe('unavailable');
    expect(useAppStore.getState().savedPosts).toEqual([]);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
  });

  it('never infers a completed user needs to select interests again when they later clear them', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({ data: { session }, error: null });
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({ data: { user: session.user }, error: null });
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({data:{
      profile:{id:'account-b',onboarding_completed_at:'2026-01-01'},activities:[]
    },error:null});
    await expect(restoreAppSession()).resolves.toBe('signedIn');
    expect(useAppStore.getState()).toMatchObject({onboardingComplete:true,profile:{activities:[]}});
  });

  it('restores local preferences only for the owner and clears old account messages', async () => {
    useAppStore.setState({mutedUsers:[31],commentVotes:{7:-1},directConversations:[{id:123} as any]});
    const reply = (id:string) => ({data:{profile:{id,onboarding_completed_at:'2026-01-01'},activities:[]},error:null});
    (supabase.rpc as jest.Mock).mockResolvedValueOnce(reply('account-b'));
    await expect(restoreAppSession(session as any)).resolves.toBe('signedIn');
    expect(useAppStore.getState()).toMatchObject({mutedUsers:[],commentVotes:{},savedPosts:[],directConversations:[]});
    (supabase.rpc as jest.Mock).mockResolvedValueOnce(reply('account-a'));
    await expect(restoreAppSession({user:{id:'account-a'}} as any)).resolves.toBe('signedIn');
    expect(useAppStore.getState()).toMatchObject({mutedUsers:[31],commentVotes:{7:-1},savedPosts:[123],directConversations:[]});
  });

  it('does not let a slower restore replace the profile after switching accounts', async () => {
    let finish!: (value:unknown) => void;
    (supabase.rpc as jest.Mock).mockReturnValueOnce(new Promise(resolve => { finish=resolve; }));
    const slow=restoreAppSession(session as any);
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({data:{profile:{id:'account-c',name:'New owner'},activities:[]},error:null});
    await restoreAppSession({user:{id:'account-c'}} as any);
    finish({data:{profile:{id:'account-b',name:'Old owner'},activities:[]},error:null});
    await slow;
    expect(useAppStore.getState()).toMatchObject({currentUserUid:'account-c',profile:{name:'New owner'}});
  });
});

describe('session restore deadline', () => {
  let notify: (event: string, session: unknown) => void;
  let stop: () => void;
  const status = jest.fn();
  const session = { user: { id: 'owner' } };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    useAppStore.getState().resetStore();
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(callback => {
      notify = callback;
      return { data: { subscription: { unsubscribe: jest.fn() } } };
    });
    stop = watchAppSession(status);
  });
  afterEach(() => { stop(); jest.useRealTimers(); });

  it('enters guest mode immediately without rereading an empty auth store', () => {
    notify('INITIAL_SESSION', null);
    expect(status).toHaveBeenLastCalledWith('signedOut');
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
    expect(supabase.auth.getUser).not.toHaveBeenCalled();
  });

  it('validates a stored token remotely without a second local session read or onboarding fetch', async () => {
    useAppStore.setState({currentUserUid:'owner',onboardingComplete:true});
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({data:{user:session.user},error:null});
    notify('INITIAL_SESSION',{...session,access_token:'cached'});
    await jest.advanceTimersByTimeAsync(0);
    expect(status).toHaveBeenLastCalledWith('signedIn');
    expect(supabase.auth.getUser).toHaveBeenCalledWith('cached');
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('never opens one owner’s cached profile with a token for someone else', async () => {
    useAppStore.setState({currentUserUid:'owner',onboardingComplete:true});
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({data:{user:{id:'other'}},error:null});
    notify('INITIAL_SESSION',{...session,access_token:'different-owner'});
    await jest.advanceTimersByTimeAsync(0);
    expect(status).toHaveBeenLastCalledWith('signedOut');
    expect(useAppStore.getState().currentUserUid).toBeNull();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('offers a retry when auth never emits the initial session', () => {
    jest.advanceTimersByTime(20000);
    expect(status).toHaveBeenLastCalledWith('unavailable');
  });

  it('ignores a late profile response after a timeout and successful retry', async () => {
    let finish!: (value: unknown) => void;
    (supabase.rpc as jest.Mock).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    notify('SIGNED_IN', session);
    expect(supabase.rpc).not.toHaveBeenCalled();
    jest.advanceTimersByTime(20000);
    expect(status).toHaveBeenLastCalledWith('unavailable');
    stop();
    stop = watchAppSession(status);
    const profile = (name: string) => ({ data: { profile: { id: 'owner', name }, activities: [] }, error: null });
    (supabase.rpc as jest.Mock).mockResolvedValueOnce(profile('Current'));
    notify('SIGNED_IN', session);
    await jest.advanceTimersByTimeAsync(0);
    expect(status).toHaveBeenLastCalledWith('signedIn');
    finish(profile('Stale'));
    await jest.advanceTimersByTimeAsync(20000);
    expect(status).toHaveBeenLastCalledWith('signedIn');
    expect(useAppStore.getState().profile.name).toBe('Current');
  });
});

describe('appStore behavior', () => {
  beforeEach(() => {
    useAppStore.getState().resetStore();
  });

  const seedOuting = (overrides?: Partial<Outing>) => {
    const baseGroup: Group = {
      id: 11,
      name: 'Group Alpha',
      activity: 'football',
      members: 1,
      nextMeet: '',
      distance: 0,
      open: true,
      host: 'Host',
      coHost: null,
      consentRequired: false,
      outingDetails: '',
      customFields: [],
    };

    const baseOuting: Outing = {
      id: 101,
      title: 'Sunday Match',
      activity: 'football',
      group: 'Group Alpha',
      groupId: 11,
      date: '2026-04-01',
      time: '08:00',
      location: 'Park',
      attendees: 0,
      max: 10,
      visibility: 'public',
      joinMode: 'instant',
      invitedUserIds: [],
      outingDetails: '',
      createdBy: 7,
      hostUserId: 'host-user-id',
      host: 'Host',
    };

    useAppStore.setState({
      groups: [baseGroup],
      groupMembers: { 11: [7] },
      outings: [{ ...baseOuting, ...overrides }],
      outingParticipants: {},
      currentUserId: 1,
      notifications: [],
    });
  };

  const seedPost = (overrides?: Partial<Post>) => {
    const basePost: Post = {
      id: 501,
      user: 'Alice',
      avatar: 'AL',
      activity: 'football',
      time: 'Just now',
      text: 'Hello world',
      likes: 0,
      comments: 0,
    };

    useAppStore.setState({
      profile: {
        ...useAppStore.getState().profile,
        name: 'Alice',
        username: 'alice',
      },
      posts: [{ ...basePost, ...overrides }],
      commentsByPost: {},
      commentVotes: {},
      likedPosts: {},
      session: null,
    });
  };

  it('keeps an outing later today upcoming and excludes it from past outings', () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 3, 1, 10, 0));
    try {
      seedOuting({ date: '2026-04-01', time: '17:30' });
      useAppStore.setState({ outingParticipants: { 101: { 1: 'confirmed' } } });
      expect(useAppStore.getState().getMyUpcomingOutings().map(outing => outing.id)).toEqual([101]);
      expect(useAppStore.getState().getMyPastOutings()).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the confirmed attendee count when a pending request is withdrawn', () => {
    seedOuting({ attendees: 4 });
    useAppStore.setState({ outingParticipants: { 101: { 1: 'pending' } } });
    useAppStore.getState().leaveOuting(101);
    expect(useAppStore.getState().outings[0].attendees).toBe(4);
    expect(useAppStore.getState().outingParticipants[101][1]).toBeUndefined();
  });

  it('drops a feed response that arrives after sign-out', async () => {
    useAppStore.setState({ session: { user: { id: 'first-account' } } });
    let release!: (value: unknown) => void;
    (supabase.rpc as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const request = useAppStore.getState().fetchFeed();
    useAppStore.getState().resetStore();
    release({ data: [{ id: 55, text: 'Previous account post' }], error: null });
    await request;
    expect(useAppStore.getState().posts).toEqual([]);
  });

  it('allows anyone to see a public outing', () => {
    seedOuting({ visibility: 'public' });

    const visible = useAppStore.getState().canSeeOuting(101, 999);

    expect(visible).toBe(true);
  });

  it('hides private outing from non-invited users', () => {
    seedOuting({ visibility: 'private', invitedUserIds: [2, 3], createdBy: 7 });

    const visible = useAppStore.getState().canSeeOuting(101, 999);

    expect(visible).toBe(false);
  });

  it('creates pending RSVP for host-review outings', () => {
    seedOuting({ joinMode: 'host_review', attendees: 4, max: 8 });

    const status = useAppStore.getState().rsvpOuting(101, 1);
    const state = useAppStore.getState();

    expect(status).toBe('pending');
    expect(state.outingParticipants[101]?.[1]).toBe('pending');
    expect(state.outings.find((o) => o.id === 101)?.attendees).toBe(4);
  });

  it('confirms RSVP for instant-join outings and increments attendees', () => {
    seedOuting({ joinMode: 'instant', attendees: 2, max: 8 });

    const status = useAppStore.getState().rsvpOuting(101, 1);
    const state = useAppStore.getState();

    expect(status).toBe('confirmed');
    expect(state.outingParticipants[101]?.[1]).toBe('confirmed');
    expect(state.outings.find((o) => o.id === 101)?.attendees).toBe(3);
    expect(state.groupMembers[11]).toContain(1);
  });

  it('rejects invitation acceptance for users who are not invited', () => {
    seedOuting({ visibility: 'private', invitedUserIds: [2, 3], createdBy: 7 });

    const result = useAppStore.getState().acceptInvitation(101, 1);

    expect(result).toBe('blocked');
  });

  it('toggles like state and counter on posts', () => {
    seedPost({ likes: 10 });

    const firstToggle = useAppStore.getState().likePost(501);
    let state = useAppStore.getState();
    expect(firstToggle).toBe(true);
    expect(state.posts[0].likes).toBe(11);

    const secondToggle = useAppStore.getState().likePost(501);
    state = useAppStore.getState();
    expect(secondToggle).toBe(false);
    expect(state.posts[0].likes).toBe(10);
  });

  it('adds comment and increments the comment count', () => {
    seedPost({ comments: 3 });

    useAppStore.getState().addComment(501, 'Great post', null);
    const state = useAppStore.getState();

    expect(state.posts[0].comments).toBe(4);
    expect(state.commentsByPost[501]).toHaveLength(1);
    expect(state.commentsByPost[501][0].text).toBe('Great post');
  });

  it('adds comments locally when there is no authenticated session', async () => {
    seedPost();

    const result = await useAppStore.getState().addComment(501, 'Great post', null);

    expect(result).toBe(true);
    expect(useAppStore.getState().commentsByPost[501]).toHaveLength(1);
    expect(useAppStore.getState().commentsByPost[501][0].text).toBe('Great post');
  });

  it('reports local post creation as successful when there is no backend session', async () => {
    seedPost();
    const post = { ...useAppStore.getState().posts[0], id: 502, text: 'Local draft' };

    const result = await useAppStore.getState().createPost(post);

    expect(result).toBe(true);
    expect(useAppStore.getState().posts[0].id).toBe(502);
  });

  it('keeps posts from other authors when deletion is requested', async () => {
    seedPost({ user: 'Alice' });
    expect(await useAppStore.getState().deletePost(501)).toBe(false);
    expect(useAppStore.getState().posts).toHaveLength(1);
  });

  it('removes a deleted local post from saved posts and its cached thread', async () => {
    seedPost({ user: 'You' });
    useAppStore.setState({ savedPosts: [501], commentsByPost: { 501: [] }, likedPosts: { 501: true } });
    expect(await useAppStore.getState().deletePost(501)).toBe(true);
    expect(useAppStore.getState().posts).toHaveLength(0);
    expect(useAppStore.getState().savedPosts).toEqual([]);
    expect(useAppStore.getState().commentsByPost[501]).toBeUndefined();
  });

  it('tracks nested reply parent id for comments', () => {
    seedPost();

    useAppStore.getState().addComment(501, 'Parent comment', null);
    const parentId = useAppStore.getState().commentsByPost[501][0].id;
    useAppStore.getState().addComment(501, 'Reply comment', parentId);

    const comments = useAppStore.getState().commentsByPost[501];
    expect(comments).toHaveLength(2);
    expect(comments[1].parentId).toBe(parentId);
  });

  it('marks incoming messages read without marking own messages as seen', () => {
    const ownMessage = { id: 1, fromUserId: 1, text: 'Sent', time: '10:00', read: false };
    const incomingMessage = { id: 2, fromUserId: 2, text: 'Received', time: '10:01', read: false };
    useAppStore.setState({
      directConversations: [{ id: 7, userId: 2, messages: [ownMessage, incomingMessage], updatedAt: 1 }],
      currentUserId: 1,
      session: null,
    });

    useAppStore.getState().markConversationRead(7, 'direct');

    const messages = useAppStore.getState().directConversations[0].messages;
    expect(messages[0].read).toBe(false);
    expect(messages[1].read).toBe(true);
  });

  it('prevents editing posts by non-authors', async () => {
    seedPost({ user: 'Bob', authorUserId: 'another-user' });

    const result = await useAppStore.getState().updatePost(501, 'Updated text');

    expect(result.error).toBe('Only the author can edit this post.');
    expect(useAppStore.getState().posts[0].text).toBe('Hello world');
  });

  it('edits own post locally when session is not connected', async () => {
    seedPost({ user: 'You' });

    const result = await useAppStore.getState().updatePost(501, '  Updated text  ');

    expect(result.error).toBeNull();
    expect(useAppStore.getState().posts[0].text).toBe('Updated text');
  });
});

describe('message mutations', () => {
  beforeEach(() => {
    useAppStore.getState().resetStore();
    useAppStore.setState({
      currentUserId: 5, session: { user: { id: 'owner' } },
      directConversations: [{ id: 6, userId: 8, updatedAt: 0, messages: [{ id: 10, fromUserId: 5, text: 'Original', time: '' }] }],
    });
    jest.clearAllMocks();
  });

  it('keeps the message when the server rejects edits and deletes', async () => {
    const store = useAppStore.getState();
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ error: { code: '42501' } });
    expect(await store.editMessage(6, 'direct', 10, 'Changed')).toBe('backend_error');
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ error: { code: '42501' } });
    expect(await store.deleteMessage(6, 'direct', 10)).toBe('backend_error');
    expect(useAppStore.getState().directConversations[0].messages[0]).toMatchObject({ text: 'Original' });
  });

  it('validates edits and updates only after acknowledgment', async () => {
    const store = useAppStore.getState();
    expect(await store.editMessage(6, 'direct', 10, 'x'.repeat(2001))).toBe('too_long');
    expect(supabase.rpc).not.toHaveBeenCalled();
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ error: null });
    expect(await store.editMessage(6, 'direct', 10, ' Changed ')).toBe('updated');
    expect(useAppStore.getState().directConversations[0].messages[0]).toMatchObject({ text: 'Changed', edited: true });
  });
});

it('marks only the selected local group when its ID overlaps a different conversation ID', () => {
  const base = {memberIds:[1],name:'Chat',createdBy:1,updatedAt:1,messages:[],unreadCount:2};
  useAppStore.setState({chatGroups:[
    {...base,id:4,backendConversationId:77},
    {...base,id:77,backendConversationId:90},
  ]});
  useAppStore.getState().markConversationRead(77,'group');
  expect(useAppStore.getState().chatGroups.map(group => group.unreadCount)).toEqual([2,0]);
  expect(supabase.rpc).toHaveBeenCalledWith('mark_my_conversation_read_v1',{p_conversation_id:90});
});


describe('live chat delivery', () => {
  const owner = '11111111-1111-4111-8111-111111111111';
  const peer = '22222222-2222-4222-8222-222222222222';
  const rows = (id: number, conversation_id: number) => ({ id, conversation_id, sender_id: peer, text: 'Delivered',
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
  let receive: (payload: any) => void;
  let status: (value: string) => void;
  let sync: jest.SpyInstance;
  beforeEach(async () => {
    useAppStore.getState().resetStore();
    jest.useFakeTimers();
    const channel = {
      on: jest.fn((_event, _config, cb) => { receive = cb; return channel; }),
      subscribe: jest.fn(cb => { status = cb; return channel; }),
    };
    (supabase.channel as jest.Mock).mockReturnValue(channel);
    useAppStore.setState({ session: { user: { id: owner } } as any, currentUserId: 1,
      directConversations: [{id: 10, backendConversationId: 10, messages: [], updatedAt: 0, unreadCount: 0, userId: 2}],
      chatGroups: [{id: 20, backendConversationId: 42, messages: [], updatedAt: 0, unreadCount: 0, name: 'Group', memberIds: [1,2], createdBy: 2}],
    });
    sync = jest.spyOn(useAppStore.getState(),'syncChatData').mockResolvedValue(undefined);
    useAppStore.getState().startChatRealtime();
    await Promise.resolve();
    await Promise.resolve();
  });
  afterEach(() => {
    useAppStore.getState().stopChatRealtime();
    sync.mockRestore();
    jest.useRealTimers();
  });
  it('hydrates a burst into the direct and group threads without a manual or full inbox refresh', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({data: [rows(71,10), rows(72,42)], error: null});
    const event = (id: number) => receive({ new: { id, text: 'enc:v1:k2:opaque' } });
    event(71); event(71); event(72);
    await jest.advanceTimersByTimeAsync(65);
    expect(supabase.rpc).toHaveBeenCalledWith('read_live_chat_messages_v1', { p_message_ids: [71,72] });
    const state = useAppStore.getState();
    expect(state.directConversations[0]).toMatchObject({ unreadCount: 1, messages: [{id:71,text:'Delivered'}] });
    expect(state.chatGroups[0]).toMatchObject({ unreadCount: 1, messages: [{id:72,text:'Delivered'}] });
    expect(sync).not.toHaveBeenCalled();
  });
  it('catches up on reconnect, falls back while disconnected, and stops work on blur', async () => {
    status('CHANNEL_ERROR');
    await jest.advanceTimersByTimeAsync(20000);
    expect(sync).toHaveBeenCalledTimes(2);
    status('SUBSCRIBED');
    await jest.advanceTimersByTimeAsync(20000);
    expect(sync).toHaveBeenCalledTimes(3);
    useAppStore.getState().stopChatRealtime();
    status('CLOSED');
    receive({new:{id:72}});
    await jest.advanceTimersByTimeAsync(20000);
    expect(sync).toHaveBeenCalledTimes(3);
  });
});

describe('area discovery pages', () => {
  const row = (id: number) => ({ id, start_time: '2027-01-01T12:00:00Z', title: 'Outing', is_private: false, max_attendees: 8 });
  it('keeps public discovery cards when the account snapshot finishes second', async () => {
    useAppStore.setState({ session: {user: {id:'owner'}} as any, outings: [] });
    const rpc = supabase.rpc as jest.Mock;
    let finishSnapshot!: (response: unknown) => void;
    const snapshot = new Promise(resolve => { finishSnapshot = resolve; });
    rpc.mockResolvedValueOnce({data: [row(5)]}).mockReturnValueOnce(snapshot);
    const chat = jest.spyOn(useAppStore.getState(), 'syncChatData').mockResolvedValue(undefined);
    try {
      const sync = useAppStore.getState().syncBackendData({ force: true });
      await Promise.resolve();
      expect(useAppStore.getState().outings.map(o => o.id)).toEqual([5]);
      finishSnapshot({ data: { outings: [row(6)], memberships: [
        {group_id: 4, user_id: 'owner'}, {group_id: 4, user_id: 'peer'}, {group_id: 4, user_id: 'peer'},
      ] } });
      await sync;
      expect(useAppStore.getState().outings.map(o => o.id).sort()).toEqual([5, 6]);
      const {groupMembers, currentUserId} = useAppStore.getState();
      expect(groupMembers[4]).toHaveLength(2);
      expect(groupMembers[4][0]).toBe(currentUserId);
      expect(groupMembers[4][1]).not.toBe(currentUserId);
    } finally {
      chat.mockRestore();
    }
  });
  it('drops a bootstrap reply captured before a committed RSVP and fetches a fresh snapshot', async () => {
    useAppStore.setState({session:{user:{id:'owner'}}, outings:[], outingParticipants:{}});
    let finish!: (reply: unknown) => void;
    const delayed = new Promise(resolve => { finish=resolve; });
    const rpc = supabase.rpc as jest.Mock;
    rpc.mockResolvedValueOnce({data:[]}).mockReturnValueOnce(delayed);
    const chat = jest.spyOn(useAppStore.getState(), 'syncChatData').mockResolvedValue(undefined);
    let finishFresh!: (reply: unknown) => void;
    const fresh = new Promise(resolve => { finishFresh=resolve; });
    try {
      const active = useAppStore.getState().syncBackendData({force:true});
      const guest = useAppStore.getState().currentUserId;
      useAppStore.setState(s => ({attendanceWriteRevision:s.attendanceWriteRevision+1, outingParticipants:{5:{[guest]:'confirmed'}}}));
      rpc.mockResolvedValueOnce({data:[]}).mockReturnValueOnce(fresh);
      finish({data:{outings:[],attendance:[]}});
      await active;
      expect(useAppStore.getState().outingParticipants[5][guest]).toBe('confirmed');
      finishFresh({data:{outings:[row(5)],attendance:[{outing_id:5,status:'going'}]}});
      await useAppStore.getState().syncBackendData();
      expect(useAppStore.getState().outingParticipants[5][guest]).toBe('confirmed');
    } finally { chat.mockRestore(); }
  });
  it('pages from the last displayed card and drops stale discovery-only cards on refresh', async () => {
    const rpc = supabase.rpc as jest.Mock;
    useAppStore.setState({ session: {user: {id:'owner'}} as any, outings: [] });
    rpc.mockResolvedValueOnce({data: Array.from({length:25}, (_,i) => row(i+1))});
    await useAppStore.getState().loadDiscoveryPage();
    expect(useAppStore.getState().outings).toHaveLength(24);
    rpc.mockResolvedValueOnce({data: [row(25)]});
    await useAppStore.getState().loadDiscoveryPage(true);
    expect(rpc).toHaveBeenLastCalledWith('get_area_outings_v1', {p_after:'2027-01-01T12:00:00Z', p_after_id:24});
    expect(useAppStore.getState().outings).toHaveLength(25);
    rpc.mockResolvedValueOnce({data: [row(2)]});
    await useAppStore.getState().loadDiscoveryPage();
    expect(useAppStore.getState().outings.map(o=>o.id)).toEqual([2]);
    expect(useAppStore.getState().discoveryCursor).toBeNull();
  });
});


describe('group admission', () => {
  const lookup = supabase.rpc as jest.Mock;
  const originalLookup = lookup.getMockImplementation();
  const originalFrom = (supabase.from as jest.Mock).getMockImplementation();
  afterEach(() => {
    lookup.mockImplementation(originalLookup!);
    (supabase.from as jest.Mock).mockImplementation(originalFrom!);
  });
  const insert = jest.fn();
  const group = { id: 211, members: 2, open: true } as Group;
  beforeEach(() => {
    useAppStore.getState().resetStore();
    useAppStore.setState({ groups: [group], outings: [], groupMembers: {}, currentUserId: 43, session: { user: { id: 'viewer' } } as any });
    jest.clearAllMocks();
    lookup.mockResolvedValue({ data: null, error: null });
    insert.mockResolvedValue({ error: null });
    (supabase.from as jest.Mock).mockReturnValue({ insert });
  });

  it('keeps the viewer outside after a server denial', async () => {
    insert.mockResolvedValueOnce({ error: { code: '42501' } });
    await expect(useAppStore.getState().joinGroup(group.id)).resolves.toBe('blocked');
    expect(useAppStore.getState().groupMembers).toEqual({});
    expect(useAppStore.getState().groups[0].members).toBe(2);
  });

  it('joins a standalone group after a confirmed insert', async () => {
    await expect(useAppStore.getState().joinGroup(group.id)).resolves.toBe('joined');
    expect(useAppStore.getState().groupMembers[group.id]).toEqual([43]);
    await expect(useAppStore.getState().joinGroup(group.id)).resolves.toBe('already');
    expect(useAppStore.getState().groups[0].members).toBe(3);
  });

  it('uses outing admission for a group linked to an outing', async () => {
    useAppStore.setState({ outings: [{ id: 7, groupId: group.id } as Outing] });
    lookup.mockResolvedValueOnce({ data: 7, error: null });
    await expect(useAppStore.getState().joinGroup(group.id)).resolves.toEqual({ outingId: 7 });
    expect(lookup).toHaveBeenCalledWith('get_group_outing_v1', { p_group: group.id });
    expect(insert).not.toHaveBeenCalled();
  });

  it('allows standalone membership when an unrelated outing references the same group', async () => {
    useAppStore.setState({ outings: [{ id: 9, groupId: group.id } as Outing] });
    await expect(useAppStore.getState().joinGroup(group.id)).resolves.toBe('joined');
    expect(lookup).toHaveBeenCalledWith('get_group_outing_v1', { p_group: group.id });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('keeps access closed when the group outing lookup fails', async () => {
    lookup.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } });
    await expect(useAppStore.getState().joinGroup(group.id)).resolves.toBe('blocked');
    expect(insert).not.toHaveBeenCalled();
    expect(useAppStore.getState().groupMembers).toEqual({});
  });

  it('guards the signed-in account when a membership write completes late', async () => {
    insert.mockImplementationOnce(async () => {
      useAppStore.setState({ session: null });
      return { error: null };
    });
    await expect(useAppStore.getState().joinGroup(group.id)).resolves.toBe('blocked');
    expect(useAppStore.getState().groupMembers).toEqual({});
  });

  test('updatePost edits an owned post outside state.posts via fallbackPost', async () => {
    const ownerUuid = '11111111-1111-4111-8111-111111111111';
    const maybeSingle = jest.fn(async () => ({ data: { id: 99901 }, error: null }));
    const select = jest.fn(() => ({ maybeSingle }));
    const eqUser = jest.fn(() => ({ select }));
    const eqId = jest.fn(() => ({ eq: eqUser }));
    const update = jest.fn(() => ({ eq: eqId }));
    const origFrom = supabase.from;
    (supabase as any).from = jest.fn(() => ({ update }));

    try {
      useAppStore.setState({
        session: { user: { id: ownerUuid } } as any,
        posts: [],
      });

      const fallbackPost = {
        id: 99901,
        authorUserId: ownerUuid,
        user: 'Test User',
        avatar: 'TU',
        activity: 'running',
        time: '12/1/2026',
        text: 'Old saved caption',
        likes: 0,
        comments: 0,
      };

      const result = await useAppStore.getState().updatePost(99901, 'Updated saved caption', fallbackPost);
      expect(result).toEqual({ error: null });
      expect(update).toHaveBeenCalledWith({text: 'Updated saved caption'});
      expect(eqId).toHaveBeenCalledWith('id', 99901);
      expect(eqUser).toHaveBeenCalledWith('user_id', ownerUuid);
      expect(useAppStore.getState().posts).toEqual([]);
    } finally {
      (supabase as any).from = origFrom;
    }
  });
});


describe('feed RPC outcomes and Saved-only mutations', () => {
  const owner = 'owner';
  const post = { id: 701, authorUserId: owner, user: 'Name', activity: 'running', avatar: 'NA',
    time: 'today', text: 'Original', likes: 1, comments: 0, likedByUser: true };
  beforeEach(() => {
    useAppStore.setState({session: {user: {id: owner}} as any, posts: [], savedPosts: [post.id], likedPosts: {}});
  });

  it.each([true, false])('removes a Saved-only post after confirmed deletion: %s', async confirmed => {
    const result = confirmed ? { data: {id: post.id}, error: null } : { data: null, error: { message: 'Denied' } };
    const match = jest.fn().mockReturnThis();
    const chain = {delete: jest.fn().mockReturnThis(), eq: match, select: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue(result)};
    (supabase.from as jest.Mock).mockReturnValueOnce(chain);
    expect(await useAppStore.getState().deletePost(post.id, post)).toBe(confirmed);
    expect(match.mock.calls).toEqual([['id', post.id], ['user_id', owner]]);
    expect(useAppStore.getState().savedPosts).toEqual(confirmed ? [] : [post.id]);
    expect(useAppStore.getState().posts).toEqual([]);
  });

  it('uses a Saved-only post’s loaded like state on the first tap', () => {
    const eqOwner = jest.fn(() => new Promise(() => {}));
    const eqPost = jest.fn(() => ({eq: eqOwner}));
    const remove = jest.fn(() => ({eq: eqPost}));
    (supabase.from as jest.Mock).mockReturnValueOnce({delete: remove});
    expect(useAppStore.getState().likePost(post.id, post.likedByUser)).toBe(false);
    expect(eqPost).toHaveBeenCalledWith('post_id', post.id);
    expect(eqOwner).toHaveBeenCalledWith('user_id', owner);
    expect(useAppStore.getState().likedPosts[post.id]).toBe(false);
  });

  it('reports feed RPC failures and successful empty refreshes', async () => {
    const rpc = supabase.rpc as jest.Mock;
    rpc.mockResolvedValueOnce({error: {message: 'offline'}}).mockResolvedValueOnce({data: [], error: null});
    await expect(useAppStore.getState().fetchFeed(undefined, undefined, {force: true})).resolves.toBe('failed');
    await expect(useAppStore.getState().fetchFeed(undefined, undefined, {force: true})).resolves.toBe('loaded');
    expect(rpc).toHaveBeenLastCalledWith('get_feed_v2', expect.objectContaining({p_user_id: owner}));
  });

  it.each([[1, 2], [3, 4]])('shares background reads but runs a forced refresh for %s, %s', async (lat, lng) => {
    const rpc = supabase.rpc as jest.Mock;
    rpc.mockClear();
    let finishOld!: (result: unknown) => void;
    rpc.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    rpc.mockResolvedValueOnce({data: [{id: 9, text: 'New'}], error: null});
    const {fetchFeed} = useAppStore.getState();
    const old = fetchFeed(1, 2);
    const shared = fetchFeed(1, 2);
    expect(rpc).toHaveBeenCalledTimes(1);
    const refreshed = fetchFeed(lat, lng, {force: true});
    expect(rpc).toHaveBeenCalledTimes(2);
    await expect(refreshed).resolves.toBe('loaded');
    expect(rpc).toHaveBeenLastCalledWith('get_feed_v2', expect.objectContaining({p_lat: lat, p_lng: lng}));
    finishOld({data: [{id: 8, text: 'Stale'}], error: null});
    await Promise.all([old, shared]);
    expect(useAppStore.getState().posts.map(item => item.id)).toEqual([9]);
  });

  it('does not return an earlier account or refresh after a change of user', async () => {
    const rpc = supabase.rpc as jest.Mock;
    let finishOld!: (result: unknown) => void;
    rpc.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    rpc.mockResolvedValueOnce({data: [{id: 12}], error: null});
    const {fetchFeed} = useAppStore.getState();
    const old = fetchFeed(1, 2);
    useAppStore.setState({session: {user: {id: 'new-owner'}} as any});
    const next = fetchFeed(1, 2);
    expect(rpc).toHaveBeenLastCalledWith('get_feed_v2', expect.objectContaining({p_user_id: 'new-owner'}));
    await expect(next).resolves.toBe('loaded');
    finishOld({data: [{id: 8}], error: null});
    await expect(old).resolves.toBe('superseded');
    expect(useAppStore.getState().posts.map(item => item.id)).toEqual([12]);
  });

  it('preserves another account’s post if an earlier caption edit fails', async () => {
    let finish!: (response: any) => void;
    const chain = {update: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(), maybeSingle: () => new Promise(resolve => { finish = resolve; })};
    (supabase.from as jest.Mock).mockReturnValueOnce(chain);
    useAppStore.setState({posts: [post]});
    const edit = useAppStore.getState().updatePost(post.id, 'Edited');
    useAppStore.setState({session: {user: {id: 'other'}} as any, posts: [{...post, text: 'Another account'}]});
    finish({data: null, error: {message: 'offline'}});
    expect((await edit).error).toBeTruthy();
    expect(useAppStore.getState().posts[0].text).toBe('Another account');
  });
});
