import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

import { S3Client, PutObjectCommand } from "npm:@aws-sdk/client-s3@3.341.0";
import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3.341.0";

const allowedMimePrefixes = ["image/", "video/"] as const;

const R2_ACCESS_KEY_ID = Deno.env.get("R2_ACCESS_KEY_ID")!;
const R2_SECRET_ACCESS_KEY = Deno.env.get("R2_SECRET_ACCESS_KEY")!;
const R2_ENDPOINT = Deno.env.get("R2_ENDPOINT")!;
const R2_BUCKET_NAME = Deno.env.get("R2_BUCKET_NAME")!;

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
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
  };

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { fileName, fileType, folder } = await req.json();

    if (!fileName || !fileType || !folder) {
      return new Response(
        JSON.stringify({ error: "fileName, fileType, and folder are required" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const isAllowedMime = allowedMimePrefixes.some((prefix) => String(fileType).startsWith(prefix));
    if (!isAllowedMime) {
      return new Response(
        JSON.stringify({ error: "Unsupported fileType. Allowed types: image/*, video/*" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const key = `${folder}/${crypto.randomUUID()}-${fileName}`;

    const command = new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      ContentType: fileType,
    });

    const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });

    // NOTE: Adjust this domain if your R2 public CDN hostname differs.
    return new Response(
      JSON.stringify({
        signedUrl,
        key,
        publicUrl: `https://cdn.outing.app/${key}`,
      }),
      {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error)?.message ?? "Unknown error" }),
      { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
});
