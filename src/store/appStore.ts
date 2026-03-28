import { create } from 'zustand';
import { persist, createJSONStorage, StateStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Activity } from '../data/catalog';
import { supabase } from '../services/supabaseClient';

// Safe storage — wraps AsyncStorage calls in try/catch so the app
// doesn't crash if the native module isn't linked or fails.
const memoryStore = new Map<string, string>();

const safeStorage: StateStorage = {
  getItem: async (name) => {
    try { return await AsyncStorage.getItem(name); }
    catch { return memoryStore.get(name) ?? null; }
  },
  setItem: async (name, value) => {
    try { await AsyncStorage.setItem(name, value); }
    catch { memoryStore.set(name, value); }
  },
  removeItem: async (name) => {
    try { await AsyncStorage.removeItem(name); }
    catch { memoryStore.delete(name); }
  },
};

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
export type ChatMessageUpdateStatus = 'updated' | 'empty' | 'not_found' | 'forbidden_user';
export type ChatMessageDeleteStatus = 'deleted' | 'not_found' | 'forbidden_user';
export type ChatReactionStatus = 'updated' | 'not_found' | 'forbidden_user';
export type CreateChatGroupResult =
  | { status: 'created'; groupId: number }
  | { status: 'member_required' | 'name_too_long' | 'forbidden_user' };

export interface MessageAttachment {
  id: number;
  type: 'image' | 'video' | 'file' | 'voice';
  name: string;
}

export interface EventItem {
  id: number;
  title: string;
  activity: string;
  group: string;
  groupId: number;
  date: string;
  time: string;
  location: string;
  attendees: number;
  max: number;
  lat?: number;
  lng?: number;
}

export interface Group {
  id: number;
  name: string;
  activity: string;
  members: number;
  nextMeet: string;
  distance: number;
  open: boolean;
  host: string;
  coHost: string | null;
  consentRequired: boolean;
  outingDetails: string;
  customFields: string[];
}

export interface Post {
  id: number;
  user: string;
  avatar: string;
  activity: string;
  time: string;
  text: string;
  likes: number;
  comments: number;
  location?: string;
  mediaUrl?: string;
  mediaKind?: 'image' | 'video';
  outingId?: number;
  geoTagged?: boolean;
  likedByUser?: boolean;
}

export interface Outing extends EventItem {
  visibility: OutingVisibility;
  joinMode: JoinMode;
  invitedUserIds: number[];
  outingDetails: string;
  createdBy: number;
  host?: string;
}

export interface DirectMessage {
  id: number;
  fromUserId: number;
  text: string;
  time: string;
  read?: boolean;
  edited?: boolean;
  replyToId?: number;
  attachments?: MessageAttachment[];
  reactions?: Record<string, number[]>;
  deleted?: boolean;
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
  firstName?: string;
  lastName?: string;
  username?: string;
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
  radius?: number;
}

interface AppState {
  currentUserId: number;
  session: any | null;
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
  customActivities: Activity[];

