import { BadRequestException, Injectable } from '@nestjs/common';
import { TourType } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { PrismaService } from '@/prisma/prisma.service';
import { ToursService } from './tours.service';
import type { CreateTourDto, ItineraryItemDto, UpdateTourDto } from './dto/tour.dto';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface';

export type TourImportMode = 'create' | 'upsert';

export interface TourImportError {
  row: number;
  message: string;
}

export interface TourImportResult {
  rows: number;
  toursCreated: number;
  toursUpdated: number;
  toursSkipped: number;
  itineraryItems: number;
  errors: TourImportError[];
}

const HEADER_ALIASES = {
  code: ['tour_code', 'code'],
  name: ['tour_name', 'name', 'tour'],
  type: ['tour_type', 'type'],
  durationDays: ['duration_days', 'duration', 'days'],
  adultPrice: ['adult_price', 'price'],
  childPrice: ['child_price'],
  infantPrice: ['infant_price'],
  currency: ['currency'],
  requiresGuide: ['requires_guide'],
  thumbnailUrl: ['thumbnail_url', 'image_url', 'thumbnail'],
  departureLocation: ['departure_location', 'pickup_location'],
  transportation: ['transportation'],
  departureTimes: ['departure_times', 'times'],
  overview: ['tour_overview', 'overview'],
  highlights: ['highlights'],
  includedServices: ['included_services', 'included'],
  excludedServices: ['excluded_services', 'excluded'],
  childrenPolicy: ['children_policy'],
  regulations: ['regulations'],
  insurancePolicy: ['insurance_policy'],
  mapQuery: ['tour_map_query', 'map_query'],
  categories: ['category_names', 'categories', 'category'],
  privateDiscountPercent: ['private_discount_percent'],
  groupDiscountPercent: ['group_discount_percent'],
  promotionStartsAt: ['promotion_starts_at'],
  promotionEndsAt: ['promotion_ends_at'],
  dayNumber: ['day_number', 'day'],
  orderIndex: ['order_index', 'order'],
  itineraryTitle: ['itinerary_title', 'stop_title'],
  itineraryDescription: ['itinerary_description', 'stop_description', 'description'],
  timeSlot: ['time_slot', 'time'],
  location: ['location', 'stop_location'],
  itineraryImageUrl: ['itinerary_image_url', 'stop_image_url'],
  itineraryMapQuery: ['itinerary_map_query', 'stop_map_query'],
} as const;

type CsvRow = Record<string, string | undefined>;

const normalizeHeader = (header: string) =>
  header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

const pick = (row: CsvRow, keys: readonly string[]): string | undefined => {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return undefined;
};

const parseNumber = (value?: string): number | undefined => {
  if (value === undefined || value === '') return undefined;
  const number = Number(value.replace(/[^\d.-]/g, ''));
  return Number.isFinite(number) ? number : undefined;
};

const parseInteger = (value?: string): number | undefined => {
  const number = parseNumber(value);
  return number === undefined ? undefined : Math.trunc(number);
};

const parseBoolean = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined || value === '') return fallback;
  if (/^(1|true|yes|y)$/i.test(value)) return true;
  if (/^(0|false|no|n)$/i.test(value)) return false;
  return fallback;
};

