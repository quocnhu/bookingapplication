import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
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
import { ReorderBannersDto, UpdateBannerDto } from './dto/banner.dto';

@Injectable()
export class BannersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(STORAGE) private readonly storage: FileStorage,
  ) {}

  /** Pictures shown on the public homepage — active ones, in display order. */
  listPublic() {
    return this.prisma.banner.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        imageUrl: true,
        title: true,
        sortOrder: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  /** Everything, including hidden pictures — admin dashboard only. */
  listAll() {
    return this.prisma.banner.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async upload(
    file: Express.Multer.File | undefined,
    title: string | undefined,
    changedBy: string,
  ) {
    if (!file?.buffer) throw new BadRequestException('No file uploaded');
    await validateFile(file.buffer, ALLOWED_IMAGE_TYPES, MAX_FILE_SIZE);

    let buffer: Buffer;
    try {
      buffer = await sharp(file.buffer, { failOn: 'none' })
        .rotate()
        .resize(2560, 1440, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 86 })
        .toBuffer();
    } catch {
      throw new BadRequestException(
        'Could not process the image. Please upload a valid picture.',
      );
    }

    const key = `banners/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.webp`;
    await this.storage.save(key, buffer, { contentType: 'image/webp' });

    const aggregate = await this.prisma.banner.aggregate({
      _max: { sortOrder: true },
    });
    const banner = await this.prisma.banner.create({
      data: {
        imageUrl: this.storage.url(key),
        storageKey: key,
        title: title?.trim() || null,
        sortOrder: (aggregate._max.sortOrder ?? -1) + 1,
      },
    });

    await this.auditService.log({
      entityType: 'Banner',
      entityId: banner.id,
      action: 'CREATE',
      afterData: { imageUrl: banner.imageUrl, title: banner.title },
      changedBy,
    });

    return banner;
  }

  async update(id: string, dto: UpdateBannerDto, changedBy: string) {
    const existing = await this.prisma.banner.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Banner not found');

    const banner = await this.prisma.banner.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title?.trim() || null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });

    await this.auditService.log({
      entityType: 'Banner',
      entityId: id,
      action: 'UPDATE',
      beforeData: existing,
      afterData: banner,
      changedBy,
    });

    return banner;
  }

  async reorder(dto: ReorderBannersDto) {
    const found = await this.prisma.banner.findMany({
      where: { id: { in: dto.ids } },
      select: { id: true },
    });
    if (found.length !== dto.ids.length) {
      throw new BadRequestException('One or more banners do not exist');
    }

    await this.prisma.$transaction(
      dto.ids.map((id, index) =>
        this.prisma.banner.update({
          where: { id },
          data: { sortOrder: index },
        }),
      ),
    );

    return this.listAll();
  }

  /**
   * Import pictures that exist in the `banners/` storage folder but have no
   * Banner row yet. Useful when files were copied into the uploads volume
   * directly instead of using the admin upload button.
   */
  async syncFolder(changedBy: string) {
    const files = await this.storage.list('banners');
    const imageFiles = files
      .filter((file) => /\.(webp|png|jpe?g|gif|avif)$/i.test(file.key))
      .sort((a, b) => a.key.localeCompare(b.key));
    const existing = await this.prisma.banner.findMany({
      select: { storageKey: true },
    });
    const existingKeys = new Set(existing.map((banner) => banner.storageKey));
    const missing = imageFiles.filter((file) => !existingKeys.has(file.key));

    if (missing.length === 0) {
      return { imported: 0, banners: await this.listAll() };
    }

    const aggregate = await this.prisma.banner.aggregate({
      _max: { sortOrder: true },
    });
    let sortOrder = (aggregate._max.sortOrder ?? -1) + 1;

    const created = await this.prisma.$transaction(
      missing.map((file) =>
        this.prisma.banner.create({
          data: {
            imageUrl: file.url,
            storageKey: file.key,
            title: null,
            sortOrder: sortOrder++,
            isActive: true,
          },
        }),
      ),
    );

    await this.auditService.log({
      entityType: 'Banner',
      entityId: 'folder-sync',
      action: 'SYNC_FOLDER',
      afterData: {
        imported: created.length,
        storageKeys: created.map((banner) => banner.storageKey),
      },
      changedBy,
    });

    return { imported: created.length, banners: await this.listAll() };
  }

  async remove(id: string, changedBy: string) {
    const banner = await this.prisma.banner.findUnique({ where: { id } });
    if (!banner) throw new NotFoundException('Banner not found');

    await this.prisma.banner.delete({ where: { id } });
    await this.storage.remove(banner.storageKey);

    await this.auditService.log({
      entityType: 'Banner',
      entityId: id,
      action: 'DELETE',
      beforeData: banner,
      changedBy,
    });

    return { ok: true };
  }
}
