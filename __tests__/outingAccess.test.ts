import { outingAccess } from '../src/features/outings/outingAccess.ts';
import type { Outing } from '../src/store/appStore.ts';

const plan = { id: 1, createdBy: 1, hostUserId: 'host', date: '2030-01-12', time: '08:00',
  visibility: 'public', joinMode: 'instant', attendees: 1, max: 3, invitedUserIds: [] } as unknown as Outing;
const viewer = { userId: 1, uid: 'guest', now: new Date('2030-01-10T09:00').getTime() };

it('uses the real host identity even if numeric ids collide', () => {
  expect(outingAccess(plan, viewer).kind).toBe('open');
  expect(outingAccess(plan, { ...viewer, uid: 'host' }).kind).toBe('host');
});
it('distinguishes public review and an invitation that bypasses review', () => {
  const review = { ...plan, joinMode: 'host_review' as const };
  expect(outingAccess(review, viewer).kind).toBe('review');
  expect(outingAccess(review, { ...viewer, status: 'invited' })).toMatchObject({ kind: 'invited', canJoin: true, canWithdraw: true });
});
it('keeps existing private plans invite-only', () => {
  const privatePlan = { ...plan, visibility: 'private' as const };
  expect(outingAccess(privatePlan, viewer)).toMatchObject({ kind: 'private', canJoin: false });
  expect(outingAccess(privatePlan, { ...viewer, status: 'cancelled', invited: true, now: Infinity }).kind).toBe('private');
  expect(outingAccess(privatePlan, { ...viewer, invited: true }).kind).toBe('invited');
});
it('allows a full invitation to be declined and tracks a pending or joined guest at capacity', () => {
  const full = { ...plan, attendees: 3 };
  expect(outingAccess(full, viewer)).toMatchObject({ kind: 'full', canJoin: false, canWithdraw: false });
  expect(outingAccess(full, { ...viewer, status: 'invited' })).toMatchObject({ kind: 'full', canJoin: false, canWithdraw: true });
  expect(outingAccess(full, { ...viewer, status: 'confirmed', invited: true }).kind).toBe('joined');
  expect(outingAccess(full, { ...viewer, status: 'pending' }).kind).toBe('pending');
});
it('closes actions at the start time and if the date is invalid', () => {
  const now = new Date(plan.date + 'T' + plan.time).getTime();
  expect(outingAccess(plan, { ...viewer, now, status: 'confirmed' })).toMatchObject({ kind: 'ended', canWithdraw: false });
  expect(outingAccess({ ...plan, date: '' }, viewer).canJoin).toBe(false);
});
