import { create } from 'zustand';
import { EventItem, EVENTS, Group, GROUPS, PEOPLE, Post, MOCK_POSTS } from '../data/mock';

export type OutingVisibility = 'public' | 'private';
export type JoinMode = 'instant' | 'host_review';
export type ParticipantStatus = 'invited' | 'pending' | 'confirmed' | 'attended' | 'missed' | 'cancelled';
export type ProfileVisibility = 'public' | 'private';
export type NotificationType =
  | 'follow'
  | 'follow_request'
  | 'chat_request'
  | 'note'
  | 'outing_request'
  | 'outing_approved'
  | 'outing_declined'
  | 'safety'
  | 'system';

export type ChatRequestStatus = 'requested' | 'already' | 'blocked' | 'self' | 'not_required';
export type SendNoteStatus = 'sent' | 'already' | 'blocked' | 'self' | 'empty' | 'not_required';
export type DirectMessageSendStatus =
  | 'sent'
  | 'empty'
  | 'conversation_not_found'
  | 'profile_private'
  | 'blocked'
  | 'forbidden_user';
export type GroupMessageSendStatus = 'sent' | 'empty' | 'group_not_found' | 'not_member' | 'forbidden_user';
export type CreateChatGroupResult =
  | { status: 'created'; groupId: number }
  | { status: 'member_required' | 'name_too_long' | 'forbidden_user' };

export interface Outing extends EventItem {
  visibility: OutingVisibility;
  joinMode: JoinMode;
  invitedUserIds: number[];
  outingDetails: string;
  createdBy: number;
}

export interface DirectMessage {
  id: number;
  fromUserId: number;
  text: string;
  time: string;
  read?: boolean;
}

export interface DirectConversation {
  id: number;
  userId: number;
  messages: DirectMessage[];
  updatedAt: number;
  unreadCount?: number;
}

export interface ChatGroupThread {
  id: number;
  name: string;
  memberIds: number[];
  messages: DirectMessage[];
  createdBy: number;
  updatedAt: number;
  unreadCount?: number;
}

export interface FeedComment {
  id: number;
  parentId: number | null;
  user: string;
  text: string;
  createdAt: number;
  score: number;
}

export interface MockIncomingRequest {
  id: number;
  userId: number;
  type: 'chat' | 'note';
  text?: string;
  time: string;
}

export interface NotificationItem {
  id: number;
  type: NotificationType;
  message: string;
  createdAt: string;
  read: boolean;
  userId?: number;
  outingId?: number;
  groupId?: number;
  chatId?: number;
}

interface CreateOutingPayload {
  title: string;
  activity: string;
  date: string;
  time: string;
  location: string;
  outingDetails: string;
  visibility: OutingVisibility;
  joinMode: JoinMode;
  max: number;
  newGroupName?: string;
  invitedUserIds: number[];
}

interface ProfileSummary {
  id: number;
  name: string;
  initials: string;
  skill: string;
  points: number;
  sessions: number;
  streak: number;
  rank: number;
  cityTotal: number;
  city: string;
  memberSince: string;
  recent: { event: string; pts: number; date: string }[];
  bio: string;
  activities: string[];
  email?: string;
  mobile?: string;
  discover?: string;
}

interface AppState {
  currentUserId: number;
  onboardingComplete: boolean;
  profile: ProfileSummary;
  groups: Group[];
  outings: Outing[];
  profileVisibility: Record<number, ProfileVisibility>;
  groupMembers: Record<number, number[]>;
  outingParticipants: Record<number, Record<number, ParticipantStatus>>;
  follows: number[];
  followRequests: number[];
  incomingFollows: number[];
  chatRequests: number[];
  noteRequests: number[];
  blockedUsers: number[];
  mutedUsers: number[];
  reportedUsers: number[];
  savedPosts: number[];
  notifications: NotificationItem[];
  directConversations: DirectConversation[];
  chatGroups: ChatGroupThread[];
  incomingRequests: MockIncomingRequest[];
  
  posts: Post[];
  likedPosts: Record<number, boolean>;
  commentsByPost: Record<number, FeedComment[]>;
  commentVotes: Record<number, -1 | 0 | 1>;

