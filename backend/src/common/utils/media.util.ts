import { basename } from 'path';

const MIME_BY_EXT: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml; charset=utf-8',
  avif: 'image/avif',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
};

export function mediaContentType(key: string, fallback?: string | null) {
  if (fallback && /^[\w.+-]+\/[\w.+-]+/.test(fallback)) return fallback;
  const ext = key.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

export function safeMediaFilename(key: string) {
  const name = basename(key)
    .replace(/["\\\r\n]/g, '')
    .replace(/[^\w.\- ]/g, '_')
    .slice(0, 180);
  return name || 'image';
}

function addHost(set: Set<string>, value?: string | null) {
  const raw = (value ?? '').trim();
  if (!raw) return;
  try {
    const url = raw.includes('://') ? new URL(raw) : new URL(`https://${raw}`);
    set.add(url.hostname.toLowerCase());
  } catch {
    // ignore malformed values
  }
}

function allowedHosts(): Set<string> {
  const hosts = new Set<string>(['localhost', '127.0.0.1', '::1']);
  for (const value of [
    process.env.PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.FRONTEND_URL,
    process.env.PUBLIC_BASE_URL,
    process.env.BASE_URL,
    process.env.APP_DOMAIN,
    process.env.WWW_DOMAIN,
  ]) {
    addHost(hosts, value);
  }
  for (const value of (process.env.ALLOWED_MEDIA_HOSTS ?? '').split(',')) {
    addHost(hosts, value);
  }
  return hosts;
}

/**
 * Best-effort hotlink protection. Direct browser visits (no Referer) and
 * social/search crawlers are allowed so shared links and link previews keep
 * working. A page on another domain embedding our files is rejected.
 */
export function isMediaRequestAllowed(
  referer: string | undefined,
  requestHost: string | undefined,
  userAgent: string | undefined,
) {
  if (!referer) return true;

  if (
    /facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|googlebot|bingbot|pinterest|vkShare|W3C_Validator/i.test(
      userAgent ?? '',
    )
  ) {
    return true;
  }

  let hostname = '';
  try {
    hostname = new URL(referer).hostname.toLowerCase();
  } catch {
    return false;
  }

  if (requestHost) {
    const requestHostname = requestHost.split(':')[0].toLowerCase();
    if (hostname === requestHostname) return true;
  }

  return allowedHosts().has(hostname);
}
