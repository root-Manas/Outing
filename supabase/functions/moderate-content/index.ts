import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BLOCKED_TEXT_PATTERNS = [
  /\b(porn|pornography|pornhub|xvideos|xnxx|redtube|onlyfans|nsfw|nude|nudes|nudity|hentai|camgirl|escort|blowjob|handjob|titjob|anal\s*sex|vagina|penis|dildo|masturbat\w*|orgasm|cumshot|milf|bdsm|fetish)\b/i,
  /\b(fuck|fucking|fucked|fucker|motherfucker|shit|shitty|bullshit|bitch|bitches|asshole|dickhead|cocksucker|cunt|whore|slut|bastard|wanker|retard|faggot|nigger|nigga)\b/i,
];

function checkLocalRules(text: string): { allowed: boolean; reason?: string } {
  const clean = text.trim();
  if (!clean) return { allowed: true };
  for (const pattern of BLOCKED_TEXT_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        allowed: false,
        reason: 'This content violates community safety guidelines (explicit language or adult content is not allowed).',
      };
    }
  }
  return { allowed: true };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    if (supabaseUrl && supabaseAnonKey) {
      const client = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: authErr } = await client.auth.getUser();
      if (authErr || !userData?.user) {
        return new Response(JSON.stringify({ allowed: false, reason: 'Authentication required.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    const body = await req.json().catch(() => ({}));
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const imageUrl = typeof body?.imageUrl === 'string' && /^https?:\/\
      ? body.imageUrl.trim()
      : '';

    const local = checkLocalRules(text);
    if (!local.allowed) {
      return new Response(JSON.stringify(local), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const openAiKey = Deno.env.get('OPENAI_API_KEY');
    if (openAiKey && (text || imageUrl)) {
      const input: Array<Record<string, unknown>> = [];
      if (text) input.push({ type: 'text', text });
      if (imageUrl) input.push({ type: 'image_url', image_url: { url: imageUrl } });

      const modRes = await fetch('https://api.openai.com/v1/moderations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: 'omni-moderation-latest',
          input,
        }),
      });

      if (modRes.ok) {
        const modJson = await modRes.json();
        const result = modJson?.results?.[0];
        const cats = result?.categories || ;
        const flagged = Boolean(
          result?.flagged ||
          cats.sexual ||
          cats['sexual/minors'] ||
          cats['self-harm'] ||
          cats['self-harm/intent'] ||
          cats['self-harm/instructions'] ||
          cats['violence/graphic'] ||
          cats.hate ||
          cats['hate/threatening'],
        );
        if (flagged) {
          return new Response(
            JSON.stringify({
              allowed: false,
              reason: 'This content was blocked by safety moderation (no nudity, explicit content, or abuse).',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
      }
    }

    return new Response(JSON.stringify({ allowed: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ allowed: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
