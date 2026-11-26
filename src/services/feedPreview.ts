const versionedOriginal = /^v1-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|mp4)$/i;

export function feedPreviewUrl(original?: string | null, owner?: string | null): string | undefined {
  if (!original || !owner) return undefined;
  const match = /^(https:\/\/[\w.-]+\/(?:functions\/v1\/generate-upload-url)?)\?key=([^&#]+)$/.exec(original);
  if (!match) return undefined;
  try {
    const [folder, account, filename, ...extra] = decodeURIComponent(match[2]).split('/');
    if (folder !== 'posts' || account !== owner || extra.length || !versionedOriginal.test(filename)) return undefined;
    const key = [folder, account, filename.replace(/\.(jpg|mp4)$/i, '.preview.jpg')].join('/');
    return match[1] + '?key=' + encodeURIComponent(key);
  } catch { return undefined; }
}
