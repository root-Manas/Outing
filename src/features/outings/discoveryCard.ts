import { getRememberedOutingCover, localOutingSchedule, mapAttendanceStatus, normalizeMediaUrl, parseOutingDescription, stableUserIdFromUuid,
  type Outing, type ParticipantStatus } from '../../store/appStore.ts';

export type DiscoveryCard = Outing & { startsAt: string; viewerStatus?: ParticipantStatus };
export type DiscoveryRow = {
  id: number; start_time: string; host_id: string; host_name: string | null; group_id: number | null;
  title: string; activity_id: string; cover_url?: string | null; description: string | null; location_name: string | null;
  attendance_count: number; max_attendees: number; is_private: boolean; join_mode: Outing['joinMode']; viewer_status: string | null; venue_latitude?: number | null; venue_longitude?: number | null;
};

export function mapDiscoveryCard(row: DiscoveryRow, owner: string, member: number): DiscoveryCard {
  const description = parseOutingDescription(row.description);
  return {
    id: row.id, title: row.title, host: row.host_name || undefined, hostUserId: row.host_id,
    createdBy: row.host_id === owner ? member : stableUserIdFromUuid(row.host_id), startsAt: row.start_time,
    ...localOutingSchedule(row.start_time), activity: row.activity_id,
    coverUrl: row.cover_url === null
      ? undefined
      : (normalizeMediaUrl(row.cover_url) || getRememberedOutingCover(row.id) || undefined),
    group: '', groupId: row.group_id || 0,
    venuePoint: typeof row.venue_latitude === 'number' && Number.isFinite(row.venue_latitude) &&
      typeof row.venue_longitude === 'number' && Number.isFinite(row.venue_longitude) &&
      Math.abs(row.venue_latitude) <= 90 && Math.abs(row.venue_longitude) <= 180
        ? { latitude: row.venue_latitude, longitude: row.venue_longitude } : undefined,
    attendees: row.attendance_count, max: row.max_attendees, location: row.location_name || description.location || 'TBD',
    outingDetails: description.details, visibility: row.is_private ? 'private' : 'public', joinMode: row.join_mode,
    invitedUserIds: row.viewer_status === 'invited' ? [member] : [],
    viewerStatus: row.viewer_status ? mapAttendanceStatus(row.viewer_status) : undefined,
  };
}