  setOnboardingComplete: (value: boolean) => void;
  addCustomActivity: (activity: Activity) => void;
  completeOnboarding: (data: { firstName: string; lastName: string; username: string; email: string; mobile: string; activities: string[]; discover: string; radius?: number }) => void;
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
  unfollowUser: (targetId: number) => 'unfollowed' | 'not_following';
  requestChat: (targetId: number) => ChatRequestStatus;
  sendNote: (targetId: number, noteText: string) => SendNoteStatus;
  canMessageUser: (targetId: number) => boolean;
  getFollowState: (targetId: number) => 'following' | 'requested' | 'follow';
  isFriend: (targetId: number) => boolean;
  openDirectConversation: (targetId: number, userId?: number) => number;
  createDirectConversation: (targetId: number, userId?: number) => number;
  sendDirectMessage: (
    conversationId: number,
    text: string,
    userId?: number,
    options?: { replyToId?: number; attachments?: MessageAttachment[] },
  ) => DirectMessageSendStatus;
  createChatGroup: (name: string, memberIds: number[], userId?: number) => CreateChatGroupResult;
  sendGroupMessage: (
    groupId: number,
    text: string,
    userId?: number,
    options?: { replyToId?: number; attachments?: MessageAttachment[] },
  ) => GroupMessageSendStatus;
  editMessage: (threadId: number, type: 'direct' | 'group', messageId: number, text: string, userId?: number) => ChatMessageUpdateStatus;
  deleteMessage: (threadId: number, type: 'direct' | 'group', messageId: number, userId?: number) => ChatMessageDeleteStatus;
  toggleMessageReaction: (
    threadId: number,
    type: 'direct' | 'group',
    messageId: number,
    emoji: string,
    userId?: number,
  ) => ChatReactionStatus;
  addIncomingMessage: (
    threadId: number,
    type: 'direct' | 'group',
    fromUserId: number,
    text: string,
    options?: { replyToId?: number; attachments?: MessageAttachment[] },
  ) => GroupMessageSendStatus | DirectMessageSendStatus;
  joinGroup: (groupId: number, userId?: number) => 'joined' | 'already' | 'blocked';
  leaveOuting: (outingId: number) => 'left' | 'not_joined';
  cancelChatRequest: (targetId: number) => 'cancelled' | 'not_found';
  getGroupById: (groupId: number) => Group | null;
  getGroupMembers: (groupId: number) => number[];
  toggleSavedPost: (postId: number) => boolean;
  isPostSaved: (postId: number) => boolean;
  createPost: (post: Post) => void;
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
  fetchFeed: (lat?: number, lng?: number) => Promise<void>;
  fetchNearbyOutings: (lat: number, lng: number, radius_m?: number) => Promise<void>;
  signUpWithEmailPassword: (payload: { firstName: string; lastName: string; email: string; password: string }) => Promise<{ error: string | null }>;
  signInWithEmailPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signInWithOAuth: (provider: 'google') => Promise<{ error: string | null; url: string | null }>;

  refreshSession: () => Promise<{ error: string | null }>;
  isUsernameAvailable: (username: string) => Promise<{ available: boolean; error: string | null }>;
  setUsername: (username: string) => Promise<{ error: string | null }>;

  resetStore: () => void;
}



const unique = (list: number[]) => Array.from(new Set(list));
const timeLabel = () => new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
const dateLabel = () => new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const nextUpdatedAt = (maxCurrent: number) => {
  const now = Date.now();
  return now > maxCurrent ? now : maxCurrent + 1;
};
const sortThreadsByRecent = <T extends { id: number; updatedAt: number }>(list: T[]) =>
  [...list].sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));

const toggleReactionUsers = (users: number[] = [], userId: number) =>
  users.includes(userId) ? users.filter((id) => id !== userId) : [...users, userId];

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



