import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit/audit.service';
import { UpdateCompanyProfileDto } from './dto/update-company-profile.dto';
import { STORAGE } from '@/storage';
import type { FileStorage } from '@/storage';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** Fallback square brand mark (served as a real PNG favicon, never SVG). */
const DEFAULT_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#22D3EE"/><stop offset="100%" stop-color="#3B82F6"/></linearGradient></defs>
  <rect width="64" height="64" rx="14" fill="#062A30"/>
  <circle cx="32" cy="32" r="19" fill="none" stroke="url(#g)" stroke-width="3.5"/>
  <path d="M41 23 L35.5 35.5 L23 41 L28.5 28.5 Z" fill="url(#g)"/>
</svg>`;

@Injectable()
export class CompanyProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(STORAGE) private readonly storage: FileStorage,
  ) {}

  /** Get the company profile — singleton table, returns null if not configured yet. */
  async getProfile() {
    return this.prisma.companyProfile.findFirst();
  }

  /** Upsert the singleton: the first row if one exists, otherwise create a new one. */
  async updateProfile(dto: UpdateCompanyProfileDto, actor: AuthenticatedUser) {
    const existing = await this.prisma.companyProfile.findFirst();

    const profile = existing
      ? await this.prisma.companyProfile.update({
          where: { id: existing.id },
          data: dto,
        })
      : await this.prisma.companyProfile.create({
          data: dto,
        });

    await this.auditService.log({
      entityType: 'CompanyProfile',
      entityId: profile.id,
      action: 'UPDATE',
      beforeData: existing ?? undefined,
      afterData: profile,
      changedBy: actor.id,
    });

    return profile;
  }

  async updateLogo(file: Express.Multer.File | undefined, actor: AuthenticatedUser) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('No file uploaded');
    }
    if (file.size > MAX_LOGO_BYTES) {
      throw new BadRequestException('The PNG icon must be 2 MB or smaller');
    }
    if (
      file.mimetype !== 'image/png' ||
      !PNG_SIGNATURE.every((byte, index) => file.buffer[index] === byte)
    ) {
      throw new BadRequestException('Only PNG files are allowed');
    }

    const existing = await this.prisma.companyProfile.findFirst();
    if (!existing) {
      throw new BadRequestException(
        'Save the company profile first, then upload the icon.',
      );
    }

    const key = `company/logo-${Date.now()}.png`;
    const saved = await this.storage.save(key, file.buffer, {
      contentType: 'image/png',
    });
    const profile = await this.prisma.companyProfile.update({
      where: { id: existing.id },
      data: { logoUrl: saved.url },
    });

    await this.auditService.log({
      entityType: 'CompanyProfile',
      entityId: profile.id,
      action: 'UPDATE_LOGO',
      beforeData: { logoUrl: existing.logoUrl },
      afterData: {
        logoUrl: profile.logoUrl,
        fileName: file.originalname,
        size: file.size,
      },
      changedBy: actor.id,
    });

    return { logoUrl: profile.logoUrl };
  }

  private async readLogoBuffer(logoUrl: string): Promise<Buffer | null> {
    const marker = '/uploads/';
    const markerIndex = logoUrl.indexOf(marker);
    if (markerIndex >= 0) {
      const rawKey = logoUrl
        .slice(markerIndex + marker.length)
        .split('?')[0]
        .split('#')[0];
      try {
        const file = await this.storage.read(decodeURIComponent(rawKey));
        if (file?.buffer?.length) return file.buffer;
      } catch {
        // fall through to URL fetch / fallback icon
      }
    }
    if (/^https?:\/\//i.test(logoUrl)) {
      try {
        const res = await fetch(logoUrl);
        if (res.ok) return Buffer.from(await res.arrayBuffer());
      } catch {
        // fall through to fallback icon
      }
    }
    return null;
  }

  /**
   * Square PNG site icon/favicon (e.g. 192×192 for Google Search).
   * Google ignores non-square favicons, so the wide company wordmark is
   * fitted into a square transparent canvas instead of served directly.
   */
  async getIconPng(sizeInput?: string | number): Promise<Buffer> {
    const allowed = new Set([48, 96, 144, 192, 512]);
    const parsed = Number(sizeInput ?? 192);
    const size = allowed.has(parsed) ? parsed : 192;
    const profile = await this.getProfile();
    const logoUrl = profile?.logoUrl?.trim() || '';
    const source =
      (logoUrl ? await this.readLogoBuffer(logoUrl) : null) ??
      Buffer.from(DEFAULT_ICON_SVG);
    return sharp(source, { density: 300 })
      .resize(size, size, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();
  }
}