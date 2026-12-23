import { PrismaService } from '@/prisma/prisma.service';

export interface GmailErrorInfo {
  /** Safe, short description for logs / UI (never includes tokens). */
  message: string;
  /** True when Google says the refresh token is expired/revoked. */
  isAuthError: boolean;
  /** True when the token lacks a required Gmail scope (e.g. gmail.send). */
  isScopeError: boolean;
}

/**
 * Normalize googleapis/Gaxios errors into a classification we can act on.
 *
 * Common revoked-token response:
 *   { response: { status: 400, data: { error: 'invalid_grant',
 *     error_description: 'Token has been expired or revoked.' } } }
 */
export function classifyGmailError(err: unknown): GmailErrorInfo {
  const e = err as any;
  const status = Number(
    e?.code ?? e?.status ?? e?.response?.status ?? e?.cause?.status ?? 0,
  );
  const data = e?.response?.data ?? e?.cause?.response?.data ?? {};
  const errorCode =
    typeof data?.error === 'string'
      ? data.error
      : typeof e?.errors?.[0]?.reason === 'string'
        ? e.errors[0].reason
        : '';
  const detail =
    typeof data?.error_description === 'string'
      ? data.error_description
      : typeof data?.message === 'string'
        ? data.message
        : typeof e?.message === 'string'
          ? e.message
          : String(err ?? '');
  const combined = `${errorCode} ${detail}`;
  const isAuthError =
    status === 401 ||
    /invalid_grant|token has been expired or revoked|invalid_token|invalid_credentials/i.test(
      combined,
    );
  const isScopeError =
    status === 403 || /insufficient|scope|permission/i.test(combined);
  const message = (detail || errorCode || 'Unknown Gmail error')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);

  return { message, isAuthError, isScopeError };
}

export async function recordGmailFailure(
  prisma: PrismaService,
  accountId: string,
  errOrInfo: unknown,
): Promise<GmailErrorInfo> {
  const info =
    (errOrInfo as GmailErrorInfo)?.message !== undefined &&
    typeof (errOrInfo as GmailErrorInfo).isAuthError === 'boolean'
      ? (errOrInfo as GmailErrorInfo)
      : classifyGmailError(errOrInfo);

  try {
    await prisma.gmailAccount.update({
      where: { id: accountId },
      data: {
        lastError: info.message,
        lastErrorAt: new Date(),
        // Only an invalid/revoked token blocks the mailbox. Scope errors still
        // allow read/polling to work; sending will report its own error.
        ...(info.isAuthError ? { needsReconnect: true } : {}),
      },
    });
  } catch {
    // Account may have been removed while the request was in flight.
  }
  return info;
}

export async function markGmailHealthy(
  prisma: PrismaService,
  account: {
    id: string;
    needsReconnect?: boolean;
    lastError?: string | null;
  },
): Promise<void> {
  if (!account.needsReconnect && !account.lastError) return;
  try {
    await prisma.gmailAccount.updateMany({
      where: { id: account.id },
      data: { needsReconnect: false, lastError: null, lastErrorAt: null },
    });
  } catch {
    // Best-effort; the next successful check will clear it.
  }
}
