import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from "npm:@aws-sdk/client-s3@3.341.0";
import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3.341.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedMimePrefixes = ["image/", "video/"] as const;
const allowedFolders = new Set(["posts", "avatars", "verification"]);

const R2_ACCESS_KEY_ID = Deno.env.get("R2_ACCESS_KEY_ID")!;
const R2_SECRET_ACCESS_KEY = Deno.env.get("R2_SECRET_ACCESS_KEY")!;
const R2_ENDPOINT = Deno.env.get("R2_ENDPOINT")!;
const R2_BUCKET_NAME = Deno.env.get("R2_BUCKET_NAME")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  ?? Deno.env.get("SUPABASE_ANON_KEY")
  ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const s3Client = new S3Client({
  region: "auto",
  endpoint: R2_ENDPOINT,
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
  forcePathStyle: true,
});

Deno.serve(async (req) => {
  const requestId = crypto.randomUUID();
  const log = (level: "info" | "warn" | "error", event: string, meta: Record<string, unknown> = {}) => {
    const payload = { requestId, event, ...meta };
    if (level === "error") console.error("[generate-upload-url]", JSON.stringify(payload));
    else if (level === "warn") console.warn("[generate-upload-url]", JSON.stringify(payload));
    else console.log("[generate-upload-url]", JSON.stringify(payload));
  };

  const requestOrigin = req.headers.get("origin");
  const isMobileLikeOrigin =
    requestOrigin === "null"
    || (requestOrigin ? !requestOrigin.startsWith("http://") && !requestOrigin.startsWith("https://") : false);
  const originAllowed =
    !requestOrigin
      || isMobileLikeOrigin
      || ALLOWED_ORIGINS.length === 0
      || ALLOWED_ORIGINS.includes(requestOrigin);
  const corsOrigin = requestOrigin
    ? originAllowed
      ? requestOrigin
      : (ALLOWED_ORIGINS[0] ?? "null")
    : "*";

  const corsHeaders = {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Vary": "Origin",
  };

  if (req.method === "OPTIONS") {
    if (!originAllowed) {
      log("warn", "cors_rejected", { origin: requestOrigin || "none" });
      return new Response(JSON.stringify({ error: "Origin not allowed" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const requestUrl = new URL(req.url);
    const requestProjectUrl = `${requestUrl.protocol}//${requestUrl.host}`;
    if (req.method === "GET" || req.method === "HEAD") {
      const url = new URL(req.url);
      const key = url.searchParams.get("key") || "";
      if (!key) {
        return new Response(JSON.stringify({ error: "Missing key" }), {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      // Only expose public-facing media folders and block traversal segments.
      const allowedReadPrefixes = ["avatars/", "posts/"];
      if (key.includes("..") || !allowedReadPrefixes.some((prefix) => key.startsWith(prefix))) {
        return new Response(JSON.stringify({ error: "Unsupported media key" }), {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      if (req.method === "HEAD") {
        const head = await s3Client.send(
          new HeadObjectCommand({
            Bucket: R2_BUCKET_NAME,
            Key: key,
          }),
        );

        return new Response(null, {
          status: 200,
          headers: {
            "Content-Type": head.ContentType || "application/octet-stream",
            "Cache-Control": "public, max-age=86400",
            "Content-Length": head.ContentLength ? String(head.ContentLength) : "0",
            ...corsHeaders,
          },
        });
      }

      const object = await s3Client.send(
        new GetObjectCommand({
          Bucket: R2_BUCKET_NAME,
          Key: key,
        }),
      );

      const body = object.Body;
      if (!body) {
        return new Response(JSON.stringify({ error: "Media not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      return new Response(body as ReadableStream<Uint8Array>, {
        status: 200,
        headers: {
          "Content-Type": object.ContentType || "application/octet-stream",
          "Cache-Control": "public, max-age=86400",
          ...corsHeaders,
        },
      });
    }

    if (!SUPABASE_KEY) {
      log("error", "supabase_key_missing");
      return new Response(JSON.stringify({ error: "Server auth configuration missing" }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (!originAllowed) {
      log("warn", "origin_rejected", { origin: requestOrigin || "none" });
      return new Response(JSON.stringify({ error: "Origin not allowed" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      log("warn", "auth_missing");
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      log("warn", "auth_token_missing");
      return new Response(JSON.stringify({ error: "Missing bearer token" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const headerApiKey = req.headers.get("apikey") ?? "";
    const effectiveApiKey = headerApiKey || SUPABASE_ANON_KEY || SUPABASE_KEY;
    const supabase = createClient(requestProjectUrl, effectiveApiKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData?.user?.id) {
      log("warn", "auth_invalid");
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const { fileName, fileType, folder } = await req.json();

    if (!fileName || !fileType || !folder) {
      log("warn", "payload_invalid", { hasFileName: !!fileName, hasFileType: !!fileType, hasFolder: !!folder });
      return new Response(
        JSON.stringify({ error: "fileName, fileType, and folder are required" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    if (!allowedFolders.has(String(folder))) {
      log("warn", "folder_rejected", { folder: String(folder) });
      return new Response(
        JSON.stringify({ error: "Unsupported folder" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const isAllowedMime = allowedMimePrefixes.some((prefix) => String(fileType).startsWith(prefix));
    if (!isAllowedMime) {
      log("warn", "mime_rejected", { fileType: String(fileType) });
      return new Response(
        JSON.stringify({ error: "Unsupported fileType. Allowed types: image/*, video/*" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const safeFileName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const userId = authData.user.id;
    const key = `${folder}/${userId}/${crypto.randomUUID()}-${safeFileName}`;

    const command = new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      ContentType: fileType,
    });

    const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });
    log("info", "signed_url_created", { userId: userId.slice(0, 8), folder: String(folder) });

    const publicUrl = `${SUPABASE_URL}/functions/v1/generate-upload-url?key=${encodeURIComponent(key)}`;

    return new Response(
      JSON.stringify({
        signedUrl,
        key,
        publicUrl,
      }),
      {
        headers: { "Content-Type": "application/json", "X-Request-Id": requestId, ...corsHeaders },
      }
    );
  } catch (error) {
    log("error", "unexpected_error", { message: (error as Error)?.message ?? "unknown" });
    return new Response(
      JSON.stringify({ error: (error as Error)?.message ?? "Unknown error" }),
      { status: 400, headers: { "Content-Type": "application/json", "X-Request-Id": requestId, ...corsHeaders } }
    );
  }
});