  setOnboardingComplete: (value: boolean) => void;
  completeOnboarding: (data: { name: string; email: string; mobile: string; activities: string[]; discover: string }) => void;
  getProfile: () => ProfileSummary;
  updateProfile: (patch: Partial<ProfileSummary>) => void;
  createOuting: (payload: CreateOutingPayload) => { outingId: number; groupId: number };
  getOutingStatus: (outingId: number, userId?: number) => ParticipantStatus | null;
  isUserInvited: (outingId: number, userId?: number) => boolean;
  canSeeOuting: (outingId: number, userId?: number) => boolean;
  getPendingOutingRequests: (outingId: number) => number[];
  rsvpOuting: (outingId: number, userId?: number) => 'confirmed' | 'pending' | 'blocked' | 'full' | 'already';
  acceptInvitation: (outingId: number, userId?: number) => 'confirmed' | 'full' | 'blocked' | 'already';
  approveOutingRequest: (outingId: number, requestUserId: number, hostId?: number) => 'confirmed' | 'full' | 'blocked' | 'not_pending';
  declineOutingRequest: (outingId: number, requestUserId: number, hostId?: number) => 'declined' | 'blocked' | 'not_pending';
  followUser: (targetId: number) => 'followed' | 'requested' | 'already';
  requestChat: (targetId: number) => ChatRequestStatus;
  sendNote: (targetId: number, noteText: string) => SendNoteStatus;
  canMessageUser: (targetId: number) => boolean;
  getFollowState: (targetId: number) => 'following' | 'requested' | 'follow';
  isFriend: (targetId: number) => boolean;
  openDirectConversation: (targetId: number, userId?: number) => number;
  createDirectConversation: (targetId: number, userId?: number) => number;
  sendDirectMessage: (conversationId: number, text: string, userId?: number) => DirectMessageSendStatus;
  createChatGroup: (name: string, memberIds: number[], userId?: number) => CreateChatGroupResult;
  sendGroupMessage: (groupId: number, text: string, userId?: number) => GroupMessageSendStatus;
  joinGroup: (groupId: number, userId?: number) => 'joined' | 'already' | 'blocked';
  getGroupById: (groupId: number) => Group | null;
  getGroupMembers: (groupId: number) => number[];
  toggleSavedPost: (postId: number) => boolean;
  isPostSaved: (postId: number) => boolean;
  likePost: (postId: number) => boolean;
  addComment: (postId: number, text: string, replyToCommentId: number | null) => void;
  toggleCommentVote: (commentId: number, direction: 1 | -1) => void;
  reportPost: (postId: number) => void;
  blockUser: (targetId: number) => 'blocked' | 'already';
  muteUser: (targetId: number) => 'muted' | 'already';
  reportUser: (targetId: number) => 'reported';
  isBlocked: (targetId: number) => boolean;
  isMuted: (targetId: number) => boolean;
  acceptChatRequest: (requestId: number) => void;
  declineChatRequest: (requestId: number) => void;
  markConversationRead: (id: number, type: 'direct' | 'group') => void;
  markNotificationRead: (id: number) => void;
  markAllNotificationsRead: () => void;
  getMyUpcomingOutings: () => Outing[];
  getMyPendingOutings: () => Outing[];
  getMyHostedOutings: () => Outing[];
  getMyPastOutings: () => Outing[];
}

const initialOutings: Outing[] = EVENTS.map((event, idx) => ({
  ...event,
  visibility: idx % 3 === 0 ? 'private' : 'public',
  joinMode: idx % 2 === 0 ? 'instant' : 'host_review',
  invitedUserIds: idx % 3 === 0 ? [1, 2, 4] : [2, 3],
  outingDetails:
    idx % 2 === 0
      ? 'Please arrive ten minutes early with suitable gear and hydration.'
      : 'This session starts on time. Bring essentials and check updates in the outing thread.',
  createdBy: 1,
}));

const seededParticipants: Record<number, Record<number, ParticipantStatus>> = {};
initialOutings.forEach((outing) => {
  const record: Record<number, ParticipantStatus> = {};
  outing.invitedUserIds.forEach((userId) => {
    record[userId] = 'invited';
  });
  seededParticipants[outing.id] = record;
});

const seededGroupMembers: Record<number, number[]> = {
  1:  [1, 2, 3, 5, 7, 12],       // Pune Sunday Joggers
  2:  [1, 4, 6, 10, 15],         // Koregaon Chess Club
  3:  [1, 3, 13, 17],            // Aundh FC
  4:  [1, 5, 9, 15, 18],         // Viman Nagar Cyclists
  5:  [1, 2, 5, 14, 6],          // Trail Trekkers Pune
  6:  [1, 7, 13],                // Kalyani Nagar Hoops
  7:  [1, 2, 8, 14],             // Morning Flow Yoga
  8:  [1, 6, 10, 16],            // Deccan Smashers
  9:  [1, 11, 4],                // Kothrud Tennis Vets
  10: [1, 12, 2, 6],             // Baner Frisbee Turf
  11: [1, 3, 7, 17],             // group 11
  12: [1, 8, 18, 11],            // group 12
  13: [1, 9, 5, 14],             // group 13
};

const visibilityMap: Record<number, ProfileVisibility> = {
  1: 'public',
  2: 'public',
  3: 'private',
  4: 'public',
  5: 'private',
  6: 'public',
};