const parseDate = (value?: string): string | undefined => {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

const splitList = (value?: string): string[] =>
  value
    ? value
        .split(/[|;]/)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

const slugify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'category';

@Injectable()
export class ToursImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly toursService: ToursService,
  ) {}

  async importCsv(
    file: Express.Multer.File | undefined,
    mode: TourImportMode,
    user: AuthenticatedUser,
  ): Promise<TourImportResult> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('No CSV file uploaded');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('CSV file is larger than 5 MB');
    }

    let records: CsvRow[];
    try {
      records = parse(file.buffer, {
        columns: (header: string[]) => header.map(normalizeHeader),
        skip_empty_lines: true,
        trim: true,
        bom: true,
        relax_column_count: true,
      }) as CsvRow[];
    } catch (error) {
      throw new BadRequestException(
        `Could not parse CSV: ${(error as Error).message}`,
      );
    }

    if (!records.length) {
      throw new BadRequestException('The CSV file has no data rows');
    }

    const groups = new Map<
      string,
      { rows: Array<{ row: number; data: CsvRow }> }
    >();
    const errors: TourImportError[] = [];

    records.forEach((data, index) => {
      const rowNumber = index + 2; // header is row 1
      const code = pick(data, HEADER_ALIASES.code);
      const name = pick(data, HEADER_ALIASES.name);
      const key = code || name;
      if (!key) {
        errors.push({
          row: rowNumber,
          message: 'tour_code or tour_name is required',
        });
        return;
      }
      const groupKey = `${code ? 'code' : 'name'}:${key}`;
      const group = groups.get(groupKey) ?? { rows: [] };
      group.rows.push({ row: rowNumber, data });
      groups.set(groupKey, group);
    });

    const result: TourImportResult = {
      rows: records.length,
      toursCreated: 0,
      toursUpdated: 0,
      toursSkipped: 0,
      itineraryItems: 0,
      errors,
    };

    for (const group of groups.values()) {
      const firstRow = group.rows[0].row;
      try {
        const first = (key: keyof typeof HEADER_ALIASES) =>
          group.rows
            .map(({ data }) => pick(data, HEADER_ALIASES[key]))
            .find((value) => value !== undefined);

        const code = first('code');
        const name = first('name');
        if (!name) {
          throw new BadRequestException('tour_name is required');
        }

        const typeRawValue = first('type');
        let parsedType: TourType | undefined;
        if (typeRawValue) {
          const typeRaw = typeRawValue
            .toUpperCase()
            .replace(/[\s-]+/g, '_');
          if (typeRaw === 'PRIVATE_TOUR' || typeRaw === 'PRIVATE') {
            parsedType = TourType.PRIVATE_TOUR;
          } else if (typeRaw === 'GROUP_TOUR' || typeRaw === 'GROUP') {
            parsedType = TourType.GROUP_TOUR;
          } else {
            throw new BadRequestException(
              `Invalid type "${typeRawValue}"; use PRIVATE_TOUR or GROUP_TOUR`,
            );
          }
        }

        const byCode = code
          ? await this.prisma.tour.findUnique({ where: { code } })
          : null;
        const byName = await this.prisma.tour.findUnique({
          where: { name },
        });
        if (byCode && byName && byCode.id !== byName.id) {
          throw new BadRequestException(
            'tour_code and tour_name belong to different tours',
          );
        }
        const existing = byCode ?? byName;

        if (existing && mode === 'create') {
          result.toursSkipped += 1;
          continue;
        }

        const categories = await this.resolveCategories(
          splitList(first('categories')),
        );
        const departureTimesRaw = first('departureTimes');

        const tourData: Record<string, unknown> = {
          name,
          type: parsedType ?? (existing ? undefined : TourType.GROUP_TOUR),
          code,
          durationDays: parseInteger(first('durationDays')),
          adultPrice: parseNumber(first('adultPrice')),
          childPrice: parseNumber(first('childPrice')),
          infantPrice: parseNumber(first('infantPrice')),
          currency: first('currency'),
          requiresGuide:
            first('requiresGuide') === undefined
              ? undefined
              : parseBoolean(first('requiresGuide'), true),
          thumbnailUrl: first('thumbnailUrl'),
          departureLocation: first('departureLocation'),
          transportation: first('transportation'),
          departureTimes: departureTimesRaw
            ? splitList(departureTimesRaw)
            : undefined,
          overview: first('overview'),
          highlights: first('highlights'),
          includedServices: first('includedServices'),
          excludedServices: first('excludedServices'),
          childrenPolicy: first('childrenPolicy'),
          regulations: first('regulations'),
          insurancePolicy: first('insurancePolicy'),
          mapQuery: first('mapQuery'),
          privateDiscountPercent: parseInteger(
            first('privateDiscountPercent'),
          ),
          groupDiscountPercent: parseInteger(first('groupDiscountPercent')),
          promotionStartsAt: parseDate(first('promotionStartsAt')),
          promotionEndsAt: parseDate(first('promotionEndsAt')),
          categoryIds: categories.ids.length ? categories.ids : undefined,
          primaryCategoryId: categories.primaryId,
        };
        const cleanedData = Object.fromEntries(
          Object.entries(tourData).filter(([, value]) => value !== undefined),
        );

        const tour = existing
          ? await this.toursService.update(
              existing.id,
              cleanedData as unknown as UpdateTourDto,
            )
          : await this.toursService.create(
              cleanedData as unknown as CreateTourDto,
            );

        if (existing) {
          result.toursUpdated += 1;
        } else {
          result.toursCreated += 1;
        }

        const itineraryItems = this.buildItineraryItems(group.rows, errors);
        if (itineraryItems.length) {
          await this.toursService.updateItinerary(
            tour.id,
            { items: itineraryItems },
            user.id,
          );
          result.itineraryItems += itineraryItems.length;
        }
      } catch (error) {
        errors.push({
          row: firstRow,
          message: (error as Error).message,
        });
      }
    }

    return result;
  }

  private buildItineraryItems(
    rows: Array<{ row: number; data: CsvRow }>,
    errors: TourImportError[],
  ): ItineraryItemDto[] {
    const items: ItineraryItemDto[] = [];
    const orderByDay = new Map<number, number>();

    for (const { row, data } of rows) {
      const dayRaw = pick(data, HEADER_ALIASES.dayNumber);
      const title = pick(data, HEADER_ALIASES.itineraryTitle);
      if (dayRaw === undefined && !title) continue;

      const dayNumber = parseInteger(dayRaw) ?? 1;
      if (dayNumber < 1) {
        errors.push({ row, message: 'day_number must be 1 or greater' });
        continue;
      }
      if (!title) {
        errors.push({
          row,
          message: 'itinerary_title is required when day_number is set',
        });
        continue;
      }

      const explicitOrder = parseInteger(pick(data, HEADER_ALIASES.orderIndex));
      const orderIndex =
        explicitOrder ?? orderByDay.get(dayNumber) ?? 0;
      orderByDay.set(dayNumber, orderIndex + 1);

      items.push({
        dayNumber,
        orderIndex,
        title,
        description: pick(data, HEADER_ALIASES.itineraryDescription),
        timeSlot: pick(data, HEADER_ALIASES.timeSlot),
        location: pick(data, HEADER_ALIASES.location),
        imageUrl: pick(data, HEADER_ALIASES.itineraryImageUrl),
        mapQuery: pick(data, HEADER_ALIASES.itineraryMapQuery),
      });
    }
    return items;
  }

  private async resolveCategories(
    names: string[],
  ): Promise<{ ids: string[]; primaryId?: string }> {
    const ids: string[] = [];
    for (const name of names) {
      let category = await this.prisma.tourCategory.findFirst({
        where: {
          OR: [
            { name: { equals: name, mode: 'insensitive' } },
            { slug: { equals: name, mode: 'insensitive' } },
          ],
        },
      });
      if (!category) {
        const slug = await this.nextCategorySlug(name);
        const max = await this.prisma.tourCategory.aggregate({
          _max: { sortOrder: true },
        });
        category = await this.prisma.tourCategory.create({
          data: {
            name,
            slug,
            sortOrder: (max._max.sortOrder ?? 0) + 1,
          },
        });
      }
      ids.push(category.id);
    }
    return { ids, primaryId: ids[0] };
  }

  private async nextCategorySlug(name: string): Promise<string> {
    const base = slugify(name);
    let slug = base;
    let index = 2;
    while (await this.prisma.tourCategory.findUnique({ where: { slug } })) {
      slug = `${base}-${index++}`;
    }
    return slug;
  }
}
