import { create } from 'zustand';
import { persist, createJSONStorage, StateStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Activity } from '../data/catalog';
import { supabase } from '../services/supabaseClient';
import { ensureValidSession, isAuthSessionError, withAuthRetry } from '../services/supabaseRequest';
import { CountryCode, parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { SUPABASE_URL } from '@env';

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
export type UserRef = number | string;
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
  authorUserId?: string;
  user: string;
  avatar: string;
  avatarUrl?: string;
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
  hostUserId?: string;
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
  targetUserUid?: string;
  backendConversationId?: number;
  messages: DirectMessage[];
  updatedAt: number;
  unreadCount?: number;
}

export interface ChatGroupThread {
  id: number;
  name: string;
  memberIds: number[];
  backendGroupId?: number;
  backendConversationId?: number;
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
  userUid?: string;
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
  avatarUrl?: string;
  age?: number;
  gender?: string;
  latitude?: number;
  longitude?: number;
  discover?: string;
  radius?: number;
}

interface UpdateOutingPayload {
  title: string;
  activity: string;
  date: string;
  time: string;
  location: string;
  outingDetails: string;
  visibility: OutingVisibility;
  joinMode: JoinMode;
  max: number;
}

type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_ALREADY_REGISTERED'
  | 'WEAK_PASSWORD'
  | 'EMAIL_NOT_CONFIRMED'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'AUTH_UNKNOWN';

interface AuthResult {
  error: string | null;
  errorCode: AuthErrorCode | null;
}

export interface AppError {
  id: string;
  message: string;
  context?: string;
}

interface AppState {
  currentUserId: number;
  currentUserUid?: string | null;
  session: any | null;
  onboardingComplete: boolean;
  errors: AppError[];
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

  permissions: {
    locationGranted: boolean;
    mediaGranted: boolean;
    cameraGranted: boolean;
    notificationsGranted: boolean;
    contactsGranted: boolean;
  };

  setPermissionGranted: (type: 'location' | 'media' | 'camera' | 'notifications' | 'contacts') => void;
  setPermissionDenied: (type: 'location' | 'media' | 'camera' | 'notifications' | 'contacts') => void;
  shouldShowPermissionPrompt: (type: 'location' | 'media' | 'camera' | 'notifications' | 'contacts') => boolean;

  setOnboardingComplete: (value: boolean) => void;
  addCustomActivity: (activity: Activity) => void;
  completeOnboarding: (data: {
    firstName: string;
    lastName: string;
    username: string;
    email: string;
    mobile: string;
    countryCode?: string;
    age?: string | number;
    gender?: string;
    city?: string;
    latitude?: number;
    longitude?: number;
    activities: string[];
    discover: string;
    radius?: number;
  }) => void;
  getProfile: () => ProfileSummary;
  updateProfile: (patch: Partial<ProfileSummary>) => void;
  createOuting: (payload: CreateOutingPayload) => { outingId: number; groupId: number };
  updateOuting: (outingId: number, payload: UpdateOutingPayload) => Promise<{ error: string | null }>;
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
  openDirectConversation: (targetId: number, userId?: number, targetUserUid?: string) => number;
  createDirectConversation: (targetId: number, userId?: number, targetUserUid?: string) => number;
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
  updatePost: (postId: number, text: string) => Promise<{ error: string | null }>;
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
  fetchFeed: (lat?: number, lng?: number, options?: { force?: boolean }) => Promise<void>;
  fetchNearbyOutings: (lat: number, lng: number, radius_m?: number, options?: { force?: boolean }) => Promise<void>;
  signUpWithEmailPassword: (payload: { firstName: string; lastName: string; email: string; password: string }) => Promise<AuthResult>;
  signInWithEmailPassword: (email: string, password: string) => Promise<AuthResult>;
  signInWithOAuth: (provider: 'google') => Promise<{ error: string | null; errorCode: AuthErrorCode | null; url: string | null }>;
  signOut: () => Promise<AuthResult>;

  refreshSession: () => Promise<AuthResult>;
  syncChatData: (options?: { force?: boolean }) => Promise<void>;
  startChatRealtime: () => void;
  stopChatRealtime: () => void;
  syncBackendData: (options?: { force?: boolean }) => Promise<void>;
  isUsernameAvailable: (username: string) => Promise<{ available: boolean; error: string | null }>;
  setUsername: (username: string) => Promise<{ error: string | null }>;

  addError: (message: string, context?: string) => void;
  removeError: (id: string) => void;
  clearErrors: () => void;

  resetStore: () => void;
}
const userRefKey = (ref: UserRef): string => String(ref);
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

let syncBackendInFlight: Promise<void> | null = null;
let lastBackendSyncAt = 0;
const MIN_SYNC_INTERVAL_MS = 8000;
let backendSyncTrailingTimer: ReturnType<typeof setTimeout> | null = null;
let backendSyncPending = false;
let feedFetchInFlight: Promise<void> | null = null;
let lastFeedFetchAt = 0;
let lastFeedFetchKey = '';
const MIN_FEED_FETCH_INTERVAL_MS = 15000;
let nearbyFetchInFlight: Promise<void> | null = null;
let lastNearbyFetchAt = 0;
let lastNearbyFetchKey = '';
const MIN_NEARBY_FETCH_INTERVAL_MS = 20000;
let chatSyncInFlight: Promise<void> | null = null;
let lastChatSyncAt = 0;
const MIN_CHAT_SYNC_INTERVAL_MS = 20000;
let chatSyncTrailingTimer: ReturnType<typeof setTimeout> | null = null;
let chatSyncPending = false;
let chatRealtimeChannel: any | null = null;
let chatRealtimeSyncTimer: ReturnType<typeof setTimeout> | null = null;
let chatMessagesRpcAvailable: boolean | null = null;

const normalizeMediaUrl = (url?: string | null): string => {
  if (!url) return '';
  if (url.startsWith('https://cdn.outing.app/')) {
    const key = url.replace('https://cdn.outing.app/', '');
    return `${SUPABASE_URL}/functions/v1/generate-upload-url?key=${encodeURIComponent(key)}`;
  }
  return url;
};

export const stableUserIdFromUuid = (uuid?: string | null): number => {
  if (!uuid) return 0;
  let hash = 0;
  for (let i = 0; i < uuid.length; i += 1) {
    hash = ((hash * 31) + uuid.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) + 1000;
};

const parseOutingDescription = (description?: string | null): { location: string; details: string } => {
  const value = (description || '').trim();
  if (!value) return { location: '', details: '' };
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object') {
      const location = typeof parsed.location === 'string' ? parsed.location.trim() : '';
      const details = typeof parsed.details === 'string' ? parsed.details.trim() : '';
      if (location || details) {
        return { location, details: details || location };
      }
    }
  } catch {
    // Keep backward compatibility for legacy plain-text descriptions.
  }
  return { location: value, details: value };
};

const resolveUserRef = (state: Pick<AppState, 'currentUserId' | 'currentUserUid' | 'session'>, ref?: UserRef): number => {
  if (typeof ref === 'string') {
    if (state.currentUserUid && ref === state.currentUserUid) return state.currentUserId;
    const sessionUid = state.session?.user?.id as string | undefined;
    if (sessionUid && ref === sessionUid) return state.currentUserId;
    return stableUserIdFromUuid(ref);
  }
  if (typeof ref === 'number') return ref;
  return state.currentUserId;
};

const hasUserRef = (list: number[], ref: UserRef) => {
  const key = userRefKey(ref);
  return list.some((item) => userRefKey(item) === key);
};

const addUserToGroup = (groups: Group[], groupMembers: Record<number, number[]>, groupId: number, userId: number) => {
  const current = groupMembers[groupId] || [];
  if (hasUserRef(current, userId)) {
    return { groups, groupMembers };
  }
  const nextMembers = [...current, userId];
  return {
    groupMembers: { ...groupMembers, [groupId]: nextMembers },
    groups: groups.map((group) => (group.id === groupId ? { ...group, members: group.members + 1 } : group)),
  };
};

const redactEmail = (email: string) => {
  const [local = '', domain = ''] = email.split('@');
  if (!local || !domain) return email;
  return `${local.slice(0, 2)}***@${domain}`;
};