const unique = (list: number[]) => Array.from(new Set(list));
const timeLabel = () => new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
const dateLabel = () => new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const nextUpdatedAt = (maxCurrent: number) => {
  const now = Date.now();
  return now > maxCurrent ? now : maxCurrent + 1;
};
const sortThreadsByRecent = <T extends { id: number; updatedAt: number }>(list: T[]) =>
  [...list].sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));

let idCounter = 10000;
const nextId = () => {
  idCounter += 1;
  return idCounter;
};

const addUserToGroup = (groups: Group[], groupMembers: Record<number, number[]>, groupId: number, userId: number) => {
  const current = groupMembers[groupId] || [];
  if (current.includes(userId)) {
    return { groups, groupMembers };
  }
  const nextMembers = [...current, userId];
  return {
    groupMembers: { ...groupMembers, [groupId]: nextMembers },
    groups: groups.map((group) => (group.id === groupId ? { ...group, members: group.members + 1 } : group)),
  };
};

const initialNotifications: NotificationItem[] = [
  { id: nextId(), type: 'system', message: 'Welcome to Outing. Build your circle and join your next outing.', createdAt: dateLabel(), read: false },
];

const initialDirectConversations: DirectConversation[] = [
  {
    id: 1,
    userId: 2,
    updatedAt: Date.now() - 1000 * 60 * 25,
    unreadCount: 0,
    messages: [
      { id: nextId(), fromUserId: 2, text: 'Morning run tomorrow?', time: '10:30', read: true },
      { id: nextId(), fromUserId: 1, text: 'Yes, see you at 6.', time: '10:32', read: true },
    ],
  },
  {
    id: 2,
    userId: 4,
    updatedAt: Date.now() - 1000 * 60 * 60 * 12,
    unreadCount: 1,
    messages: [{ id: nextId(), fromUserId: 4, text: 'Chess group is meeting on Saturday.', time: 'Yesterday', read: false }],
  },
];

const initialChatGroups: ChatGroupThread[] = [
  {
    id: 101,
    name: 'Sunday Trail Crew',
    memberIds: [1, 2, 4],
    createdBy: 1,
    updatedAt: Date.now() - 1000 * 60 * 60 * 2,
    unreadCount: 2,
    messages: [
      { id: nextId(), fromUserId: 2, text: 'Carpool from Koregaon Park?', time: '09:05', read: false },
      { id: nextId(), fromUserId: 1, text: 'Yes. I can pick up two people.', time: '09:10', read: true },
    ],
  },
];

const initialIncomingRequests: MockIncomingRequest[] = [
  { id: 1, userId: 3, type: 'note', text: 'Hey Manas, I saw you at the tennis match. Want to rally sometime?', time: '2 hours ago' },
  { id: 2, userId: 5, type: 'chat', time: 'Yesterday' },
];

