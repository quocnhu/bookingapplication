import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '@/prisma/prisma.service';
import { GmailAuthService } from './gmail-auth.provider';
import {
  markGmailHealthy,
  recordGmailFailure,
} from './gmail-error.util';

const RENEW_WINDOW_MS = 24 * 60 * 60 * 1000; // renew when 1 day or less remains
const WATCH_TIMEZONE = 'Asia/Ho_Chi_Minh';

/**
 * Register + renew the Gmail watch() on the Pub/Sub topic (per .md step 2).
 * A watch expires on its own after ~7 days, so it must be renewed periodically via cron.
 */
@Injectable()
export class GmailWatchService {
  private readonly logger = new Logger(GmailWatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: GmailAuthService,
  ) {}

  async registerWatch(refreshToken: string): Promise<Date | null> {
    const topic = process.env.GOOGLE_PUBSUB_TOPIC;
    if (!topic) {
      this.logger.warn('GOOGLE_PUBSUB_TOPIC not set — skipping watch()');
      return null;
    }
    const gmail = this.auth.getGmailClient(refreshToken);
    const watch = await gmail.users.watch({
      userId: 'me',
      requestBody: { topicName: topic, labelIds: ['INBOX'] },
    });
    return watch.data.expiration
      ? new Date(Number(watch.data.expiration))
      : null;
  }

  async registerWatchForAccount(
    accountId: string,
  ): Promise<{ watchExpiration: Date | null }> {
    const account = await this.prisma.gmailAccount.findUnique({
      where: { id: accountId },
    });
    if (!account) throw new NotFoundException('Tracked mailbox not found');
    if (account.needsReconnect) {
      throw new BadRequestException(
        'This mailbox is blocked because its refresh token expired or was revoked. Reconnect it first.',
      );
    }
    try {
      const expiration = await this.registerWatch(account.refreshToken);
      if (expiration) {
        await this.prisma.gmailAccount.update({
          where: { id: accountId },
          data: {
            watchExpiration: expiration,
            needsReconnect: false,
            lastError: null,
            lastErrorAt: null,
          },
        });
      }
      return { watchExpiration: expiration };
    } catch (err) {
      const info = await recordGmailFailure(this.prisma, account.id, err);
      this.logger.warn(
        `Renew watch failed for ${account.email}: ${info.message}`,
      );
      if (info.isAuthError) {
        throw new BadRequestException(
          'Refresh token expired or revoked — reconnect this mailbox.',
        );
      }
      throw new BadRequestException(
        `Could not renew Gmail watch: ${info.message}`,
      );
    }
  }

  // Hourly (not daily) so a watch is renewed as soon as it drops to 1 day left,
  // and a failed renewal is retried within the hour instead of after expiry.
  @Cron('15 * * * *', { timeZone: WATCH_TIMEZONE })
  async renewExpiringWatches() {
    // Blocked mailboxes are skipped until the user reconnects them, so an
    // invalid refresh token isn't retried every hour forever.
    const accounts = await this.prisma.gmailAccount.findMany({
      where: { needsReconnect: false },
    });
    const soon = new Date(Date.now() + RENEW_WINDOW_MS);
    const expiring = accounts.filter(
      (a) => a.watchExpiration.getTime() <= soon.getTime(),
    );
    const expiringIds = new Set(expiring.map((a) => a.id));

    let renewed = 0;
    for (const account of expiring) {
      try {
        const expiration = await this.registerWatch(account.refreshToken);
        if (expiration) {
          await this.prisma.gmailAccount.update({
            where: { id: account.id },
            data: {
              watchExpiration: expiration,
              lastError: null,
              lastErrorAt: null,
            },
          });
          renewed++;
        }
      } catch (err) {
        const info = await recordGmailFailure(this.prisma, account.id, err);
        this.logger.warn(
          `Renew watch failed for ${account.email}: ${info.message}`,
        );
      }
    }

    // Also verify the refresh token of accounts whose watch is still valid.
    // Otherwise a revoked token would keep showing "Active" until the watch
    // expires (up to ~2 days before renewal). One lightweight getProfile per
    // mailbox per hour detects invalid_grant promptly and blocks the mailbox.
    let blocked = 0;
    for (const account of accounts) {
      if (expiringIds.has(account.id)) continue;
      try {
        const gmail = this.auth.getGmailClient(account.refreshToken);
        await gmail.users.getProfile({ userId: 'me' });
        await markGmailHealthy(this.prisma, account);
      } catch (err) {
        const info = await recordGmailFailure(this.prisma, account.id, err);
        if (info.isAuthError) blocked++;
        this.logger.warn(
          `Health check failed for ${account.email}: ${info.message}`,
        );
      }
    }

    if (renewed > 0 || expiring.length > 0 || blocked > 0) {
      this.logger.log(
        `Mailbox health: ${renewed}/${expiring.length} expiring watches renewed, ${blocked} blocked`,
      );
    }
    return {
      checked: accounts.length,
      expiringSoon: expiring.length,
      renewed,
      blocked,
    };
  }
}
