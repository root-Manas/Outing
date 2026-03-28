jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('@env', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
}), { virtual: true });

jest.mock('../src/services/supabaseClient', () => {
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
        getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
        refreshSession: jest.fn(async () => ({ data: { session: null }, error: null })),
        signInWithPassword: jest.fn(),
        signUp: jest.fn(),
        signOut: jest.fn(async () => ({ error: null })),
        signInWithOAuth: jest.fn(),
      },
      from: jest.fn(() => chain),
      rpc: jest.fn(async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } })),
    },
  };
});

import { useAppStore, Group, Outing, Post } from '../src/store/appStore';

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

  it('tracks nested reply parent id for comments', () => {
    seedPost();

    useAppStore.getState().addComment(501, 'Parent comment', null);
    const parentId = useAppStore.getState().commentsByPost[501][0].id;
    useAppStore.getState().addComment(501, 'Reply comment', parentId);

    const comments = useAppStore.getState().commentsByPost[501];
    expect(comments).toHaveLength(2);
    expect(comments[1].parentId).toBe(parentId);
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