export const useAppStore = create<AppState>((set, get) => ({
  currentUserId: 1,
  onboardingComplete: false,
  profile: {
    id: 1,
    name: 'Manas',
    initials: 'ME',
    skill: 'advanced',
    points: 420,
    sessions: 38,
    streak: 5,
    rank: 142,
    cityTotal: 4820,
    city: 'Pune',
    memberSince: '2025',
    recent: [
      { event: 'Session attended', pts: 10, date: 'Today' },
      { event: '3-session streak', pts: 30, date: 'Yesterday' },
      { event: 'Vouched by member', pts: 25, date: 'Monday' },
    ],
    bio: 'Outdoor enthusiast. Let’s explore!',
    activities: [],
    email: '',
    mobile: '',
  },
  groups: GROUPS,
  outings: initialOutings,
  profileVisibility: visibilityMap,
  groupMembers: seededGroupMembers,
  outingParticipants: seededParticipants,
  follows: [2],
  followRequests: [],
  incomingFollows: [2, 4, 6],
  chatRequests: [],
  noteRequests: [],
  blockedUsers: [],
  mutedUsers: [],
  reportedUsers: [],
  savedPosts: [],
  notifications: initialNotifications,
  directConversations: initialDirectConversations,
  chatGroups: initialChatGroups,
  incomingRequests: initialIncomingRequests,
  
  posts: MOCK_POSTS,
  likedPosts: {},
  commentsByPost: {},
  commentVotes: {},

  setOnboardingComplete: (value) => set({ onboardingComplete: value }),

  completeOnboarding: (data) => {
    set((state) => ({
      onboardingComplete: true,
      profile: {
        ...state.profile,
        name: data.name,
        initials: data.name
          .split(' ')
          .map((n) => n[0])
          .join('')
          .toUpperCase(),
        email: data.email,
        mobile: data.mobile,
        activities: data.activities,
        discover: data.discover,
        bio: `I'm interested in ${data.activities.join(', ')}. Let's connect!`,
      },
    }));
  },

  getProfile: () => get().profile,

  updateProfile: (patch) => {
    set((state) => ({
      profile: { ...state.profile, ...patch },
    }));
  },

  createOuting: (payload) => {
    const state = get();
    let groups = [...state.groups];
    let groupMembers = { ...state.groupMembers };

    const newGroupId = Math.max(0, ...groups.map((g) => g.id)) + 1;
    const targetGroupId = newGroupId;
    const groupName = payload.newGroupName?.trim() || `${payload.title} Group`;
    
    const newGroup: Group = {
      id: newGroupId,
      name: groupName,
      activity: payload.activity,
      members: 1,
      nextMeet: `${payload.date} · ${payload.time}`,
      distance: 1.5,
      open: payload.visibility === 'public',
      host: PEOPLE.find((p) => p.id === state.currentUserId)?.name || 'Host',
      coHost: null,
      consentRequired: payload.joinMode === 'host_review',
      outingDetails: payload.outingDetails,
      customFields: ['Emergency Contact'],
    };
    
    groups = [newGroup, ...groups];
    groupMembers[newGroupId] = [state.currentUserId];

    const targetGroup = newGroup;
    const outingId = Math.max(...state.outings.map((o) => o.id), 0) + 1;
    const newOuting: Outing = {
      id: outingId,
      title: payload.title,
      activity: payload.activity,
      group: targetGroup?.name || 'Outing Group',
      groupId: targetGroup?.id || targetGroupId,
      date: payload.date,
      time: payload.time,
      location: payload.location,
      attendees: 0,
      max: payload.max,
      visibility: payload.visibility,
      joinMode: payload.joinMode,
      invitedUserIds: payload.invitedUserIds,
      outingDetails: payload.outingDetails,
      createdBy: state.currentUserId,
    };

    const outingParticipants = { ...state.outingParticipants, [outingId]: {} as Record<number, ParticipantStatus> };
    payload.invitedUserIds.forEach((userId) => {
      outingParticipants[outingId][userId] = 'invited';
    });

    const newChatGroup: ChatGroupThread = {
      id: targetGroupId,
      name: groupName,
      memberIds: [state.currentUserId, ...payload.invitedUserIds],
      messages: [
        {
          id: nextId(),
          fromUserId: state.currentUserId,
          text: `Created the ${payload.title} outing. Let's plan!`,
          time: timeLabel(),
        }
      ],
      createdBy: state.currentUserId,
      updatedAt: Date.now(),
    };

    set({
      groups,
      groupMembers,
      outings: [newOuting, ...state.outings],
      outingParticipants,
      chatGroups: [newChatGroup, ...state.chatGroups],
      notifications: [
        {
          id: nextId(),
          type: 'system',
          message: `Outing published: ${newOuting.title}.`,
          createdAt: dateLabel(),
          read: false,
          outingId: outingId,
        },
        ...state.notifications,
      ],
    });

    return { outingId, groupId: targetGroup?.id || targetGroupId };
  },

  getOutingStatus: (outingId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    return state.outingParticipants[outingId]?.[uid] || null;
  },

  isUserInvited: (outingId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing) return false;
    return outing.invitedUserIds.includes(uid);
  },

  canSeeOuting: (outingId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing) return false;
    if (outing.visibility === 'public') return true;
    if (outing.createdBy === uid) return true;
    if (outing.invitedUserIds.includes(uid)) return true;
    return state.outingParticipants[outingId]?.[uid] === 'confirmed';
  },

  getPendingOutingRequests: (outingId) => {
    const state = get();
    const participants = state.outingParticipants[outingId] || {};
    return Object.entries(participants)
      .filter(([, status]) => status === 'pending')
      .map(([uid]) => Number(uid));
  },

  rsvpOuting: (outingId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing) return 'blocked';
    const currentStatus = state.outingParticipants[outingId]?.[uid];
    if (currentStatus === 'confirmed' || currentStatus === 'pending') return 'already';
    if (outing.attendees >= outing.max) return 'full';
    if (outing.visibility === 'private' && !outing.invitedUserIds.includes(uid) && outing.createdBy !== uid) return 'blocked';

    const outingParticipants = { ...state.outingParticipants, [outingId]: { ...(state.outingParticipants[outingId] || {}) } };
    let groups = [...state.groups];
    let groupMembers = { ...state.groupMembers };
    const outings = state.outings.map((item) => ({ ...item }));
    const notifications = [...state.notifications];

    if (outing.joinMode === 'host_review') {
      outingParticipants[outingId][uid] = 'pending';
      notifications.unshift({
        id: nextId(),
        type: 'outing_request',
        message: `${PEOPLE.find((p) => p.id === uid)?.name || 'A member'} requested a place in ${outing.title}.`,
        createdAt: dateLabel(),
        read: false,
        outingId: outing.id,
        userId: uid,
      });
      set({ outingParticipants, notifications });
      return 'pending';
    }

    outingParticipants[outingId][uid] = 'confirmed';
    const targetOuting = outings.find((o) => o.id === outingId);
    if (targetOuting) targetOuting.attendees += 1;
    const grouped = addUserToGroup(groups, groupMembers, outing.groupId, uid);
    groups = grouped.groups;
    groupMembers = grouped.groupMembers;

    notifications.unshift({
      id: nextId(),
      type: 'outing_approved',
      message: `You are confirmed for ${outing.title}.`,
      createdAt: dateLabel(),
      read: false,
      outingId: outing.id,
    });

    set({ outings, outingParticipants, groupMembers, groups, notifications });
    return 'confirmed';
  },

  acceptInvitation: (outingId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing) return 'blocked';
    if (!outing.invitedUserIds.includes(uid) && outing.createdBy !== uid) return 'blocked';
    const currentStatus = state.outingParticipants[outingId]?.[uid];
    if (currentStatus === 'confirmed') return 'already';
    if (outing.attendees >= outing.max) return 'full';

    const outings = state.outings.map((item) => ({ ...item }));
    const outingParticipants = { ...state.outingParticipants, [outingId]: { ...(state.outingParticipants[outingId] || {}) } };
    let groups = [...state.groups];
    let groupMembers = { ...state.groupMembers };
    const notifications = [...state.notifications];

    outingParticipants[outingId][uid] = 'confirmed';
    const targetOuting = outings.find((o) => o.id === outingId);
    if (targetOuting) targetOuting.attendees += 1;
    const grouped = addUserToGroup(groups, groupMembers, outing.groupId, uid);
    groups = grouped.groups;
    groupMembers = grouped.groupMembers;

    notifications.unshift({
      id: nextId(),
      type: 'outing_approved',
      message: `Invitation accepted for ${outing.title}.`,
      createdAt: dateLabel(),
      read: false,
      outingId: outing.id,
    });

    set({ outings, outingParticipants, groupMembers, groups, notifications });
    return 'confirmed';
  },

  approveOutingRequest: (outingId, requestUserId, hostId) => {
    const state = get();
    const actingHost = hostId || state.currentUserId;
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing || outing.createdBy !== actingHost) return 'blocked';
    const status = state.outingParticipants[outingId]?.[requestUserId];
    if (status !== 'pending') return 'not_pending';
    if (outing.attendees >= outing.max) return 'full';

    const outings = state.outings.map((item) => ({ ...item }));
    const outingParticipants = { ...state.outingParticipants, [outingId]: { ...(state.outingParticipants[outingId] || {}) } };
    let groups = [...state.groups];
    let groupMembers = { ...state.groupMembers };
    const notifications = [...state.notifications];

    outingParticipants[outingId][requestUserId] = 'confirmed';
    const targetOuting = outings.find((o) => o.id === outingId);
    if (targetOuting) targetOuting.attendees += 1;

    const grouped = addUserToGroup(groups, groupMembers, outing.groupId, requestUserId);
    groups = grouped.groups;
    groupMembers = grouped.groupMembers;

    notifications.unshift({
      id: nextId(),
      type: 'outing_approved',
      message: `Request approved for ${PEOPLE.find((p) => p.id === requestUserId)?.name || 'member'} in ${outing.title}.`,
      createdAt: dateLabel(),
      read: false,
      outingId: outingId,
      userId: requestUserId,
    });

    set({ outings, outingParticipants, groups, groupMembers, notifications });
    return 'confirmed';
  },

  declineOutingRequest: (outingId, requestUserId, hostId) => {
    const state = get();
    const actingHost = hostId || state.currentUserId;
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing || outing.createdBy !== actingHost) return 'blocked';
    const status = state.outingParticipants[outingId]?.[requestUserId];
    if (status !== 'pending') return 'not_pending';

    const outingParticipants = { ...state.outingParticipants, [outingId]: { ...(state.outingParticipants[outingId] || {}) } };
    delete outingParticipants[outingId][requestUserId];

    const notifications: NotificationItem[] = [
      {
        id: nextId(),
        type: 'outing_declined',
        message: `Request declined for ${PEOPLE.find((p) => p.id === requestUserId)?.name || 'member'} in ${outing.title}.`,
        createdAt: dateLabel(),
        read: false,
        outingId: outingId,
        userId: requestUserId,
      },
      ...state.notifications,
    ];

    set({ outingParticipants, notifications });
    return 'declined';
  },

  followUser: (targetId) => {
    const state = get();
    if (targetId === state.currentUserId || state.blockedUsers.includes(targetId)) return 'already';
    if (state.follows.includes(targetId)) return 'already';
    if (state.followRequests.includes(targetId)) return 'already';
    const visibility = state.profileVisibility[targetId] || 'public';
    if (visibility === 'private') {
      set({
        followRequests: [...state.followRequests, targetId],
        notifications: [
          {
            id: nextId(),
            type: 'follow_request',
            message: `Follow request sent to ${PEOPLE.find((p) => p.id === targetId)?.name || 'member'}.`,
            createdAt: dateLabel(),
            read: false,
            userId: targetId,
          },
          ...state.notifications,
        ],
      });
      return 'requested';
    }
    set({
      follows: [...state.follows, targetId],
      notifications: [
        {
          id: nextId(),
          type: 'follow',
          message: `You followed ${PEOPLE.find((p) => p.id === targetId)?.name || 'a member'}.`,
          createdAt: dateLabel(),
          read: false,
          userId: targetId,
        },
        ...state.notifications,
      ],
    });
    return 'followed';
  },

  requestChat: (targetId) => {
    const state = get();
    if (targetId === state.currentUserId) return 'self';
    if (state.blockedUsers.includes(targetId)) return 'blocked';
    if ((state.profileVisibility[targetId] || 'public') === 'public') return 'not_required';
    if (state.chatRequests.includes(targetId)) return 'already';
    set({
      chatRequests: [...state.chatRequests, targetId],
      notifications: [
        {
          id: nextId(),
          type: 'chat_request',
          message: `Chat request sent to ${PEOPLE.find((p) => p.id === targetId)?.name || 'member'}.`,
          createdAt: dateLabel(),
          read: false,
          userId: targetId,
        },
        ...state.notifications,
      ],
    });
    return 'requested';
  },

  sendNote: (targetId, noteText) => {
    const state = get();
    if (targetId === state.currentUserId) return 'self';
    if (state.blockedUsers.includes(targetId)) return 'blocked';
    if ((state.profileVisibility[targetId] || 'public') === 'public') return 'not_required';
    const content = noteText.trim();
    if (!content) return 'empty';
    if (state.noteRequests.includes(targetId)) return 'already';
    const preview = content.length > 72 ? `${content.slice(0, 69)}...` : content;
    set({
      noteRequests: [...state.noteRequests, targetId],
      notifications: [
        {
          id: nextId(),
          type: 'note',
          message: `Note sent to ${PEOPLE.find((p) => p.id === targetId)?.name || 'member'}: "${preview}"`,
          createdAt: dateLabel(),
          read: false,
          userId: targetId,
        },
        ...state.notifications,
      ],
    });
    return 'sent';
  },

  canMessageUser: (targetId) => {
    const state = get();
    if (state.blockedUsers.includes(targetId)) return false;
    return (state.profileVisibility[targetId] || 'public') === 'public';
  },

  getFollowState: (targetId) => {
    const state = get();
    if (state.follows.includes(targetId)) return 'following';
    if (state.followRequests.includes(targetId)) return 'requested';
    return 'follow';
  },

  isFriend: (targetId) => {
    const state = get();
    return state.follows.includes(targetId) && state.incomingFollows.includes(targetId);
  },

  openDirectConversation: (targetId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    if (uid !== state.currentUserId) return -1;
    const existing = state.directConversations.find((conversation) => conversation.userId === targetId);
    if (existing) return existing.id;
    return -1; // P0-013 Fix: Do not auto-create empty threads
  },

  createDirectConversation: (targetId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    if (uid !== state.currentUserId) return -1;
    let existing = state.directConversations.find((c) => c.userId === targetId);
    if (existing) return existing.id;

    const nextConversationId = Math.max(...state.directConversations.map((c) => c.id), 0) + 1;
    const updatedAt = nextUpdatedAt(Math.max(...state.directConversations.map((c) => c.updatedAt), 0));
    const newConversation: DirectConversation = {
      id: nextConversationId,
      userId: targetId,
      messages: [],
      updatedAt,
    };
    set({ directConversations: sortThreadsByRecent([newConversation, ...state.directConversations]) });
    return nextConversationId;
  },

  sendDirectMessage: (conversationId, text, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    if (uid !== state.currentUserId) return 'forbidden_user';
    const content = text.trim();
    if (!content) return 'empty';
    const targetConversation = state.directConversations.find((conversation) => conversation.id === conversationId);
    if (!targetConversation) return 'conversation_not_found';
    if (state.blockedUsers.includes(targetConversation.userId)) return 'blocked';
    if ((state.profileVisibility[targetConversation.userId] || 'public') !== 'public') return 'profile_private';
    const message: DirectMessage = {
      id: nextId(),
      fromUserId: uid,
      text: content,
      time: timeLabel(),
      read: false,
    };
    const updatedAt = nextUpdatedAt(Math.max(...state.directConversations.map((conversation) => conversation.updatedAt), 0));
    const updated = state.directConversations
      .map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, messages: [...conversation.messages, message], updatedAt }
          : conversation,
      )
      .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));
    set({ directConversations: updated });
    return 'sent';
  },

  createChatGroup: (name, memberIds, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    if (uid !== state.currentUserId) return { status: 'forbidden_user' as const };
    const trimmedName = name.trim();
    if (trimmedName.length > 60) return { status: 'name_too_long' as const };
    const allMembers = unique([uid, ...memberIds]);
    if (allMembers.length < 2) return { status: 'member_required' as const };
    const groupId = Math.max(...state.chatGroups.map((group) => group.id), 100) + 1;
    const updatedAt = nextUpdatedAt(Math.max(...state.chatGroups.map((group) => group.updatedAt), 0));
    const displayName = trimmedName || 'New Group Chat';
    const chatGroup: ChatGroupThread = {
      id: groupId,
      name: displayName,
      memberIds: allMembers,
      createdBy: uid,
      updatedAt,
      messages: [
        {
          id: nextId(),
          fromUserId: uid,
          text: `${displayName} was created.`,
          time: timeLabel(),
        },
      ],
    };
    set({
      chatGroups: sortThreadsByRecent([chatGroup, ...state.chatGroups]),
      notifications: [
        {
          id: nextId(),
          type: 'system',
          message: `Chat group created: ${chatGroup.name}.`,
          createdAt: dateLabel(),
          read: false,
        },
        ...state.notifications,
      ],
    });
    return { status: 'created', groupId };
  },

  sendGroupMessage: (groupId, text, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    if (uid !== state.currentUserId) return 'forbidden_user';
    const content = text.trim();
    if (!content) return 'empty';
    const target = state.chatGroups.find((group) => group.id === groupId);
    if (!target) return 'group_not_found';
    if (!target.memberIds.includes(uid)) return 'not_member';
    const message: DirectMessage = {
      id: nextId(),
      fromUserId: uid,
      text: content,
      time: timeLabel(),
      read: false,
    };
    const updatedAt = nextUpdatedAt(Math.max(...state.chatGroups.map((group) => group.updatedAt), 0));
    const updated = state.chatGroups
      .map((group) => (group.id === groupId ? { ...group, messages: [...group.messages, message], updatedAt } : group))
      .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));
    set({ chatGroups: updated });
    return 'sent';
  },

  markConversationRead: (id, type) => {
    const state = get();
    if (type === 'direct') {
      const updated = state.directConversations.map((c) => {
        if (c.id !== id) return c;
        const readMessages = c.messages.map(m => ({ ...m, read: true }));
        return { ...c, unreadCount: 0, messages: readMessages };
      });
      set({ directConversations: updated });
    } else {
      const updated = state.chatGroups.map((g) => {
        if (g.id !== id) return g;
        const readMessages = g.messages.map(m => ({ ...m, read: true }));
        return { ...g, unreadCount: 0, messages: readMessages };
      });
      set({ chatGroups: updated });
    }
  },

  joinGroup: (groupId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    const group = state.groups.find((item) => item.id === groupId);
    if (!group) return 'blocked';
    const existing = state.groupMembers[groupId] || [];
    if (existing.includes(uid)) return 'already';
    const next = addUserToGroup(state.groups, state.groupMembers, groupId, uid);
    set({ groups: next.groups, groupMembers: next.groupMembers });
    return 'joined';
  },

  getGroupById: (groupId) => {
    const state = get();
    return state.groups.find((group) => group.id === groupId) || null;
  },

  getGroupMembers: (groupId) => {
    const state = get();
    return state.groupMembers[groupId] || [];
  },

  toggleSavedPost: (postId) => {
    const state = get();
    const isSaved = state.savedPosts.includes(postId);
    const savedPosts = isSaved ? state.savedPosts.filter((id) => id !== postId) : [...state.savedPosts, postId];
    set({ savedPosts });
    return !isSaved;
  },

  isPostSaved: (postId) => {
    const state = get();
    return state.savedPosts.includes(postId);
  },

  likePost: (postId) => {
    const state = get();
    const isLiked = !!state.likedPosts[postId];
    const likedPosts = { ...state.likedPosts, [postId]: !isLiked };
    const posts = state.posts.map((p) => {
      if (p.id !== postId) return p;
      return { ...p, likes: !isLiked ? p.likes + 1 : p.likes - 1, likedByUser: !isLiked }
    });
    set({ likedPosts, posts });
    return !isLiked;
  },

  addComment: (postId, text, replyToCommentId) => {
    const state = get();
    const currentUser = PEOPLE.find(p => p.id === state.currentUserId);
    const comment: FeedComment = {
      id: nextId(),
      parentId: replyToCommentId,
      user: currentUser?.name || 'Member',
      text: text.trim(),
      createdAt: Date.now(),
      score: 1,
    };
    
    set({
      commentsByPost: {
        ...state.commentsByPost,
        [postId]: [...(state.commentsByPost[postId] || []), comment],
      },
      posts: state.posts.map(p => p.id === postId ? { ...p, comments: p.comments + 1 } : p)
    });
  },

  toggleCommentVote: (commentId, direction) => {
    const state = get();
    const currentVote = state.commentVotes[commentId] || 0;
    const newVote = currentVote === direction ? 0 : direction;
    set({
      commentVotes: { ...state.commentVotes, [commentId]: newVote }
    });
  },

  reportPost: (postId) => {
    const state = get();
    set({
      notifications: [
        {
          id: nextId(),
          type: 'safety',
          message: `Post ${postId} was reported and queued for moderation.`,
          createdAt: dateLabel(),
          read: false,
        },
        ...state.notifications,
      ],
    });
  },

  blockUser: (targetId) => {
    const state = get();
    if (state.blockedUsers.includes(targetId)) return 'already';
    set({
      blockedUsers: [...state.blockedUsers, targetId],
      follows: state.follows.filter((id) => id !== targetId),
      followRequests: state.followRequests.filter((id) => id !== targetId),
      notifications: [
        {
          id: nextId(),
          type: 'safety',
          message: `${PEOPLE.find((p) => p.id === targetId)?.name || 'User'} has been blocked.`,
          createdAt: dateLabel(),
          read: false,
          userId: targetId,
        },
        ...state.notifications,
      ],
    });
    return 'blocked';
  },

  muteUser: (targetId) => {
    const state = get();
    if (state.mutedUsers.includes(targetId)) return 'already';
    set({
      mutedUsers: [...state.mutedUsers, targetId],
      notifications: [
        {
          id: nextId(),
          type: 'safety',
          message: `${PEOPLE.find((p) => p.id === targetId)?.name || 'User'} has been muted.`,
          createdAt: dateLabel(),
          read: false,
          userId: targetId,
        },
        ...state.notifications,
      ],
    });
    return 'muted';
  },

  reportUser: (targetId) => {
    const state = get();
    const reportedUsers = state.reportedUsers.includes(targetId) ? state.reportedUsers : [...state.reportedUsers, targetId];
    set({
      reportedUsers,
      notifications: [
        {
          id: nextId(),
          type: 'safety',
          message: `${PEOPLE.find((p) => p.id === targetId)?.name || 'User'} has been reported.`,
          createdAt: dateLabel(),
          read: false,
          userId: targetId,
        },
        ...state.notifications,
      ],
    });
    return 'reported';
  },

  isBlocked: (targetId) => get().blockedUsers.includes(targetId),
  isMuted: (targetId) => {
    return get().mutedUsers.includes(targetId);
  },

  acceptChatRequest: (requestId) => {
    const state = get();
    const req = state.incomingRequests.find((r) => r.id === requestId);
    if (!req) return;
    
    const nextConversationId = Math.max(...state.directConversations.map((c) => c.id), 0) + 1;
    const updatedAt = nextUpdatedAt(Math.max(...state.directConversations.map((c) => c.updatedAt), 0));
    const newConversation: DirectConversation = {
      id: nextConversationId,
      userId: req.userId,
      messages: req.text ? [{ id: nextId(), fromUserId: req.userId, text: req.text, time: timeLabel(), read: true }] : [],
      updatedAt,
    };
    
    set({
      incomingRequests: state.incomingRequests.filter((r) => r.id !== requestId),
      directConversations: sortThreadsByRecent([newConversation, ...state.directConversations]),
    });
  },

  declineChatRequest: (requestId) => {
    const state = get();
    set({
      incomingRequests: state.incomingRequests.filter((r) => r.id !== requestId),
    });
  },

  markNotificationRead: (id) => {
    const state = get();
    set({
      notifications: state.notifications.map((item) => (item.id === id ? { ...item, read: true } : item)),
    });
  },

  markAllNotificationsRead: () => {
    const state = get();
    set({
      notifications: state.notifications.map((item) => ({ ...item, read: true })),
    });
  },

  getMyUpcomingOutings: () => {
    const state = get();
    const now = new Date();
    return state.outings.filter((o) => {
      const status = state.outingParticipants[o.id]?.[state.currentUserId];
      if (status !== 'confirmed') return false;
      return new Date(o.date) >= now;
    }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  },

  getMyPendingOutings: () => {
    const state = get();
    return state.outings.filter((o) => {
      const status = state.outingParticipants[o.id]?.[state.currentUserId];
      return status === 'pending';
    });
  },

  getMyHostedOutings: () => {
    const state = get();
    return state.outings.filter((o) => o.createdBy === state.currentUserId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  },

  getMyPastOutings: () => {
    const state = get();
    const now = new Date();
    return state.outings.filter((o) => {
      const status = state.outingParticipants[o.id]?.[state.currentUserId];
      if (!status || status === 'pending' || status === 'invited') return false;
      return new Date(o.date) < now;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  },
}));


