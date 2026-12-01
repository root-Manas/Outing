import { rankOutings, preferredOutingTimes } from '../src/features/outings/rankOutings.ts';
import type { Outing } from '../src/store/appStore.ts';

const now = new Date(2026, 10, 27, 9).getTime();
const card = (id: number, activity: string, patch: Partial<Outing> = {}) => ({
  id, activity, date: '2026-11-28', time:'12:00', location: 'Park', attendees:1, max:3, hostUserId:'host-'+id, ...patch,
} as Outing);
const ctx = { now, city: '', radius: 10, distances: new Map<number,number>(), interests: new Set<string>(),
  groupIds:new Set<number>(), follows:new Set<number>(), invitations:new Set<number>(), preferredTimes:new Set<string>(), weights: { walk: 0.9, run: -0.4 } };
it('uses learned activity preferences on For you and keeps All independent of them', () => {
  const cards = [card(1,'run'),card(2,'walk')];
  expect(rankOutings(cards,true,ctx)[0].id).toBe(2);
  expect(rankOutings(cards,false,ctx)[0].id).toBe(1);
  expect(rankOutings(cards,true,{...ctx,weights:{run:1,walk:-1}})[0].id).toBe(1);
});
it('moves a different activity and host into the first choices and keeps every result once', () => {
  const same = Array.from({length:45},(_,i) => card(i+1,'walk',{hostUserId:'organizer'}));
  const mixed = rankOutings([...same.slice(0,3),card(4,'run'),...same.slice(4)],false,ctx);
  expect(mixed[1].id).toBe(4);
  expect(new Set(mixed.map(c=>c.id)).size).toBe(45);
});
it('favors a nearby available spot and learns time buckets only after repeated commitments', () => {
  const cards=[card(1,'walk',{attendees:3}),card(2,'walk')];
  expect(rankOutings(cards,false,{...ctx,distances:new Map([[2,100]])})[0].id).toBe(2);
  expect(preferredOutingTimes(cards.slice(0,1)).size).toBe(0);
  expect(preferredOutingTimes(cards).size).toBe(1);
});

it('uses up to three followed attendees on For You and preserves All ordering', () => {
  const cards = [card(1, 'walk'), card(2, 'walk')];
  const social = {...ctx, followedGoing: new Map([[2, 1]])};
  expect(rankOutings(cards, true, social)[0].id).toBe(2);
  expect(rankOutings(cards, false, social)[0].id).toBe(1);
  expect(rankOutings(cards, true, {...ctx, followedGoing: new Map([[1, 3], [2, 900]])})[0].id).toBe(1);
});
