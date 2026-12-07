const MAX_BYTES = 15 * 1024 * 1024;

/** Download an editor-supplied image and return it as a data URL for the renderer. */
export async function fetchImageAsDataUrl(url: string, timeoutMs = 20_000): Promise<string> {
  if (!/^https?:\/\//.test(url)) throw new Error('image url must be http(s)');
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
  if (!res.ok) throw new Error(`image download failed: HTTP ${res.status}`);
  const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
  if (!/^image\/(jpeg|png|webp)$/.test(type))
    throw new Error(`unsupported image type: ${type || 'unknown'}`);
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > MAX_BYTES) throw new Error('image too large');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('image too large');
  return `data:${type};base64,${buf.toString('base64')}`;
}
