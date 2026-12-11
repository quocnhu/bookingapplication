import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit/audit.service';
import { STORAGE } from '@/storage';
import type { FileStorage } from '@/storage';
import {
  ALLOWED_IMAGE_TYPES,
  MAX_FILE_SIZE,
  validateFile,
} from '@/common/utils/file-validation.util';
import { UpdateAboutDto } from './dto/about.dto';

@Injectable()
export class AboutService {
  private readonly logger = new Logger(AboutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(STORAGE) private readonly storage: FileStorage,
  ) {}

  private mediaKey(url?: string | null): string | null {
    if (!url) return null;
    try {
      const parsed = new URL(url, 'http://local');
      const marker = '/uploads/';
      const index = parsed.pathname.indexOf(marker);
      if (index < 0) return null;
      const key = decodeURIComponent(
        parsed.pathname.slice(index + marker.length),
      );
      return key.startsWith('about/') ? key : null;
    } catch {
      return null;
    }
  }

  private async removeOrphanMedia(after: {
    page: { bannerUrl: string | null } | null;
    slides: { url: string | null }[];
  }) {
    const referenced = new Set(
      [after.page?.bannerUrl, ...after.slides.map((slide) => slide.url)]
        .map((url) => this.mediaKey(url))
        .filter((key): key is string => Boolean(key)),
    );
    const files = await this.storage.list('about');
    for (const file of files) {
      if (referenced.has(file.key)) continue;
      try {
        await this.storage.remove(file.key);
      } catch (error) {
        this.logger.warn(
          `Could not remove unused about media ${file.key}: ${(error as Error).message}`,
        );
      }
    }
  }

  private async load(activeOnly: boolean) {
    const [page, slides, modules] = await Promise.all([
      this.prisma.aboutPage.findUnique({ where: { id: 'default' } }),
      this.prisma.aboutSlide.findMany({
        where: activeOnly ? { isActive: true } : undefined,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.aboutModule.findMany({
        where: activeOnly ? { isActive: true } : undefined,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);
    return { page, slides, modules };
  }

  /** Public /about page content. */
  getPublic() {
    return this.load(true);
  }

  /** Admin editor — includes hidden slides/modules. */
  getAll() {
    return this.load(false);
  }

  async update(dto: UpdateAboutDto, changedBy: string) {
    const before = await this.getAll();

    const slides = dto.slides.map((slide, index) => ({
      kind: slide.kind,
      url: slide.url?.trim() || null,
      title: slide.title?.trim() || null,
      caption: slide.caption?.trim() || null,
      sortOrder: slide.sortOrder ?? (index + 1) * 10,
      isActive: slide.isActive ?? true,
    }));

    const modules = dto.modules.map((module, index) => ({
      icon: module.icon?.trim() || null,
      title: module.title.trim(),
      body: module.body || null,
      sortOrder: module.sortOrder ?? (index + 1) * 10,
      isActive: module.isActive ?? true,
    }));

    await this.prisma.$transaction(async (tx) => {
      await tx.aboutPage.upsert({
        where: { id: 'default' },
        update: {
          tagline: dto.page.tagline?.trim() || null,
          intro: dto.page.intro || null,
          bannerUrl: dto.page.bannerUrl?.trim() || null,
        },
        create: {
          id: 'default',
          tagline: dto.page.tagline?.trim() || null,
          intro: dto.page.intro || null,
          bannerUrl: dto.page.bannerUrl?.trim() || null,
        },
      });

      await tx.aboutSlide.deleteMany();
      if (slides.length) {
        await tx.aboutSlide.createMany({ data: slides });
      }

      await tx.aboutModule.deleteMany();
      if (modules.length) {
        await tx.aboutModule.createMany({ data: modules });
      }
    });

    const after = await this.getAll();
    await this.removeOrphanMedia(after);
    await this.auditService.log({
      entityType: 'AboutPage',
      entityId: 'default',
      action: 'UPDATE',
      beforeData: before,
      afterData: after,
      changedBy,
    });

    return after;
  }

  async uploadImage(file: Express.Multer.File | undefined) {
    if (!file?.buffer) throw new BadRequestException('No file uploaded');
    await validateFile(file.buffer, ALLOWED_IMAGE_TYPES, MAX_FILE_SIZE);

    let buffer: Buffer;
    try {
      buffer = await sharp(file.buffer, { failOn: 'none' })
        .rotate()
        .resize(2400, 1800, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 86 })
        .toBuffer();
    } catch {
      throw new BadRequestException(
        'Could not process the image. Please upload a valid picture.',
      );
    }

    const key = `about/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.webp`;
    await this.storage.save(key, buffer, { contentType: 'image/webp' });
    return { url: this.storage.url(key), storageKey: key };
  }
}
