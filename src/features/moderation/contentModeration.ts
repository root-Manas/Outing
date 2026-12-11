import { supabase } from '../../lib/supabaseClient.ts';

const BLOCKED_TEXT_PATTERNS = [
  /\b(porn|pornography|pornhub|xvideos|xnxx|redtube|onlyfans|nsfw|nude|nudes|nudity|hentai|camgirl|escort|blowjob|handjob|titjob|anal\s*sex|vagina|penis|dildo|masturbat\w*|orgasm|cumshot|milf|bdsm|fetish)\b/i,
  /\b(fuck|fucking|fucked|fucker|motherfucker|shit|shitty|bullshit|bitch|bitches|asshole|dickhead|cocksucker|cunt|whore|slut|bastard|wanker|retard|faggot|nigger|nigga)\b/i,
];

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

export function checkTextSafetyLocal(text?: string): ModerationResult {
  const clean = (text || '').trim();
  if (!clean) return { allowed: true };
  for (const pattern of BLOCKED_TEXT_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        allowed: false,
        reason: 'Content blocked: profanity, nudity, or explicit material is not allowed.',
      };
    }
  }
  return { allowed: true };
}

export async function moderateContent({
  text,
  imageUrl,
}: {
  text?: string;
  imageUrl?: string;
}): Promise<ModerationResult> {
  const local = checkTextSafetyLocal(text);
  if (!local.allowed) return local;

  const cleanText = (text || '').trim();
  const cleanImage = imageUrl && /^https?:\/\//i.test(imageUrl) ? imageUrl : '';
  if (!cleanText && !cleanImage) return { allowed: true };

  try {
    const { data, error } = await supabase.functions.invoke('moderate-content', {
      body: { text: cleanText, imageUrl: cleanImage || undefined },
    });
    if (error || !data) return { allowed: true };
    if (data.allowed === false) {
      return {
        allowed: false,
        reason: typeof data.reason === 'string' && data.reason
          ? data.reason
          : 'Content blocked by community safety guidelines.',
      };
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}