const normalizeAuthError = (error: any): { code: AuthErrorCode; message: string } => {
  const status = Number(error?.status || error?.code || 0);
  const raw = String(error?.message || error?.error_description || 'Unknown auth error');
  const message = raw.toLowerCase();

  if (status === 429 || message.includes('rate limit') || message.includes('too many requests')) {
    return { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait and try again.' };
  }
  if (message.includes('invalid login credentials') || message.includes('invalid credentials')) {
    return { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' };
  }
  if (message.includes('already registered') || message.includes('user already registered')) {
    return { code: 'EMAIL_ALREADY_REGISTERED', message: 'This account already exists. Please log in.' };
  }
  if (message.includes('password') && message.includes('weak')) {
    return { code: 'WEAK_PASSWORD', message: 'Password is too weak. Use a stronger password.' };
  }
  if (message.includes('email not confirmed') || message.includes('email confirmation')) {
    return { code: 'EMAIL_NOT_CONFIRMED', message: 'Please verify your email before logging in.' };
  }
  if (message.includes('network') || message.includes('failed to fetch') || message.includes('request failed')) {
    return { code: 'NETWORK_ERROR', message: 'Network issue detected. Please check your connection and retry.' };
  }
  return { code: 'AUTH_UNKNOWN', message: raw };
};

const logAuthEvent = (event: string, payload: Record<string, unknown>) => {
  try {
    console.info('[auth]', JSON.stringify({ event, ...payload }));
  } catch {
    console.info('[auth]', event);
  }
};

export const useAppStore = create<AppState>()(persist((set, get) => ({
  currentUserId: 1,
  currentUserUid: null,
  session: null,
  onboardingComplete: false,
  errors: [],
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
    avatarUrl: '',
    age: undefined,
    gender: '',
    latitude: undefined,
    longitude: undefined,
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

  permissions: {
    locationGranted: false,
    mediaGranted: false,
    cameraGranted: false,
    notificationsGranted: false,
    contactsGranted: false,
  },

  setPermissionGranted: (type) => {
    set((state) => ({
      permissions: {
        ...state.permissions,
        [`${type}Granted`]: true,
      },
    }));
  },

  setPermissionDenied: (_type) => {
    // No-op: we don't persist denials, so the gate shows again next time
  },

  shouldShowPermissionPrompt: (type) => {
    const perms = get().permissions as Record<string, any>;
    return !perms[`${type}Granted`];
  },

  setOnboardingComplete: (value) => set({ onboardingComplete: value }),

  addCustomActivity: (activity) => {
    const state = get();
    if (state.customActivities.some((a) => a.id === activity.id)) return;
    set({ customActivities: [...state.customActivities, activity] });
  },

  completeOnboarding: async (data) => {
    const sessionUserId = get().session?.user?.id;
    const parsedMobile = data.mobile
      ? parsePhoneNumberFromString(data.mobile, data.countryCode as CountryCode | undefined)
      : null;
    const formattedMobile = parsedMobile?.number || data.mobile || '';
    const ageValue = data.age ? Number(data.age) : null;
    const lat = typeof data.latitude === 'number' ? data.latitude : null;
    const lng = typeof data.longitude === 'number' ? data.longitude : null;
    const city = data.city?.trim() || '';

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
            phone: formattedMobile || null,
            city: city || null,
            age: Number.isFinite(ageValue) ? ageValue : null,
            gender: data.gender || null,
          })
          .eq('id', sessionUserId);
        if (error) throw error;
      } catch (e) {
        console.warn('Profile sync failed (non-blocking):', e);
      }

      if (typeof lat === 'number' && typeof lng === 'number') {
        try {
          let { error } = await supabase.rpc('set_my_location_v1', {
            p_lat: lat,
            p_lng: lng,
            p_city: city || null,
          });
          if (error && (error as any).code === 'PGRST202') {
            const fallback = await supabase.rpc('set_my_location', {
              p_lat: lat,
              p_lng: lng,
              p_city: city || null,
            });
            error = fallback.error;
          }
          if (error) throw error;
        } catch (e) {
          console.warn('Location sync failed (non-blocking):', e);
        }
      }

      if (data.activities.length > 0) {
        try {
          const { error: clearError } = await supabase
            .from('user_activities')
            .delete()
            .eq('user_id', sessionUserId);
          if (clearError) throw clearError;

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
        mobile: formattedMobile || data.mobile,
        age: Number.isFinite(ageValue) ? Number(ageValue) : undefined,
        gender: data.gender || state.profile.gender,
        city: city || state.profile.city,
        latitude: typeof lat === 'number' ? lat : state.profile.latitude,
        longitude: typeof lng === 'number' ? lng : state.profile.longitude,
        activities: data.activities,
        discover: data.discover,
        radius: data.radius || 10,
      },
    }));
  },

  getProfile: () => get().profile,

  updateProfile: (patch) => {
    const state = get();
    const sessionUserId = state.session?.user?.id as string | undefined;
    set((state) => ({
      profile: { ...state.profile, ...patch },
    }));

    if (sessionUserId) {
      void (async () => {
        try {
          const current = get().profile;
          const name = (patch.name ?? current.name ?? '').trim();
          const [firstName = '', ...rest] = name.split(' ');
          const lastName = rest.join(' ').trim();
          const city = (patch.city ?? current.city ?? '').trim();
          const resolvedFirstName = patch.firstName ?? current.firstName ?? firstName;
          const resolvedLastName = patch.lastName ?? current.lastName ?? lastName;

          const { error } = await withAuthRetry(() => supabase
            .from('profiles')
            .update({
              name: name || null,
              first_name: resolvedFirstName || null,
              last_name: resolvedLastName || null,
              username: patch.username ?? current.username ?? null,
              bio: patch.bio ?? current.bio ?? null,
              city: city || null,
              phone: patch.mobile ?? current.mobile ?? null,
              age: patch.age ?? current.age ?? null,
              gender: patch.gender ?? current.gender ?? null,
              avatar_url: patch.avatarUrl ?? current.avatarUrl ?? null,
            })
            .eq('id', sessionUserId));
          if (error) throw error;

          if (patch.activities) {
            const { error: clearError } = await supabase
              .from('user_activities')
              .delete()
              .eq('user_id', sessionUserId);
            if (clearError) throw clearError;

            if (patch.activities.length > 0) {
              const { error: insertError } = await supabase
                .from('user_activities')
                .insert(patch.activities.map((activityId) => ({ user_id: sessionUserId, activity_id: activityId })));
              if (insertError) throw insertError;
            }
          }

          if (typeof patch.latitude === 'number' && typeof patch.longitude === 'number') {
            let { error: locError } = await supabase.rpc('set_my_location_v1', {
              p_lat: patch.latitude,
              p_lng: patch.longitude,
              p_city: city || null,
            });
            if (locError && (locError as any).code === 'PGRST202') {
              const fallback = await supabase.rpc('set_my_location', {
                p_lat: patch.latitude,
                p_lng: patch.longitude,
                p_city: city || null,
              });
              locError = fallback.error;
            }
            if (locError) throw locError;
          }
        } catch (error: any) {
          console.warn('updateProfile backend sync failed:', error);
        }
      })();
    }
  },

  createOuting: (payload) => {
    const state = get();
    const sessionUserId = state.session?.user?.id as string | undefined;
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
      hostUserId: sessionUserId,
      host: state.profile.name || state.profile.username || 'You',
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

    if (sessionUserId) {
      void (async () => {
        try {
          const { data: createdGroup, error: groupError } = await supabase
            .from('groups')
            .insert({
              name: groupName,
              description: payload.outingDetails,
              activity_id: payload.activity,
              host_id: sessionUserId,
              is_private: payload.visibility === 'private',
            })
            .select('id')
            .single();
          if (groupError) throw groupError;

          const backendGroupId = createdGroup?.id as number | undefined;
          if (backendGroupId) {
            await supabase.from('group_members').insert({
              group_id: backendGroupId,
              user_id: sessionUserId,
              role: 'admin',
            });

            const startTimeIso = `${payload.date}T${payload.time}:00`;
            const { data: createdOuting, error: outingError } = await supabase
              .from('outings')
              .insert({
                title: payload.title,
                description: payload.outingDetails.trim(),
                activity_id: payload.activity,
                group_id: backendGroupId,
                host_id: sessionUserId,
                start_time: startTimeIso,
                max_attendees: payload.max,
                join_mode: payload.joinMode,
                location_name: payload.location.trim(),
                status: 'upcoming',
              })
              .select('id')
              .single();
            if (outingError) throw outingError;

            const backendOutingId = createdOuting?.id as number | undefined;
            if (backendOutingId) {
              await supabase.from('outing_attendees').insert({
                outing_id: backendOutingId,
                user_id: sessionUserId,
                status: 'going',
              });
            }
          }
        } catch (error) {
          console.warn('createOuting backend sync failed:', error);
          get().addError('Failed to create outing', (error as Error).message);
        } finally {
          await get().syncBackendData();
        }
      })();
    }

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

  updateOuting: async (outingId, payload) => {
    const state = get();
    const outing = state.outings.find((item) => item.id === outingId);
    if (!outing) return { error: 'Outing not found.' };
    if (outing.createdBy !== state.currentUserId) return { error: 'Only the host can edit this outing.' };

    const nextOuting: Outing = {
      ...outing,
      title: payload.title.trim(),
      activity: payload.activity,
      date: payload.date,
      time: payload.time,
      location: payload.location.trim(),
      outingDetails: payload.outingDetails.trim(),
      visibility: payload.visibility,
      joinMode: payload.joinMode,
      max: payload.max,
    };

    const groups = state.groups.map((group) => {
      if (group.id !== outing.groupId) return group;
      return {
        ...group,
        name: payload.title.trim() ? `${payload.title.trim()} Group` : group.name,
        activity: payload.activity,
        open: payload.visibility === 'public',
        consentRequired: payload.joinMode === 'host_review',
        outingDetails: payload.outingDetails.trim(),
      };
    });

    set({
      outings: state.outings.map((item) => (item.id === outingId ? nextOuting : item)),
      groups,
    });

    const sessionUserId = state.session?.user?.id as string | undefined;
    if (!sessionUserId) return { error: null };

    try {
      const startTimeIso = `${payload.date}T${payload.time}:00`;
      const { error: outingError } = await supabase
        .from('outings')
        .update({
          title: payload.title.trim(),
          activity_id: payload.activity,
          start_time: startTimeIso,
          max_attendees: payload.max,
          description: payload.outingDetails.trim(),
          join_mode: payload.joinMode,
          location_name: payload.location.trim(),
        })
        .eq('id', outingId)
        .eq('host_id', sessionUserId);
      if (outingError) throw outingError;

      if (outing.groupId) {
        const { error: groupError } = await supabase
          .from('groups')
          .update({
            is_private: payload.visibility === 'private',
            activity_id: payload.activity,
            description: payload.outingDetails.trim(),
          })
          .eq('id', outing.groupId)
          .eq('host_id', sessionUserId);
        if (groupError) throw groupError;
      }

      await get().syncBackendData({ force: true });
      return { error: null };
    } catch (error: any) {
      console.warn('updateOuting backend sync failed:', error);
      return { error: error?.message || 'Unable to save outing right now.' };
    }
  },

  getOutingStatus: (outingId, userId) => {
    const state = get();
    const uid = resolveUserRef(state, userId);
    return state.outingParticipants[outingId]?.[uid] || null;
  },

  isUserInvited: (outingId, userId) => {
    const state = get();
    const uid = resolveUserRef(state, userId);
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing) return false;
    return outing.invitedUserIds.includes(uid);
  },

  canSeeOuting: (outingId, userId) => {
    const state = get();
    const uid = resolveUserRef(state, userId);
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
    const uid = resolveUserRef(state, userId);
    const sessionUserId = state.session?.user?.id as string | undefined;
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
      if (sessionUserId && uid === state.currentUserId) {
        void (async () => {
          try {
            await supabase
              .from('outing_attendees')
              .upsert(
                { outing_id: outingId, user_id: sessionUserId, status: 'pending' },
                { onConflict: 'outing_id,user_id' },
              );
            await get().syncBackendData();
          } catch (error: any) {
            console.warn('RSVP pending sync failed:', error);
          }
        })();
      }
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
    if (sessionUserId && uid === state.currentUserId) {
      void (async () => {
        try {
          await supabase
            .from('outing_attendees')
            .upsert(
              { outing_id: outingId, user_id: sessionUserId, status: 'going' },
              { onConflict: 'outing_id,user_id' },
            );
          await get().syncBackendData();
        } catch (error: any) {
          console.warn('RSVP confirm sync failed:', error);
        }
      })();
    }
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
    const uid = resolveUserRef(state, userId);
    const sessionUserId = state.session?.user?.id as string | undefined;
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
    if (sessionUserId && uid === state.currentUserId) {
      void (async () => {
        try {
          await supabase
            .from('outing_attendees')
            .upsert(
              { outing_id: outingId, user_id: sessionUserId, status: 'going' },
              { onConflict: 'outing_id,user_id' },
            );
          await get().syncBackendData();
        } catch (error: any) {
          console.warn('Accept invitation sync failed:', error);
        }
      })();
    }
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
    const actingHost = resolveUserRef(state, hostId);
    const requestUid = resolveUserRef(state, requestUserId);
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing || outing.createdBy !== actingHost) return 'blocked';
    const status = state.outingParticipants[outingId]?.[requestUid];
    if (status !== 'pending') return 'not_pending';
    if (outing.attendees >= outing.max) return 'full';

    const outings = state.outings.map((item) => ({ ...item }));
    const outingParticipants = { ...state.outingParticipants, [outingId]: { ...(state.outingParticipants[outingId] || {}) } };
    let groups = [...state.groups];
    let groupMembers = { ...state.groupMembers };
    const notifications = [...state.notifications];

    outingParticipants[outingId][requestUid] = 'confirmed';
    const targetOuting = outings.find((o) => o.id === outingId);
    if (targetOuting) targetOuting.attendees += 1;

    const grouped = addUserToGroup(groups, groupMembers, outing.groupId, requestUid);
    groups = grouped.groups;
    groupMembers = grouped.groupMembers;

    notifications.unshift({
      id: nextId(),
      type: 'outing_approved',
      message: `Request approved for a member in ${outing.title}.`,
      createdAt: dateLabel(),
      read: false,
      outingId: outingId,
      userId: requestUid,
    });

    set({ outings, outingParticipants, groups, groupMembers, notifications });
    return 'confirmed';
  },

  declineOutingRequest: (outingId, requestUserId, hostId) => {
    const state = get();
    const actingHost = resolveUserRef(state, hostId);
    const requestUid = resolveUserRef(state, requestUserId);
    const outing = state.outings.find((o) => o.id === outingId);
    if (!outing || outing.createdBy !== actingHost) return 'blocked';
    const status = state.outingParticipants[outingId]?.[requestUid];
    if (status !== 'pending') return 'not_pending';

    const outingParticipants = { ...state.outingParticipants, [outingId]: { ...(state.outingParticipants[outingId] || {}) } };
    delete outingParticipants[outingId][requestUid];

    const notifications: NotificationItem[] = [
      {
        id: nextId(),
        type: 'outing_declined',
        message: `Request declined for a member in ${outing.title}.`,
        createdAt: dateLabel(),
        read: false,
        outingId: outingId,
        userId: requestUid,
      },
      ...state.notifications,
    ];

    set({ outingParticipants, notifications });
    return 'declined';
  },

  followUser: (targetId) => {
    const state = get();
    const targetUid = resolveUserRef(state, targetId);
    if (targetUid === state.currentUserId || state.blockedUsers.includes(targetUid)) return 'already';
    if (state.follows.includes(targetUid)) return 'already';
    if (state.followRequests.includes(targetUid)) return 'already';
    const visibility = state.profileVisibility[targetUid] || 'public';
    if (visibility === 'private') {
      set({
        followRequests: [...state.followRequests, targetUid],
        notifications: [
          {
            id: nextId(),
            type: 'follow_request',
            message: 'Follow request sent.',
            createdAt: dateLabel(),
            read: false,
            userId: targetUid,
          },
          ...state.notifications,
        ],
      });
      return 'requested';
    }
    set({
      follows: [...state.follows, targetUid],
      notifications: [
        {
          id: nextId(),
          type: 'follow',
          message: 'You followed a member.',
          createdAt: dateLabel(),
          read: false,
          userId: targetUid,
        },
        ...state.notifications,
      ],
    });
    return 'followed';
  },

  requestChat: (targetId) => {
    const state = get();
    const targetUid = resolveUserRef(state, targetId);
    if (targetUid === state.currentUserId) return 'self';
    if (state.blockedUsers.includes(targetUid)) return 'blocked';
    if ((state.profileVisibility[targetUid] || 'public') === 'public') return 'not_required';
    if (state.chatRequests.includes(targetUid)) return 'already';
    set({
      chatRequests: [...state.chatRequests, targetUid],
      notifications: [
        {
          id: nextId(),
          type: 'chat_request',
          message: 'Chat request sent.',
          createdAt: dateLabel(),
          read: false,
          userId: targetUid,
        },
        ...state.notifications,
      ],
    });
    return 'requested';
  },

  sendNote: (targetId, noteText) => {
    const state = get();
    const targetUid = resolveUserRef(state, targetId);
    if (targetUid === state.currentUserId) return 'self';
    if (state.blockedUsers.includes(targetUid)) return 'blocked';
    if ((state.profileVisibility[targetUid] || 'public') === 'public') return 'not_required';
    const content = noteText.trim();
    if (!content) return 'empty';
    if (state.noteRequests.includes(targetUid)) return 'already';
    const preview = content.length > 72 ? `${content.slice(0, 69)}...` : content;
    set({
      noteRequests: [...state.noteRequests, targetUid],
      notifications: [
        {
          id: nextId(),
          type: 'note',
          message: `Note sent: "${preview}"`,
          createdAt: dateLabel(),
          read: false,
          userId: targetUid,
        },
        ...state.notifications,
      ],
    });
    return 'sent';
  },

  canMessageUser: (targetId) => {
    const state = get();
    const targetUid = resolveUserRef(state, targetId);
    if (state.blockedUsers.includes(targetUid)) return false;
    return (state.profileVisibility[targetUid] || 'public') === 'public';
  },

  getFollowState: (targetId) => {
    const state = get();
    const targetUid = resolveUserRef(state, targetId);
    if (state.follows.includes(targetUid)) return 'following';
    if (state.followRequests.includes(targetUid)) return 'requested';
    return 'follow';
  },

  isFriend: (targetId) => {
    const state = get();
    const targetUid = resolveUserRef(state, targetId);
    return state.follows.includes(targetUid) && state.incomingFollows.includes(targetUid);
  },

  openDirectConversation: (targetId, userId, targetUserUid) => {
    const state = get();
    const uid = resolveUserRef(state, userId);
    const targetUid = resolveUserRef(state, targetId);
    if (uid !== state.currentUserId) return -1;
    const existing = state.directConversations.find((conversation) =>
      conversation.userId === targetUid || (!!targetUserUid && conversation.targetUserUid === targetUserUid),
    );
    if (existing) return existing.id;
    return -1; // P0-013 Fix: Do not auto-create empty threads
  },

  createDirectConversation: (targetId, userId, targetUserUid) => {
    const state = get();
    const uid = resolveUserRef(state, userId);
    const targetUid = resolveUserRef(state, targetId);
    if (uid !== state.currentUserId) return -1;
    let existing = state.directConversations.find((c) =>
      c.userId === targetUid || (!!targetUserUid && c.targetUserUid === targetUserUid),
    );
    if (existing) return existing.id;

    const nextConversationId = Math.max(...state.directConversations.map((c) => c.id), 0) + 1;
    const updatedAt = nextUpdatedAt(Math.max(...state.directConversations.map((c) => c.updatedAt), 0));
    const newConversation: DirectConversation = {
      id: nextConversationId,
      userId: targetUid,
      targetUserUid: targetUserUid || undefined,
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

    const sessionUserId = state.session?.user?.id as string | undefined;
    if (sessionUserId) {
      void (async () => {
        try {
          const latest = get().directConversations.find((c) => c.id === conversationId);
          if (!latest) return;

          let backendConversationId = latest.backendConversationId || undefined;
          if (!backendConversationId && latest.targetUserUid) {
            const { data: rpcData, error: rpcError } = await supabase.rpc('get_or_create_direct_conversation_v1', {
              p_target_user_id: latest.targetUserUid,
            });
            if (rpcError) throw rpcError;
            backendConversationId = Number(rpcData);
            if (backendConversationId) {
              set((prev) => ({
                directConversations: prev.directConversations.map((c) =>
                  c.id === conversationId ? { ...c, backendConversationId } : c,
                ),
              }));
            }
          }

          if (!backendConversationId) return;

          await supabase.from('messages').insert({
            conversation_id: backendConversationId,
            sender_id: sessionUserId,
            text: content,
          });
        } catch (error) {
          console.warn('sendDirectMessage backend sync failed:', error);
          get().addError('Failed to send message', (error as Error).message);
        }
      })();
    }
    return 'sent';
  },

  createChatGroup: (name, memberIds, userId) => {
    const state = get();
    const uid = userId || state.currentUserId;
    const sessionUserId = state.session?.user?.id as string | undefined;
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
      backendGroupId: undefined,
      backendConversationId: undefined,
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
    if (sessionUserId) {
      void (async () => {
        try {
          const { data: backendGroup, error: groupError } = await supabase
            .from('groups')
            .insert({
              name: displayName,
              host_id: sessionUserId,
              is_private: true,
            })
            .select('id')
            .single();
          if (groupError) throw groupError;
          const backendGroupId = backendGroup?.id as number | undefined;
          if (!backendGroupId) return;

          await supabase.from('group_members').upsert(
            { group_id: backendGroupId, user_id: sessionUserId, role: 'admin' },
            { onConflict: 'group_id,user_id' },
          );

          const { data: conversation, error: conversationError } = await supabase
            .from('conversations')
            .insert({ type: 'group', group_id: backendGroupId })
            .select('id')
            .single();
          if (conversationError) throw conversationError;

          await supabase.from('conversation_participants').upsert(
            { conversation_id: conversation.id, user_id: sessionUserId },
            { onConflict: 'conversation_id,user_id' },
          );

          set((prev) => ({
            chatGroups: prev.chatGroups.map((group) => (
              group.id === groupId
                ? {
                    ...group,
                    backendGroupId,
                    backendConversationId: Number(conversation.id),
                  }
                : group
            )),
          }));
        } catch (error) {
          console.warn('createChatGroup backend sync failed:', error);
          get().addError('Failed to create group', (error as Error).message);
        }
      })();
    }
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
    const sessionUserId = state.session?.user?.id as string | undefined;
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
    if (sessionUserId) {
      void (async () => {
        try {
          const latestGroup = get().chatGroups.find((group) => group.id === groupId);
          if (!latestGroup) return;

          let conversationId = latestGroup.backendConversationId || null;
          if (!conversationId) {
            const backendGroupId = latestGroup.backendGroupId || latestGroup.id;
            const { data: existingConversation } = await supabase
              .from('conversations')
              .select('id')
              .eq('type', 'group')
              .eq('group_id', backendGroupId)
              .limit(1)
              .maybeSingle();
            if (existingConversation?.id) {
              conversationId = Number(existingConversation.id);
            } else {
              const { data: createdConversation, error: createConversationError } = await supabase
                .from('conversations')
                .insert({ type: 'group', group_id: backendGroupId })
                .select('id')
                .single();
              if (createConversationError) throw createConversationError;
              conversationId = Number(createdConversation.id);
            }
            set((prev) => ({
              chatGroups: prev.chatGroups.map((group) =>
                group.id === groupId ? { ...group, backendConversationId: conversationId || undefined } : group,
              ),
            }));
          }
          await supabase.from('conversation_participants').upsert(
            { conversation_id: conversationId, user_id: sessionUserId },
            { onConflict: 'conversation_id,user_id' },
          );
          await supabase.from('messages').insert({
            conversation_id: conversationId,
            sender_id: sessionUserId,
            text: content,
          });
        } catch (error) {
          console.warn('sendGroupMessage backend sync failed:', error);
        }
      })();
    }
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
    const sessionUserId = state.session?.user?.id as string | undefined;
    const group = state.groups.find((item) => item.id === groupId);
    if (!group) return 'blocked';
    const existing = state.groupMembers[groupId] || [];
    if (existing.includes(uid)) return 'already';
    if (sessionUserId && uid === state.currentUserId) {
      void (async () => {
        try {
          await supabase
            .from('group_members')
            .upsert(
              { group_id: groupId, user_id: sessionUserId, role: 'member' },
              { onConflict: 'group_id,user_id' },
            );
          await get().syncBackendData();
        } catch (error: any) {
          console.warn('joinGroup backend sync failed:', error);
        }
      })();
    }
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
        const { error } = await withAuthRetry(() => supabase.from('posts').insert({
          user_id: sessionUserId,
          text: post.text,
          activity_id: post.activity,
          outing_id: post.outingId,
          media_url: post.mediaUrl,
          media_kind: post.mediaKind,
          location_name: post.location,
        }));
        if (error) throw error;
        await get().syncBackendData();
      } catch (e) {
        console.warn('Post sync failed (non-blocking):', e);
      }
    }

    // Always update local state for immediate feedback
    set((state) => ({
      posts: [
        {
          ...post,
          authorUserId: post.authorUserId || sessionUserId || undefined,
        },
        ...state.posts,
      ],
    }));
  },

  updatePost: async (postId, text) => {
    const state = get();
    const trimmed = text.trim();
    if (!trimmed) return { error: 'Post text cannot be empty.' };

    const post = state.posts.find((item) => item.id === postId);
    if (!post) return { error: 'Post not found.' };

    const sessionUserId = state.session?.user?.id as string | undefined;
    const isOwner =
      (sessionUserId && post.authorUserId === sessionUserId) ||
      post.user === 'You' ||
      post.user === state.profile.name;
    if (!isOwner) return { error: 'Only the author can edit this post.' };

    set({
      posts: state.posts.map((item) => (item.id === postId ? { ...item, text: trimmed } : item)),
    });

    if (!sessionUserId || post.authorUserId !== sessionUserId) {
      return { error: null };
    }

    try {
      const { error } = await supabase
        .from('posts')
        .update({ text: trimmed })
        .eq('id', postId)
        .eq('user_id', sessionUserId);
      if (error) throw error;
      return { error: null };
    } catch (error: any) {
      console.warn('updatePost backend sync failed:', error);
      return { error: error?.message || 'Unable to save post right now.' };
    }
  },

  likePost: (postId) => {
    const state = get();
    const sessionUserId = state.session?.user?.id as string | undefined;
    const isLiked = !!state.likedPosts[postId];
    if (sessionUserId) {
      if (!isLiked) {
        void (async () => {
          try {
            await supabase
              .from('post_likes')
              .upsert({ post_id: postId, user_id: sessionUserId }, { onConflict: 'post_id,user_id' });
            await get().syncBackendData();
          } catch (error: any) {
            console.warn('likePost backend sync failed:', error);
            get().addError('Failed to like post', error.message);
          }
        })();
      } else {
        void (async () => {
          try {
            await supabase
              .from('post_likes')
              .delete()
              .eq('post_id', postId)
              .eq('user_id', sessionUserId);
            await get().syncBackendData();
          } catch (error: any) {
            console.warn('unlikePost backend sync failed:', error);
          }
        })();
      }
    }
    const likedPosts = { ...state.likedPosts, [postId]: !isLiked };
    const posts = state.posts.map((p) => {
      if (p.id !== postId) return p;
      const nextLikes = !isLiked ? (p.likes + 1) : Math.max(0, p.likes - 1);
      return { ...p, likes: nextLikes, likedByUser: !isLiked }
    });
    set({ likedPosts, posts });
    return !isLiked;
  },

  addComment: (postId, text, replyToCommentId) => {
    const state = get();
    const sessionUserId = state.session?.user?.id as string | undefined;
    const trimmed = text.trim();
    if (sessionUserId && trimmed) {
      void (async () => {
        try {
          await supabase
            .from('post_comments')
            .insert({
              post_id: postId,
              user_id: sessionUserId,
              parent_id: replyToCommentId,
              text: trimmed,
            });
          await get().syncBackendData();
        } catch (error: any) {
          console.warn('addComment backend sync failed:', error);
        }
      })();
    }
    const comment: FeedComment = {
      id: nextId(),
      parentId: replyToCommentId,
      user: state.profile.name || state.profile.username || 'You',
      text: trimmed,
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

  fetchFeed: async (lat, lng, options) => {
    const sessionUserId = get().session?.user?.id;
    if (!sessionUserId) return;
    const force = !!options?.force;
    const key = `${sessionUserId}:${lat ?? 'na'}:${lng ?? 'na'}`;
    const now = Date.now();
    if (feedFetchInFlight) {
      await feedFetchInFlight;
      return;
    }
    if (!force && key === lastFeedFetchKey && now - lastFeedFetchAt < MIN_FEED_FETCH_INTERVAL_MS && get().posts.length > 0) {
      return;
    }

    feedFetchInFlight = (async () => {
      let { data, error } = await withAuthRetry(() => supabase.rpc('get_feed_v1', {
        p_user_id: sessionUserId,
        p_lat: lat || null,
        p_lng: lng || null,
        p_radius_m: 20000,
      }));
      if (error && (error as any).code === 'PGRST202') {
        const fallback = await supabase.rpc('get_feed', {
          p_user_id: sessionUserId,
          p_lat: lat || null,
          p_lng: lng || null,
          p_radius_m: 20000,
        });
        data = fallback.data as any;
        error = fallback.error as any;
      }

      if (error) {
        console.error('Error fetching feed:', error);
        return;
      }

      if (data) {
        const state = get();
        const existingById = new Map(state.posts.map((post) => [post.id, post]));
        const nextLikedPosts: Record<number, boolean> = { ...state.likedPosts };
        const mappedPosts: Post[] = data.map((p: any) => {
          const existing = existingById.get(p.id);
          const likesCount = typeof p.likes_count === 'number' ? p.likes_count : existing?.likes ?? 0;
          const commentsCount = typeof p.comments_count === 'number' ? p.comments_count : existing?.comments ?? 0;
          const likedByUser = typeof p.liked_by_me === 'boolean' ? p.liked_by_me : existing?.likedByUser ?? !!state.likedPosts[p.id];
          nextLikedPosts[p.id] = likedByUser;
          return {
            id: p.id,
            authorUserId: p.user_id,
            user: p.author_name,
            avatar: p.author_name?.substring(0, 2).toUpperCase() || 'ME',
            avatarUrl: normalizeMediaUrl(p.author_avatar_url),
            activity: p.activity_id,
            time: new Date(p.created_at).toLocaleDateString(),
            text: p.text,
            likes: likesCount,
            comments: commentsCount,
            likedByUser,
            location: p.location_name,
            mediaUrl: normalizeMediaUrl(p.media_url),
            mediaKind: p.media_kind,
            outingId: p.outing_id,
          };
        });
        set({ posts: mappedPosts, likedPosts: nextLikedPosts });
      }
      lastFeedFetchKey = key;
      lastFeedFetchAt = Date.now();
    })();

    try {
      await feedFetchInFlight;
    } finally {
      feedFetchInFlight = null;
    }
  },

  fetchNearbyOutings: async (lat, lng, radius_m = 10000, options) => {
    const force = !!options?.force;
    const key = `${lat}:${lng}:${radius_m}`;
    const now = Date.now();
    if (nearbyFetchInFlight) {
      await nearbyFetchInFlight;
      return;
    }
    if (!force && key === lastNearbyFetchKey && now - lastNearbyFetchAt < MIN_NEARBY_FETCH_INTERVAL_MS && get().outings.length > 0) {
      return;
    }

    nearbyFetchInFlight = (async () => {
      let { data, error } = await supabase.rpc('get_nearby_outings_v1', {
        lat,
        lng,
        radius_m,
      });
      if (error && (error as any).code === 'PGRST202') {
        const fallback = await supabase.rpc('get_nearby_outings', {
          lat,
          lng,
          radius_m,
        });
        data = fallback.data as any;
        error = fallback.error as any;
      }

      if (error) {
        console.error('Error fetching nearby outings:', error);
        return;
      }

      if (data) {
        const mappedOutings: Outing[] = data.map((o: any) => {
          const parsed = parseOutingDescription(o.description);
          const hostUserId = typeof o.host_id === 'string' ? o.host_id : '';
          const normalizedJoinMode: JoinMode =
            o.join_mode === 'host_review'
              ? 'host_review'
              : 'instant';
          return {
            id: o.id,
            title: o.title,
            activity: o.activity_id,
            group: 'Group', // Would fetch from join
            groupId: o.group_id,
            date: o.start_time.split('T')[0],
            time: o.start_time.split('T')[1].substring(0, 5),
            location: (typeof o.location_name === 'string' && o.location_name.trim()) || parsed.location || parsed.details || 'TBD',
            attendees: typeof o.attendance_count === 'number' ? o.attendance_count : 0,
            max: o.max_attendees,
            visibility: o.is_private ? 'private' : 'public',
            joinMode: normalizedJoinMode,
            invitedUserIds: [],
            outingDetails: parsed.details || parsed.location || '',
            createdBy: hostUserId ? stableUserIdFromUuid(hostUserId) : 0,
            hostUserId: hostUserId || undefined,
          };
      });
        const merged = new Map<number, Outing>();
        get().outings.forEach((outing) => merged.set(outing.id, outing));
        mappedOutings.forEach((outing) => merged.set(outing.id, outing));
        set({ outings: Array.from(merged.values()) });
      }
      lastNearbyFetchKey = key;
      lastNearbyFetchAt = Date.now();
    })();

    try {
      await nearbyFetchInFlight;
    } finally {
      nearbyFetchInFlight = null;
    }
  },

  leaveOuting: (outingId) => {
    const state = get();
    const uid = state.currentUserId;
    const sessionUserId = state.session?.user?.id as string | undefined;
    const participants = state.outingParticipants[outingId];
    if (!participants || !participants[uid]) return 'not_joined';
    if (sessionUserId) {
      void (async () => {
        try {
          await supabase
            .from('outing_attendees')
            .delete()
            .eq('outing_id', outingId)
            .eq('user_id', sessionUserId);
          await get().syncBackendData();
        } catch (error: any) {
          console.warn('leaveOuting backend sync failed:', error);
        }
      })();
    }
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
    const normalizedEmail = email.trim().toLowerCase();
    logAuthEvent('signup_attempt', { email: redactEmail(normalizedEmail) });
    try {
      const { error } = await auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            first_name: firstName,
            last_name: lastName,
            full_name: fullName,
          },
        },
      });
      if (error) {
        const normalized = normalizeAuthError(error);
        logAuthEvent('signup_failed', { email: redactEmail(normalizedEmail), code: normalized.code });
        return { error: normalized.message, errorCode: normalized.code };
      }
      logAuthEvent('signup_success', { email: redactEmail(normalizedEmail) });
      return { error: null, errorCode: null };
    } catch (error: any) {
      const normalized = normalizeAuthError(error);
      logAuthEvent('signup_exception', { email: redactEmail(normalizedEmail), code: normalized.code });
      return { error: normalized.message, errorCode: normalized.code };
    }
  },

  signInWithEmailPassword: async (email: string, password: string) => {
    const auth = supabase.auth as any;
    const normalizedEmail = email.trim().toLowerCase();
    logAuthEvent('signin_attempt', { email: redactEmail(normalizedEmail) });
    try {
      const { data, error } = await auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (error) {
        const normalized = normalizeAuthError(error);
        logAuthEvent('signin_failed', { email: redactEmail(normalizedEmail), code: normalized.code });
        return { error: normalized.message, errorCode: normalized.code };
      }
      if (data?.session) {
        const sessionUid = data.session.user?.id as string | undefined;
        set({
          session: data.session,
          currentUserUid: sessionUid || null,
          currentUserId: sessionUid ? stableUserIdFromUuid(sessionUid) : get().currentUserId,
        });
        try {
          await get().syncBackendData();
        } catch (syncError: any) {
          logAuthEvent('signin_sync_warning', { email: redactEmail(normalizedEmail), detail: String(syncError?.message || syncError) });
        }
      }
      logAuthEvent('signin_success', { email: redactEmail(normalizedEmail) });
      return { error: null, errorCode: null };
    } catch (error: any) {
      const normalized = normalizeAuthError(error);
      logAuthEvent('signin_exception', { email: redactEmail(normalizedEmail), code: normalized.code });
      return { error: normalized.message, errorCode: normalized.code };
    }
  },

  signInWithOAuth: async (provider) => {
    const auth = supabase.auth as any;
    logAuthEvent('oauth_attempt', { provider });
    try {
      const { data, error } = await auth.signInWithOAuth({
        provider,
        options: {
          skipBrowserRedirect: true,
        },
      });
      if (error) {
        const normalized = normalizeAuthError(error);
        logAuthEvent('oauth_failed', { provider, code: normalized.code });
        return { error: normalized.message, errorCode: normalized.code, url: null };
      }
      logAuthEvent('oauth_started', { provider });
      return { error: null, errorCode: null, url: data?.url || null };
    } catch (error: any) {
      const normalized = normalizeAuthError(error);
      logAuthEvent('oauth_exception', { provider, code: normalized.code });
      return { error: normalized.message, errorCode: normalized.code, url: null };
    }
  },

  signOut: async () => {
    const auth = supabase.auth as any;
    try {
      const { error } = await auth.signOut();
      if (error) {
        const normalized = normalizeAuthError(error);
        logAuthEvent('signout_failed', { code: normalized.code });
        return { error: normalized.message, errorCode: normalized.code };
      }
      get().resetStore();
      logAuthEvent('signout_success', {});
      return { error: null, errorCode: null };
    } catch (error: any) {
      const normalized = normalizeAuthError(error);
      logAuthEvent('signout_exception', { code: normalized.code });
      return { error: normalized.message, errorCode: normalized.code };
    }
  },

  refreshSession: async () => {
    const auth = supabase.auth as any;
    try {
      const { data, error } = await auth.getSession();
      if (error) {
        const normalized = normalizeAuthError(error);
        logAuthEvent('refresh_failed', { code: normalized.code });
        return { error: normalized.message, errorCode: normalized.code };
      }
      const sessionUid = data?.session?.user?.id as string | undefined;
      if (data?.session) {
        const valid = await ensureValidSession();
        if (!valid.ok) {
          await auth.signOut().catch(() => null);
          get().resetStore();
          logAuthEvent('refresh_invalid_session_reset', { reason: valid.reason || 'invalid_jwt' });
          return { error: 'Session expired. Please sign in again.', errorCode: 'INVALID_CREDENTIALS' as const };
        }
      }
      set({
        session: data?.session || null,
        currentUserUid: sessionUid || null,
        currentUserId: sessionUid ? stableUserIdFromUuid(sessionUid) : get().currentUserId,
      });
      if (data?.session) {
        await get().syncBackendData();
      }
      return { error: null, errorCode: null };
    } catch (error: any) {
      const normalized = normalizeAuthError(error);
      logAuthEvent('refresh_exception', { code: normalized.code });
      return { error: normalized.message, errorCode: normalized.code };
    }
  },

  syncChatData: async (options) => {
    const force = !!options?.force;
    const now = Date.now();
    if (chatSyncInFlight) {
      await chatSyncInFlight;
      return;
    }
    if (!force && now - lastChatSyncAt < MIN_CHAT_SYNC_INTERVAL_MS) {
      chatSyncPending = true;
      if (!chatSyncTrailingTimer) {
        const waitMs = Math.max(300, MIN_CHAT_SYNC_INTERVAL_MS - (now - lastChatSyncAt));
        chatSyncTrailingTimer = setTimeout(() => {
          chatSyncTrailingTimer = null;
          if (!chatSyncPending) return;
          chatSyncPending = false;
          void get().syncChatData({ force: true });
        }, waitMs);
      }
      return;
    }
    chatSyncPending = false;

    chatSyncInFlight = (async () => {
      const state = get();
      const sessionUserId = state.session?.user?.id as string | undefined;
      if (!sessionUserId) return;

      try {
        const { data: membershipRows, error: membershipError } = await supabase
          .from('conversation_participants')
          .select('conversation_id')
          .eq('user_id', sessionUserId);
        if (membershipError) throw membershipError;

        const conversationIds = Array.from(
          new Set((membershipRows || []).map((row: any) => Number(row.conversation_id)).filter((id) => Number.isFinite(id))),
        );

        if (conversationIds.length === 0) {
          set({ directConversations: [], chatGroups: [] });
          lastChatSyncAt = Date.now();
          return;
        }

        const messagesQuery = chatMessagesRpcAvailable === false
          ? supabase
            .from('messages')
            .select('id, conversation_id, sender_id, text, created_at')
            .in('conversation_id', conversationIds)
            .order('created_at', { ascending: true })
          : supabase.rpc('get_messages_for_conversations_v1', {
            p_conversation_ids: conversationIds,
          });

        const [{ data: conversations, error: conversationsError }, { data: participants, error: participantsError }, { data: messageRows, error: messageRowsError }] = await Promise.all([
          supabase
            .from('conversations')
            .select('id, type, group_id, created_at')
            .in('id', conversationIds),
          supabase
            .from('conversation_participants')
            .select('conversation_id, user_id')
            .in('conversation_id', conversationIds),
          messagesQuery,
        ]);

        if (conversationsError) throw conversationsError;
        if (participantsError) throw participantsError;

        let messages = messageRows as any[] | null;
        if (messageRowsError) {
          const errCode = String((messageRowsError as any).code || '');
          const errStatus = Number((messageRowsError as any).status || 0);
          const errMessage = String((messageRowsError as any).message || '').toLowerCase();
          const rpcMissing =
            errCode === 'PGRST202'
            || errStatus === 404
            || errMessage.includes('not found')
            || errMessage.includes('schema cache');
          if (rpcMissing) {
            chatMessagesRpcAvailable = false;
            const { data: legacyMessages, error: legacyMessagesError } = await supabase
              .from('messages')
              .select('id, conversation_id, sender_id, text, created_at')
              .in('conversation_id', conversationIds)
              .order('created_at', { ascending: true });
            if (legacyMessagesError) throw legacyMessagesError;
            messages = legacyMessages || [];
          } else {
            throw messageRowsError;
          }
        } else if (chatMessagesRpcAvailable !== false) {
          chatMessagesRpcAvailable = true;
        }

        const participantsByConversation = new Map<number, string[]>();
        (participants || []).forEach((row: any) => {
          const convId = Number(row.conversation_id);
          const uid = String(row.user_id || '');
          if (!uid) return;
          const existing = participantsByConversation.get(convId) || [];
          existing.push(uid);
          participantsByConversation.set(convId, existing);
        });

        const messagesByConversation = new Map<number, any[]>();
        (messages || []).forEach((row: any) => {
          const convId = Number(row.conversation_id);
          const existing = messagesByConversation.get(convId) || [];
          existing.push(row);
          messagesByConversation.set(convId, existing);
        });

        const groupsById = new Map<number, Group>();
        get().groups.forEach((g) => groupsById.set(g.id, g));

        const mappedDirect: DirectConversation[] = [];
        const mappedGroups: ChatGroupThread[] = [];

        (conversations || []).forEach((conv: any) => {
          const convId = Number(conv.id);
          const type = String(conv.type || 'direct');
          const conversationParticipants = participantsByConversation.get(convId) || [];
          const convMessages = (messagesByConversation.get(convId) || []).map((m: any) => {
            const senderUid = String(m.sender_id || '');
            const senderId = senderUid === sessionUserId ? get().currentUserId : stableUserIdFromUuid(senderUid);
            return {
              id: Number(m.id),
              fromUserId: senderId,
              text: String(m.text || ''),
              time: new Date(m.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
              read: senderUid === sessionUserId,
              reactions: {},
            } as DirectMessage;
          });
          const updatedAt = convMessages.length > 0
            ? new Date((messagesByConversation.get(convId) || [])[convMessages.length - 1].created_at).getTime()
            : new Date(conv.created_at).getTime();

          if (type === 'group') {
            const memberIds = conversationParticipants.map((uid) => (
              uid === sessionUserId ? get().currentUserId : stableUserIdFromUuid(uid)
            ));
            const backendGroupId = conv.group_id ? Number(conv.group_id) : undefined;
            const existingGroup = backendGroupId ? groupsById.get(backendGroupId) : undefined;
            mappedGroups.push({
              id: backendGroupId || convId,
              name: existingGroup?.name || `Group ${backendGroupId || convId}`,
              memberIds,
              backendGroupId: backendGroupId || undefined,
              backendConversationId: convId,
              messages: convMessages,
              createdBy: memberIds[0] || get().currentUserId,
              updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
              unreadCount: 0,
            });
            return;
          }

          const targetUid = conversationParticipants.find((uid) => uid !== sessionUserId) || '';
          const targetId = targetUid ? stableUserIdFromUuid(targetUid) : 0;
          mappedDirect.push({
            id: convId,
            userId: targetId,
            targetUserUid: targetUid || undefined,
            backendConversationId: convId,
            messages: convMessages,
            updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
            unreadCount: 0,
          });
        });

        set({
          directConversations: sortThreadsByRecent(mappedDirect),
          chatGroups: sortThreadsByRecent(mappedGroups),
        });
        lastChatSyncAt = Date.now();
      } catch (error: any) {
        console.warn('syncChatData failed:', error);
      }
    })();

    try {
      await chatSyncInFlight;
    } finally {
      chatSyncInFlight = null;
    }
  },

  startChatRealtime: () => {
    const state = get();
    if (!state.session?.user?.id) return;
    if (chatRealtimeChannel) return;
    const sessionUserId = String(state.session.user.id);

    chatRealtimeChannel = supabase
      .channel(`chat-messages-${state.session.user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload: any) => {
          const row = payload?.new || null;
          const messageId = Number(row?.id);
          const conversationId = Number(row?.conversation_id);
          const senderUid = String(row?.sender_id || '');
          const text = String(row?.text || '');
          const createdAt = String(row?.created_at || '');
          const looksEncrypted = text.startsWith('enc:v1:');
          if (!row || !Number.isFinite(messageId) || !Number.isFinite(conversationId) || looksEncrypted) {
            if (chatRealtimeSyncTimer) clearTimeout(chatRealtimeSyncTimer);
            chatRealtimeSyncTimer = setTimeout(() => {
              void get().syncChatData();
            }, 800);
            return;
          }

          let matched = false;
          set((prev) => {
            const asLocalMessage: DirectMessage = {
              id: messageId,
              fromUserId: senderUid === sessionUserId ? prev.currentUserId : stableUserIdFromUuid(senderUid),
              text,
              time: createdAt ? new Date(createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : timeLabel(),
              read: senderUid === sessionUserId,
              reactions: {},
            };

            const direct = prev.directConversations.map((conversation) => {
              const isTarget = conversation.backendConversationId === conversationId || conversation.id === conversationId;
              if (!isTarget) return conversation;
              matched = true;
              if (conversation.messages.some((message) => message.id === messageId)) return conversation;
              return {
                ...conversation,
                messages: [...conversation.messages, asLocalMessage],
                updatedAt: createdAt ? new Date(createdAt).getTime() : Date.now(),
                unreadCount: senderUid === sessionUserId ? (conversation.unreadCount || 0) : (conversation.unreadCount || 0) + 1,
              };
            });

            const groups = prev.chatGroups.map((group) => {
              const isTarget = group.backendConversationId === conversationId || group.id === conversationId;
              if (!isTarget) return group;
              matched = true;
              if (group.messages.some((message) => message.id === messageId)) return group;
              return {
                ...group,
                messages: [...group.messages, asLocalMessage],
                updatedAt: createdAt ? new Date(createdAt).getTime() : Date.now(),
                unreadCount: senderUid === sessionUserId ? (group.unreadCount || 0) : (group.unreadCount || 0) + 1,
              };
            });

            return {
              directConversations: sortThreadsByRecent(direct),
              chatGroups: sortThreadsByRecent(groups),
            };
          });

          if (!matched) {
            if (chatRealtimeSyncTimer) clearTimeout(chatRealtimeSyncTimer);
            chatRealtimeSyncTimer = setTimeout(() => {
              void get().syncChatData();
            }, 800);
          }
        },
      )
      .subscribe();
  },

  stopChatRealtime: () => {
    if (chatRealtimeSyncTimer) {
      clearTimeout(chatRealtimeSyncTimer);
      chatRealtimeSyncTimer = null;
    }
    if (chatSyncTrailingTimer) {
      clearTimeout(chatSyncTrailingTimer);
      chatSyncTrailingTimer = null;
    }
    chatSyncPending = false;
    if (chatRealtimeChannel) {
      void supabase.removeChannel(chatRealtimeChannel);
      chatRealtimeChannel = null;
    }
  },

  syncBackendData: async (options) => {
    const force = !!options?.force;
    const now = Date.now();
    if (syncBackendInFlight) {
      await syncBackendInFlight;
      return;
    }
    if (!force && now - lastBackendSyncAt < MIN_SYNC_INTERVAL_MS) {
      backendSyncPending = true;
      if (!backendSyncTrailingTimer) {
        const waitMs = Math.max(300, MIN_SYNC_INTERVAL_MS - (now - lastBackendSyncAt));
        backendSyncTrailingTimer = setTimeout(() => {
          backendSyncTrailingTimer = null;
          if (!backendSyncPending) return;
          backendSyncPending = false;
          void get().syncBackendData({ force: true });
        }, waitMs);
      }
      return;
    }
    backendSyncPending = false;

    syncBackendInFlight = (async () => {
      const state = get();
      const sessionUserId = state.session?.user?.id as string | undefined;
      if (!sessionUserId) return;

      try {
        const applySnapshotPayload = (snapshot: any) => {
          const profileRow = snapshot?.profile || null;
          const userActivitiesRows = Array.isArray(snapshot?.activities) ? snapshot.activities : [];
          const groupsData = Array.isArray(snapshot?.groups) ? snapshot.groups : [];
          const membershipsData = Array.isArray(snapshot?.memberships) ? snapshot.memberships : [];
          const outingsData = Array.isArray(snapshot?.outings) ? snapshot.outings : [];
          const attendanceData = Array.isArray(snapshot?.attendance) ? snapshot.attendance : [];

          if (profileRow) {
            const fetchedActivities = userActivitiesRows.map((row: any) => row.activity_id);
            set((prev) => ({
              profile: {
                ...prev.profile,
                name: profileRow.name || prev.profile.name,
                firstName: profileRow.first_name || prev.profile.firstName,
                lastName: profileRow.last_name || prev.profile.lastName,
                username: profileRow.username || prev.profile.username,
                city: profileRow.city || prev.profile.city,
                bio: profileRow.bio || prev.profile.bio,
                mobile: profileRow.phone || prev.profile.mobile,
                avatarUrl: normalizeMediaUrl(profileRow.avatar_url) || prev.profile.avatarUrl,
                age: typeof profileRow.age === 'number' ? profileRow.age : prev.profile.age,
                gender: profileRow.gender || prev.profile.gender,
                activities: fetchedActivities.length > 0 ? fetchedActivities : prev.profile.activities,
              },
            }));
          }

          const mappedGroups: Group[] = groupsData.map((g: any) => ({
            id: g.id,
            name: g.name,
            activity: g.activity_id || 'other',
            members: 1,
            nextMeet: '',
            distance: 0,
            open: !g.is_private,
            host: g.host_id === sessionUserId
              ? (get().profile.name || get().profile.username || 'You')
              : (g.host_name || `Member ${stableUserIdFromUuid(g.host_id)}`),
            coHost: null,
            consentRequired: false,
            outingDetails: g.description || '',
            customFields: [],
          }));
          const groupsById = new Map<number, any>();
          groupsData.forEach((g: any) => groupsById.set(g.id, g));

          const groupMembersMap: Record<number, number[]> = {};
          membershipsData.forEach((member: any) => {
            if (!groupMembersMap[member.group_id]) groupMembersMap[member.group_id] = [];
            if (!groupMembersMap[member.group_id].includes(state.currentUserId)) {
              groupMembersMap[member.group_id].push(state.currentUserId);
            }
          });

          const attendanceMap: Record<number, ParticipantStatus> = {};
          attendanceData.forEach((att: any) => {
            const mappedStatus: ParticipantStatus =
              att.status === 'going'
                ? 'confirmed'
                : att.status === 'pending'
                  ? 'pending'
                  : att.status === 'attended'
                    ? 'attended'
                    : att.status === 'missed'
                      ? 'missed'
                      : 'cancelled';
            attendanceMap[att.outing_id] = mappedStatus;
          });

          const mappedOutings: Outing[] = outingsData.map((o: any) => {
            const start = new Date(o.start_time);
            const groupName = mappedGroups.find((g) => g.id === o.group_id)?.name || 'Group';
            const parsed = parseOutingDescription(o.description);
            const sourceGroup = groupsById.get(o.group_id);
            const isPrivate = !!sourceGroup?.is_private;
            const hostUserId = typeof o.host_id === 'string' ? o.host_id : '';
            const normalizedJoinMode: JoinMode =
              o.join_mode === 'host_review'
                ? 'host_review'
                : o.join_mode === 'instant'
                  ? 'instant'
                  : isPrivate
                    ? 'host_review'
                    : 'instant';
            return {
              id: o.id,
              title: o.title,
              activity: o.activity_id || 'other',
              group: groupName,
              groupId: o.group_id || 0,
              date: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`,
              time: `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`,
              location: (typeof o.location_name === 'string' && o.location_name.trim()) || parsed.location || parsed.details || 'TBD',
              attendees: attendanceMap[o.id] ? 1 : 0,
              max: o.max_attendees || 0,
              visibility: isPrivate ? 'private' : 'public',
              joinMode: normalizedJoinMode,
              invitedUserIds: [],
              outingDetails: parsed.details || parsed.location || '',
              createdBy: hostUserId === sessionUserId ? state.currentUserId : stableUserIdFromUuid(hostUserId),
              hostUserId: hostUserId || undefined,
              host: mappedGroups.find((g) => g.id === o.group_id)?.host || (hostUserId === sessionUserId ? (state.profile.name || 'You') : `Member ${stableUserIdFromUuid(hostUserId)}`),
            };
          });

          const outingParticipants: Record<number, Record<number, ParticipantStatus>> = {};
          Object.entries(attendanceMap).forEach(([outingId, status]) => {
            outingParticipants[Number(outingId)] = { [state.currentUserId]: status };
          });

          set({
            groups: mappedGroups,
            groupMembers: groupMembersMap,
            outings: mappedOutings,
            outingParticipants: outingParticipants,
          });
        };

        const { data: snapshotData, error: snapshotError } = await supabase.rpc('get_bootstrap_state_v1');
        if (!snapshotError && snapshotData) {
          applySnapshotPayload(snapshotData);
          const shouldForceChatSync = get().directConversations.length === 0 && get().chatGroups.length === 0;
          await get().syncChatData({ force: shouldForceChatSync });
          lastBackendSyncAt = Date.now();
          return;
        }

        if (snapshotError) {
          const code = (snapshotError as any)?.code;
          if (code === 'PGRST202') {
            const { data: aliasData, error: aliasError } = await supabase.rpc('get_my_app_snapshot');
            if (!aliasError && aliasData) {
              applySnapshotPayload(aliasData);
              const shouldForceChatSync = get().directConversations.length === 0 && get().chatGroups.length === 0;
              await get().syncChatData({ force: shouldForceChatSync });
              lastBackendSyncAt = Date.now();
              return;
            }
            console.warn(
              'get_bootstrap_state_v1 schema cache miss and alias failed, falling back to legacy sync:',
              aliasError?.message || snapshotError.message,
            );
          } else {
            console.warn('get_bootstrap_state_v1 failed, falling back to legacy sync:', snapshotError.message);
          }
        }

        const { data: profileRow } = await supabase
          .from('profiles')
          .select('name, first_name, last_name, username, city, bio, phone, avatar_url, age, gender')
          .eq('id', sessionUserId)
          .maybeSingle();

        const { data: userActivitiesRows } = await supabase
          .from('user_activities')
          .select('activity_id')
          .eq('user_id', sessionUserId);

        const { data: groupsData } = await supabase
          .from('groups')
          .select('id, name, activity_id, host_id, is_private, description, created_at')
          .order('created_at', { ascending: false });

        const { data: membershipsData } = await supabase
          .from('group_members')
          .select('group_id, user_id')
          .eq('user_id', sessionUserId);

        const { data: outingsData } = await supabase
          .from('outings')
          .select('id, title, activity_id, group_id, start_time, max_attendees, location_name, join_mode, description, host_id, created_at')
          .order('created_at', { ascending: false });

        const { data: attendanceData } = await supabase
          .from('outing_attendees')
          .select('outing_id, status, user_id')
          .eq('user_id', sessionUserId);

        applySnapshotPayload({
          profile: profileRow,
          activities: userActivitiesRows || [],
          groups: groupsData || [],
          memberships: membershipsData || [],
          outings: outingsData || [],
          attendance: attendanceData || [],
        });
        const shouldForceChatSync = get().directConversations.length === 0 && get().chatGroups.length === 0;
        await get().syncChatData({ force: shouldForceChatSync });
        lastBackendSyncAt = Date.now();
      } catch (error) {
        console.warn('syncBackendData failed:', error);
      }
    })();

    try {
      await syncBackendInFlight;
    } finally {
      syncBackendInFlight = null;
    }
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



  addError: (message: string, context?: string) => { set((state) => { const newError = { id: Math.random().toString(36).substring(2, 11), message, context }; return { errors: [...(state.errors || []), newError] }; }); },
  removeError: (id: string) => { set((state) => ({ errors: (state.errors || []).filter((e) => e.id !== id) })); },
  clearErrors: () => { set({ errors: [] }); },

  resetStore: () => {
    if (backendSyncTrailingTimer) {
      clearTimeout(backendSyncTrailingTimer);
      backendSyncTrailingTimer = null;
    }
    backendSyncPending = false;
    if (chatSyncTrailingTimer) {
      clearTimeout(chatSyncTrailingTimer);
      chatSyncTrailingTimer = null;
    }
    chatSyncPending = false;
    if (chatRealtimeSyncTimer) {
      clearTimeout(chatRealtimeSyncTimer);
      chatRealtimeSyncTimer = null;
    }
    syncBackendInFlight = null;
    chatSyncInFlight = null;
    feedFetchInFlight = null;
    nearbyFetchInFlight = null;
    lastBackendSyncAt = 0;
    lastChatSyncAt = 0;
    lastFeedFetchAt = 0;
    lastFeedFetchKey = '';
    lastNearbyFetchAt = 0;
    lastNearbyFetchKey = '';

    set({
      currentUserId: 1,
      currentUserUid: null,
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
        email: '',
        mobile: '',
        avatarUrl: '',
        age: undefined,
        gender: '',
        latitude: undefined,
        longitude: undefined,
        discover: '',
        radius: 10,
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
    });
  },
}), {
  name: 'outing-app-storage',
  storage: createJSONStorage(() => safeStorage),
  partialize: (state) => ({
    currentUserId: state.currentUserId,
    currentUserUid: state.currentUserUid,
    onboardingComplete: state.onboardingComplete,
    profile: state.profile,
    follows: state.follows,
    followRequests: state.followRequests,
    blockedUsers: state.blockedUsers,
    mutedUsers: state.mutedUsers,
    savedPosts: state.savedPosts,
    directConversations: state.directConversations,
    chatGroups: state.chatGroups,
    likedPosts: state.likedPosts,
    commentsByPost: state.commentsByPost,
    commentVotes: state.commentVotes,
    customActivities: state.customActivities,
  }),
}));









