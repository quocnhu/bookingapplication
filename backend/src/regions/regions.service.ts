import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit/audit.service';
import {
  CreateRegionDto,
  UpdateRegionDto,
} from './dto/region.dto';
import { assignmentDeparturePeriod } from '@/common/utils/departure-time.util';

@Injectable()
export class RegionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private readonly include = {
    tours: {
      select: { id: true, code: true, name: true, type: true },
      orderBy: { name: 'asc' as const },
    },
    _count: { select: { users: true } },
  };

  findAll() {
    return this.prisma.region.findMany({
      include: this.include,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async findOne(id: string) {
    const region = await this.prisma.region.findUnique({
      where: { id },
      include: this.include,
    });
    if (!region) throw new NotFoundException('Region not found');
    return region;
  }

  private async assertNameFree(name: string, excludeId?: string) {
    const existing = await this.prisma.region.findUnique({ where: { name } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException(`Region "${name}" already exists`);
    }
  }

  /** A tour can only belong to one region — reject tours owned elsewhere. */
  private async assertToursNotInOtherRegion(tourIds: string[], regionId: string | null) {
    const tours = await this.prisma.tour.findMany({
      where: { id: { in: tourIds } },
      select: { id: true, name: true, regionId: true, region: { select: { name: true } } },
    });
    const found = new Set(tours.map((t) => t.id));
    const missing = tourIds.filter((id) => !found.has(id));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Tour(s) not found: ${missing.join(', ')}`,
      );
    }
    const conflicts = tours.filter(
      (t) => t.regionId && t.regionId !== regionId,
    );
    if (conflicts.length > 0) {
      throw new ConflictException(
        `A tour can only belong to one region. Already assigned elsewhere: ${conflicts
          .map((t) => `${t.name} (${t.region?.name ?? 'another region'})`)
          .join(', ')}`,
      );
    }
  }

  async create(dto: CreateRegionDto, actorId?: string | null) {
    await this.assertNameFree(dto.name);
    const { tourIds, ...rest } = dto;
    const uniqueTours = [...new Set(tourIds ?? [])];
    if (uniqueTours.length > 0) {
      await this.assertToursNotInOtherRegion(uniqueTours, null);
    }
    const region = await this.prisma.region.create({
      data: {
        ...rest,
        tours: uniqueTours.length
          ? { connect: uniqueTours.map((id) => ({ id })) }
          : undefined,
      },
    });
    await this.auditService.log({
      entityType: 'Region',
      entityId: region.id,
      action: 'CREATE',
      afterData: { ...region, tourIds: uniqueTours },
      changedBy: actorId ?? null,
    });
    return this.findOne(region.id);
  }

  async update(id: string, dto: UpdateRegionDto, actorId?: string | null) {
    const before = await this.findOne(id);
    if (dto.name !== undefined) {
      await this.assertNameFree(dto.name, id);
    }
    const region = await this.prisma.region.update({
      where: { id },
      data: { ...dto },
    });
    await this.auditService.log({
      entityType: 'Region',
      entityId: id,
      action: 'UPDATE',
      beforeData: before,
      afterData: region,
      changedBy: actorId ?? null,
    });
    return this.findOne(id);
  }

  async remove(id: string, actorId?: string | null) {
    const before = await this.findOne(id);
    await this.prisma.region.delete({ where: { id } });
    // Tours fall back to the General board via ON DELETE SET NULL. Also turn
    // their existing regional buses/bookings into normal Group Bus rows so
    // auto-assignment and the board behave exactly like before the region.
    const tourNames = before.tours.map((tour) => tour.name);
    const merged = await this.mergeToursToGeneral(tourNames, actorId);
    await this.auditService.log({
      entityType: 'Region',
      entityId: id,
      action: 'DELETE',
      beforeData: { ...before, mergedBuses: merged.merged },
      changedBy: actorId ?? null,
    });
    return { message: 'Region deleted', ...merged };
  }

  /**
   * Convert REGIONAL buses (and their bookings) for the given tours back into
   * normal PENDING Group Buses, so removing a region/tour from a region simply
   * merges everything into the General board and normal auto-assign resumes.
   */
  async mergeToursToGeneral(tourNames: string[], actorId?: string | null) {
    const names = [...new Set(tourNames.filter(Boolean))];
    if (names.length === 0) return { merged: 0 };
    const assignments = await this.prisma.assignment.findMany({
      where: {
        status: 'REGIONAL',
        tourName: { in: names },
      },
      include: {
        bookings: {
          select: { id: true, status: true, departureTime: true },
        },
      },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    if (assignments.length === 0) return { merged: 0 };

    const dayKey = (date: Date) => {
      const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
      return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
    };

    // Continue Group Bus numbering per HCM day + departure period (morning /
    // afternoon) from existing normal buses.
    const existingGroup = await this.prisma.assignment.findMany({
      where: { code: { startsWith: 'Group Bus -' } },
      select: {
        code: true,
        startDate: true,
        bookings: { select: { departureTime: true } },
      },
    });
    const maxByKey = new Map<string, number>();
    const periodKey = (date: Date, period: string) =>
      `${dayKey(date)}|${period}`;
    for (const row of existingGroup) {
      const match = /^Group Bus\s*-\s*(\d+)/i.exec(row.code ?? '');
      const num = match ? Number(match[1]) : 0;
      const key = periodKey(
        row.startDate,
        assignmentDeparturePeriod(row.bookings),
      );
      if (num > (maxByKey.get(key) ?? 0)) maxByKey.set(key, num);
    }

    const writes: any[] = [];
    for (const assignment of assignments) {
      const key = periodKey(
        assignment.startDate,
        assignmentDeparturePeriod(assignment.bookings),
      );
      const next = (maxByKey.get(key) ?? 0) + 1;
      maxByKey.set(key, next);
      writes.push(
        this.prisma.assignment.update({
          where: { id: assignment.id },
          data: { status: 'PENDING', code: `Group Bus - ${next}` },
        }),
      );
      const bookingIds = assignment.bookings
        .filter((booking) => booking.status !== 'CANCELED')
        .map((booking) => booking.id);
      if (bookingIds.length > 0) {
        writes.push(
          this.prisma.booking.updateMany({
            where: { id: { in: bookingIds } },
            data: { status: 'ASSIGNED', regionalBooking: false },
          }),
        );
      }
    }
    await this.prisma.$transaction(writes);

    await this.auditService.log({
      entityType: 'Assignment',
      entityId: assignments[0].id,
      action: 'REGIONAL_MERGE_TO_GENERAL',
      afterData: {
        tours: names,
        assignmentIds: assignments.map((assignment) => assignment.id),
      },
      changedBy: actorId ?? null,
    });
    return { merged: assignments.length };
  }

  /**
   * Set the tours handled in this region. Tours removed from the list return
   * to the General board. Tours owned by another region are rejected with a
   * clear conflict so a tour can never be duplicated across tables.
   */
  async setTours(id: string, tourIds: string[], actorId?: string | null) {
    const before = await this.findOne(id);
    const uniqueTours = [...new Set(tourIds)];
    if (uniqueTours.length > 0) {
      await this.assertToursNotInOtherRegion(uniqueTours, id);
    }
    await this.prisma.$transaction([
      this.prisma.tour.updateMany({
        where: { regionId: id, id: { notIn: uniqueTours } },
        data: { regionId: null },
      }),
      this.prisma.tour.updateMany({
        where: { id: { in: uniqueTours } },
        data: { regionId: id },
      }),
    ]);
    const removedTours = before.tours
      .filter((tour) => !uniqueTours.includes(tour.id))
      .map((tour) => tour.name);
    const merged = await this.mergeToursToGeneral(removedTours, actorId);
    await this.auditService.log({
      entityType: 'Region',
      entityId: id,
      action: 'SET_TOURS',
      beforeData: { tourIds: before.tours.map((t) => t.id) },
      afterData: { tourIds: uniqueTours, mergedBuses: merged.merged },
      changedBy: actorId ?? null,
    });
    return this.findOne(id);
  }
}
