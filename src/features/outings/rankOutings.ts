import { outingStart } from './outingSchedule.ts';
import type { Outing } from '../../store/appStore.ts';
import { outingLocationScore } from './outingDiscovery.ts';

interface RankingContext {
  now: number;
  followedGoing?: ReadonlyMap<number, number>;
  city: string;
  radius: number;
  distances: ReadonlyMap<number, number>;
  interests: ReadonlySet<string>;
  groupIds: ReadonlySet<number>;
  follows: ReadonlySet<number>;
  invitations: ReadonlySet<number>;
  preferredTimes: ReadonlySet<string>;
  weights: Readonly<Record<string, number>>;
}

function timeBucket(date: Date) {
  return (date.getDay() === 0 || date.getDay() === 6 ? 'weekend' : 'weekday') + Math.floor(date.getHours() / 6);
}

export function preferredOutingTimes(confirmed: Outing[]) {
  const counts = new Map<string, number>();
  for (const outing of confirmed) {
    const key = timeBucket(outingStart(outing));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count >= 2).map(([key]) => key));
}

export function rankOutings(outings: Outing[], personal: boolean, context: RankingContext): Outing[] {
  const ranked = outings.map(outing => {
    const start = outingStart(outing).getTime();
    const days = Math.max(0, (start - context.now) / 86_400_000);
    const local = outingLocationScore(context.city, outing.location, context.distances.get(outing.id), context.radius);
    const available = outing.attendees < outing.max;
    const score = local * 0.6 + 24 / (1 + days / 7) + (available ? 18 : -15)
      + (personal ? (context.weights[outing.activity] || 0) * 40
        + (context.preferredTimes.has(timeBucket(new Date(start))) ? 6 : 0)
        + Math.min(3, context.followedGoing?.get(outing.id) || 0) * 3
        + (context.interests.has(outing.activity) ? 18 : 0)
        + (context.groupIds.has(outing.groupId) ? 10 : 0)
        + (context.follows.has(outing.createdBy) ? 12 : 0)
        + (context.invitations.has(outing.id) ? 18 : 0) : 0);
    return { outing, score, start };
  }).sort((a, b) => b.score - a.score || a.start - b.start || a.outing.id - b.outing.id);
  const output: Outing[] = [];
  const candidates = ranked.slice(0, 36);
  while (candidates.length && output.length < 24) {
    const recent = output.slice(-4);
    let best = 0;
    let high = -Infinity;
    for (const [i, candidate] of candidates.entries()) {
      let score = candidate.score;
      for (const previous of recent) {
        if (previous.activity === candidate.outing.activity) score -= personal ? 4 : 7;
        if (previous.hostUserId && previous.hostUserId === candidate.outing.hostUserId) score -= 8;
      }
      if (score > high) { high = score; best = i; }
    }
    output.push(candidates.splice(best, 1)[0].outing);
  }
  return output.concat(candidates.map(row => row.outing), ranked.slice(36).map(row => row.outing));
}