export const useAppStore = create<AppState>()(persist((set, get) => ({
  currentUserId: 1,
  session: null,
  onboardingComplete: false,
  profile: {
    id: 1,
    name: '',
    firstName: '',
    lastName: '',
    username: '',
    initials: '',
    skill: 'beginner',
    points: 0,
    sessions: 0,
    streak: 0,
    rank: 0,
    cityTotal: 0,
    city: '',
    memberSince: new Date().getFullYear().toString(),
    recent: [],
    bio: '',
    activities: [],
    email: '',
    mobile: '',
  },
  groups: [],
  outings: [],
  profileVisibility: {},
  groupMembers: {},
  outingParticipants: {},
  follows: [],
  followRequests: [],
  incomingFollows: [],
  chatRequests: [],
  noteRequests: [],
  blockedUsers: [],
  mutedUsers: [],
  reportedUsers: [],
  savedPosts: [],
  notifications: [],
  directConversations: [],
  chatGroups: [],
  incomingRequests: [],
  
  posts: [],
  likedPosts: {},
  commentsByPost: {},
  commentVotes: {},
  customActivities: [],

  setOnboardingComplete: (value) => set({ onboardingComplete: value }),

  addCustomActivity: (activity) => {
    const state = get();
    if (state.customActivities.some((a) => a.id === activity.id)) return;
    set({ customActivities: [...state.customActivities, activity] });
  },

  completeOnboarding: async (data) => {
    const sessionUserId = get().session?.user?.id;

    // Try to sync to Supabase if we have a session
    if (sessionUserId) {
      const fullName = `${data.firstName} ${data.lastName}`.trim();
      try {
        const { error } = await supabase
          .from('profiles')
          .update({
            name: fullName,
            first_name: data.firstName,
            last_name: data.lastName,
            username: data.username.toLowerCase(),
            phone: data.mobile,
            bio: `Interested in ${data.activities.join(', ')}.`,
          })
          .eq('id', sessionUserId);
        if (error) throw error;
      } catch (e) {
        console.warn('Profile sync failed (non-blocking):', e);
      }

      if (data.activities.length > 0) {
        try {
          const { error } = await supabase
            .from('user_activities')
            .insert(data.activities.map(actId => ({ user_id: sessionUserId, activity_id: actId })));
          if (error) throw error;
        } catch (e) {
          console.warn('Activity sync failed (non-blocking):', e);
        }
      }
    }

    // Always update local state — this is what actually matters
    const fullName = `${data.firstName} ${data.lastName}`.trim();
    set((state) => ({
      onboardingComplete: true,
      profile: {
        ...state.profile,
        name: fullName,
        firstName: data.firstName,
        lastName: data.lastName,
        username: data.username.toLowerCase(),
        initials: `${data.firstName[0] || ''}${data.lastName[0] || ''}`.toUpperCase() || 'ME',
        email: data.email,
        mobile: data.mobile,
        activities: data.activities,
        discover: data.discover,
        radius: data.radius || 10,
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
      host: state.profile.name || state.profile.username || 'Host',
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
        message: `${'A member'} requested a place in ${outing.title}.`,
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
      message: `Request approved for a member in ${outing.title}.`,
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
        message: `Request declined for a member in ${outing.title}.`,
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
            message: 'Follow request sent.',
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
          message: 'You followed a member.',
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
          message: 'Chat request sent.',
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
          message: `Note sent: "${preview}"`,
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

  sendDirectMessage: (conversationId, text, userId, options) => {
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
      replyToId: options?.replyToId,
      attachments: options?.attachments,
      reactions: {},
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

  sendGroupMessage: (groupId, text, userId, options) => {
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
      replyToId: options?.replyToId,
      attachments: options?.attachments,
      reactions: {},
    };
    const updatedAt = nextUpdatedAt(Math.max(...state.chatGroups.map((group) => group.updatedAt), 0));
    const updated = state.chatGroups
      .map((group) => (group.id === groupId ? { ...group, messages: [...group.messages, message], updatedAt } : group))
      .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));
    set({ chatGroups: updated });
    return 'sent';
  },

  editMessage: (threadId, type, messageId, text, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    if (uid !== state.currentUserId) return 'forbidden_user';
    const content = text.trim();
    if (!content) return 'empty';

    if (type === 'direct') {
      const target = state.directConversations.find((item) => item.id === threadId);
      if (!target) return 'not_found';
      const message = target.messages.find((item) => item.id === messageId);
      if (!message || message.deleted || message.fromUserId !== uid) return 'not_found';
      const updated = state.directConversations.map((conversation) => {
        if (conversation.id !== threadId) return conversation;
        return {
          ...conversation,
          messages: conversation.messages.map((item) =>
            item.id === messageId ? { ...item, text: content, edited: true } : item,
          ),
        };
      });
      set({ directConversations: updated });
      return 'updated';
    }

    const target = state.chatGroups.find((item) => item.id === threadId);
    if (!target) return 'not_found';
    const message = target.messages.find((item) => item.id === messageId);
    if (!message || message.deleted || message.fromUserId !== uid) return 'not_found';
    const updated = state.chatGroups.map((group) => {
      if (group.id !== threadId) return group;
      return {
        ...group,
        messages: group.messages.map((item) =>
          item.id === messageId ? { ...item, text: content, edited: true } : item,
        ),
      };
    });
    set({ chatGroups: updated });
    return 'updated';
  },

  deleteMessage: (threadId, type, messageId, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    if (uid !== state.currentUserId) return 'forbidden_user';

    if (type === 'direct') {
      const target = state.directConversations.find((item) => item.id === threadId);
      if (!target) return 'not_found';
      const message = target.messages.find((item) => item.id === messageId);
      if (!message || message.deleted || message.fromUserId !== uid) return 'not_found';
      const updated = state.directConversations.map((conversation) => {
        if (conversation.id !== threadId) return conversation;
        return {
          ...conversation,
          messages: conversation.messages.map((item) =>
            item.id === messageId
              ? { ...item, text: 'Message deleted', deleted: true, attachments: [], replyToId: undefined, reactions: {} }
              : item,
          ),
        };
      });
      set({ directConversations: updated });
      return 'deleted';
    }

    const target = state.chatGroups.find((item) => item.id === threadId);
    if (!target) return 'not_found';
    const message = target.messages.find((item) => item.id === messageId);
    if (!message || message.deleted || message.fromUserId !== uid) return 'not_found';
    const updated = state.chatGroups.map((group) => {
      if (group.id !== threadId) return group;
      return {
        ...group,
        messages: group.messages.map((item) =>
          item.id === messageId
            ? { ...item, text: 'Message deleted', deleted: true, attachments: [], replyToId: undefined, reactions: {} }
            : item,
        ),
      };
    });
    set({ chatGroups: updated });
    return 'deleted';
  },

  toggleMessageReaction: (threadId, type, messageId, emoji, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    if (uid !== state.currentUserId) return 'forbidden_user';

    if (type === 'direct') {
      const target = state.directConversations.find((item) => item.id === threadId);
      if (!target) return 'not_found';
      if (!target.messages.find((item) => item.id === messageId)) return 'not_found';
      const updated = state.directConversations.map((conversation) => {
        if (conversation.id !== threadId) return conversation;
        return {
          ...conversation,
          messages: conversation.messages.map((item) => {
            if (item.id !== messageId) return item;
            const current = item.reactions || {};
            const users = toggleReactionUsers(current[emoji], uid);
            return { ...item, reactions: { ...current, [emoji]: users } };
          }),
        };
      });
      set({ directConversations: updated });
      return 'updated';
    }

    const target = state.chatGroups.find((item) => item.id === threadId);
    if (!target) return 'not_found';
    if (!target.messages.find((item) => item.id === messageId)) return 'not_found';
    const updated = state.chatGroups.map((group) => {
      if (group.id !== threadId) return group;
      return {
        ...group,
        messages: group.messages.map((item) => {
          if (item.id !== messageId) return item;
          const current = item.reactions || {};
          const users = toggleReactionUsers(current[emoji], uid);
          return { ...item, reactions: { ...current, [emoji]: users } };
        }),
      };
    });
    set({ chatGroups: updated });
    return 'updated';
  },

  addIncomingMessage: (threadId, type, fromUserId, text, options) => {
    const state = get();
    const content = text.trim();
    if (!content) return 'empty';

    const message: DirectMessage = {
      id: nextId(),
      fromUserId,
      text: content,
      time: timeLabel(),
      read: false,
      replyToId: options?.replyToId,
      attachments: options?.attachments,
      reactions: {},
    };

    if (type === 'direct') {
      const target = state.directConversations.find((conversation) => conversation.id === threadId);
      if (!target) return 'conversation_not_found';
      const updatedAt = nextUpdatedAt(Math.max(...state.directConversations.map((conversation) => conversation.updatedAt), 0));
      const updated = state.directConversations
        .map((conversation) =>
          conversation.id === threadId
            ? {
                ...conversation,
                messages: [...conversation.messages, message],
                unreadCount: (conversation.unreadCount || 0) + 1,
                updatedAt,
              }
            : conversation,
        )
        .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));
      set({ directConversations: updated });
      return 'sent';
    }

    const target = state.chatGroups.find((group) => group.id === threadId);
    if (!target) return 'group_not_found';
    const updatedAt = nextUpdatedAt(Math.max(...state.chatGroups.map((group) => group.updatedAt), 0));
    const updated = state.chatGroups
      .map((group) =>
        group.id === threadId
          ? { ...group, messages: [...group.messages, message], unreadCount: (group.unreadCount || 0) + 1, updatedAt }
          : group,
      )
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

  createPost: async (post) => {
    const sessionUserId = get().session?.user?.id;
    
    // Try to sync to Supabase
    if (sessionUserId) {
      try {
        await supabase.from('posts').insert({
          user_id: sessionUserId,
          text: post.text,
          activity_id: post.activity,
          outing_id: post.outingId,
          media_url: post.mediaUrl,
          media_kind: post.mediaKind,
          location_name: post.location,
        });
      } catch (e) {
        console.warn('Post sync failed (non-blocking):', e);
      }
    }

    // Always update local state for immediate feedback
    set((state) => ({ posts: [post, ...state.posts] }));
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
    const comment: FeedComment = {
      id: nextId(),
      parentId: replyToCommentId,
      user: state.profile.name || state.profile.username || 'You',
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
          message: 'User has been blocked.',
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
          message: 'User has been muted.',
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
          message: 'User has been reported.',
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
    const userName = state.profile.name || 'Someone';
    const newConversation: DirectConversation = {
      id: nextConversationId,
      userId: req.userId,
      messages: req.text ? [{ id: nextId(), fromUserId: req.userId, text: req.text, time: timeLabel(), read: true }] : [],
      updatedAt,
    };
    
    set({
      incomingRequests: state.incomingRequests.filter((r) => r.id !== requestId),
      directConversations: sortThreadsByRecent([newConversation, ...state.directConversations]),
      notifications: [
        {
          id: nextId(),
          type: 'chat_request',
          message: `${userName} accepted your chat request. Say hello!`,
          createdAt: dateLabel(),
          read: false,
          userId: req.userId,
        },
        ...state.notifications,
      ],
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

  fetchFeed: async (lat, lng) => {
    const sessionUserId = get().session?.user?.id;
    if (!sessionUserId) return;

    const { data, error } = await supabase.rpc('get_feed', {
      p_user_id: sessionUserId,
      p_lat: lat || null,
      p_lng: lng || null,
      p_radius_m: 20000,
    });

    if (error) {
      console.error('Error fetching feed:', error);
      return;
    }

    if (data) {
      const mappedPosts: Post[] = data.map((p: any) => ({
        id: p.id,
        user: p.author_name,
        avatar: p.author_avatar_url || p.author_name?.substring(0, 2).toUpperCase(),
        activity: p.activity_id,
        time: new Date(p.created_at).toLocaleDateString(),
        text: p.text,
        likes: 0, // Would fetch from a join or separate query
        comments: 0,
        location: p.location_name,
        mediaUrl: p.media_url,
        mediaKind: p.media_kind,
        outingId: p.outing_id,
      }));
      set({ posts: mappedPosts });
    }
  },

  fetchNearbyOutings: async (lat, lng, radius_m = 10000) => {
    const { data, error } = await supabase.rpc('get_nearby_outings', {
      lat,
      lng,
      radius_m,
    });

    if (error) {
      console.error('Error fetching nearby outings:', error);
      return;
    }

    if (data) {
      const mappedOutings: Outing[] = data.map((o: any) => ({
        id: o.id,
        title: o.title,
        activity: o.activity_id,
        group: 'Group', // Would fetch from join
        groupId: o.group_id,
        date: o.start_time.split('T')[0],
        time: o.start_time.split('T')[1].substring(0, 5),
        location: o.description, // Placeholder
        attendees: 0,
        max: o.max_attendees,
        visibility: 'public',
        joinMode: 'instant',
        invitedUserIds: [],
        outingDetails: o.description,
        createdBy: 1,
      }));
      set({ outings: [...mappedOutings, ...get().outings] }); // Merge with local for now
    }
  },

  leaveOuting: (outingId) => {
    const state = get();
    const uid = state.currentUserId;
    const participants = state.outingParticipants[outingId];
    if (!participants || !participants[uid]) return 'not_joined';
    const rest = { ...participants };
    delete rest[uid];
    set({
      outingParticipants: { ...state.outingParticipants, [outingId]: rest },
    });
    return 'left';
  },

  unfollowUser: (targetId) => {
    const state = get();
    if (!state.follows.includes(targetId)) return 'not_following';
    set({
      follows: state.follows.filter((id) => id !== targetId),
    });
    return 'unfollowed';
  },

  cancelChatRequest: (targetId) => {
    const state = get();
    if (!state.chatRequests.includes(targetId)) return 'not_found';
    set({
      chatRequests: state.chatRequests.filter((id) => id !== targetId),
    });
    return 'cancelled';
  },

  signUpWithEmailPassword: async ({ firstName, lastName, email, password }) => {
    const auth = supabase.auth as any;
    const fullName = `${firstName} ${lastName}`.trim();
    const { error } = await auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName,
          last_name: lastName,
          full_name: fullName,
        },
      },
    });
    return { error: error?.message || null };
  },

  signInWithEmailPassword: async (email: string, password: string) => {
    const auth = supabase.auth as any;
    const { data, error } = await auth.signInWithPassword({
      email,
      password,
    });
    if (error) return { error: error.message };
    if (data?.session) set({ session: data.session });
    return { error: null };
  },

  signInWithOAuth: async (provider) => {
    const auth = supabase.auth as any;
    const { data, error } = await auth.signInWithOAuth({
      provider,
      options: {
        skipBrowserRedirect: true,
      },
    });
    if (error) return { error: error.message, url: null };
    return { error: null, url: data?.url || null };
  },

  refreshSession: async () => {
    const auth = supabase.auth as any;
    const { data, error } = await auth.getSession();
    if (error) return { error: error.message };
    set({ session: data?.session || null });
    return { error: null };
  },

  isUsernameAvailable: async (username) => {
    const normalized = username.trim().toLowerCase();
    if (!normalized || !/^[a-z0-9_]{3,20}$/.test(normalized)) {
      return { available: false, error: 'Username must be 3-20 chars (letters, numbers, underscore).' };
    }
    const sessionUserId = get().session?.user?.id;
    const { data, error } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', normalized)
      .limit(1);
    if (error) return { available: false, error: error.message };
    if (!data || data.length === 0) return { available: true, error: null };
    const existingId = data[0]?.id;
    const available = !!sessionUserId && existingId === sessionUserId;
    return { available, error: available ? null : 'Username is already taken.' };
  },

  setUsername: async (username) => {
    const normalized = username.trim().toLowerCase();
    const sessionUserId = get().session?.user?.id;
    if (!sessionUserId) return { error: 'No active session.' };
    const { available, error } = await get().isUsernameAvailable(normalized);
    if (error) return { error };
    if (!available) return { error: 'Username is already taken.' };

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ username: normalized })
      .eq('id', sessionUserId);
    if (updateError) return { error: updateError.message };

    set((state) => ({
      profile: {
        ...state.profile,
        username: normalized,
      },
    }));
    return { error: null };
  },



  resetStore: () => {
    set({
      currentUserId: 1,
      session: null,
      onboardingComplete: false,
      profile: {
        id: 1,
        name: '',
        firstName: '',
        lastName: '',
        username: '',
        initials: '',
        skill: 'beginner',
        points: 0,
        sessions: 0,
        streak: 0,
        rank: 0,
        cityTotal: 0,
        city: '',
        memberSince: new Date().getFullYear().toString(),
        bio: '',
        activities: [],
        recent: [],
      },
      follows: [],
      followRequests: [],
      incomingFollows: [],
      chatRequests: [],
      noteRequests: [],
      blockedUsers: [],
      mutedUsers: [],
      reportedUsers: [],
      savedPosts: [],
      likedPosts: {},
      commentsByPost: {},
      commentVotes: {},
    });
  },
}), {
  name: 'outing-app-storage',
  storage: createJSONStorage(() => safeStorage),
  partialize: (state) => ({
    currentUserId: state.currentUserId,
    onboardingComplete: state.onboardingComplete,
    profile: state.profile,
    follows: state.follows,
    followRequests: state.followRequests,
    blockedUsers: state.blockedUsers,
    mutedUsers: state.mutedUsers,
    savedPosts: state.savedPosts,
    likedPosts: state.likedPosts,
    commentsByPost: state.commentsByPost,
    commentVotes: state.commentVotes,
    customActivities: state.customActivities,
  }),
}));






