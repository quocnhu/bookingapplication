import { BadRequestException, Injectable } from '@nestjs/common';
import { RoleType } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { PrismaService } from '@/prisma/prisma.service';
import { RoutePricesService } from './route-prices.service';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface';

export type RoutePriceImportMode = 'create' | 'upsert';

export interface RoutePriceImportError {
  row: number;
  message: string;
}

export interface RoutePriceImportResult {
  rows: number;
  pricesCreated: number;
  pricesUpdated: number;
  pricesSkipped: number;
  errors: RoutePriceImportError[];
}

const HEADER_ALIASES = {
  tourCode: ['tour_code', 'code'],
  tourName: ['tour_name', 'tour'],
  providerName: ['provider_name', 'provider'],
  providerEmail: ['provider_email', 'provider_user_email'],
  vehiclePlate: ['vehicle_plate', 'plate_number', 'plate'],
  vehicleCapacity: ['vehicle_capacity', 'seats', 'capacity'],
  price: ['price', 'amount'],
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

@Injectable()
export class RoutePricesImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly routePricesService: RoutePricesService,
  ) {}

  async importCsv(
    file: Express.Multer.File | undefined,
    mode: RoutePriceImportMode,
    actor: AuthenticatedUser,
  ): Promise<RoutePriceImportResult> {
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

    const result: RoutePriceImportResult = {
      rows: records.length,
      pricesCreated: 0,
      pricesUpdated: 0,
      pricesSkipped: 0,
      errors: [],
    };

    for (let index = 0; index < records.length; index += 1) {
      const row = index + 2;
      try {
        await this.applyRow(records[index], mode, actor, result);
      } catch (error) {
        result.errors.push({ row, message: (error as Error).message });
      }
    }

    return result;
  }

  private async applyRow(
    data: CsvRow,
    mode: RoutePriceImportMode,
    actor: AuthenticatedUser,
    result: RoutePriceImportResult,
  ) {
    const tourCode = pick(data, HEADER_ALIASES.tourCode);
    const tourName = pick(data, HEADER_ALIASES.tourName);
    const providerName = pick(data, HEADER_ALIASES.providerName);
    const providerEmail = pick(data, HEADER_ALIASES.providerEmail)?.toLowerCase();
    const vehiclePlate = pick(data, HEADER_ALIASES.vehiclePlate);
    const vehicleCapacity = parseNumber(
      pick(data, HEADER_ALIASES.vehicleCapacity),
    );
    const price = parseNumber(pick(data, HEADER_ALIASES.price));

    if (price === undefined || price < 0) {
      throw new BadRequestException('price is required and must be 0 or greater');
    }

    let tour = tourCode
      ? await this.prisma.tour.findUnique({ where: { code: tourCode } })
      : null;
    if (!tour && tourName) {
      tour = await this.prisma.tour.findFirst({
        where: { name: { equals: tourName, mode: 'insensitive' } },
      });
    }
    if (!tour) {
      throw new BadRequestException(
        'Tour was not found (use tour_code or tour_name)',
      );
    }

    let provider;
    if (actor.role === RoleType.TRANSPORT_PROVIDER) {
      if (!actor.providerId) {
        throw new BadRequestException(
          'Your account is not linked to a transportation provider',
        );
      }
      provider = await this.prisma.transportationProvider.findUnique({
        where: { id: actor.providerId },
      });
      if (!provider) {
        throw new BadRequestException('Transportation provider was not found');
      }
      if (providerName || providerEmail) {
        throw new BadRequestException(
          'Provider users can only import prices for their own provider',
        );
      }
    } else if (providerEmail) {
      const user = await this.prisma.user.findFirst({
        where: { email: providerEmail },
        include: { provider: true },
      });
      if (!user?.provider) {
        throw new BadRequestException(
          `No transportation provider is linked to ${providerEmail}`,
        );
      }
      provider = user.provider;
    } else if (providerName) {
      const providers = await this.prisma.transportationProvider.findMany({
        where: { name: { equals: providerName, mode: 'insensitive' } },
      });
      if (providers.length === 0) {
        throw new BadRequestException(
          `Provider "${providerName}" was not found`,
        );
      }
      if (providers.length > 1) {
        throw new BadRequestException(
          `Provider name "${providerName}" is ambiguous`,
        );
      }
      provider = providers[0];
    } else {
      throw new BadRequestException(
        'provider_name or provider_email is required',
      );
    }

    let vehicle: any = null;
    if (vehiclePlate) {
      const vehicles = await this.prisma.vehicle.findMany({
        where: {
          providerId: provider.id,
          plateNumber: { equals: vehiclePlate, mode: 'insensitive' },
        },
      });
      if (vehicles.length === 0) {
        throw new BadRequestException(
          `Vehicle "${vehiclePlate}" was not found for ${provider.name}`,
        );
      }
      if (vehicles.length > 1) {
        throw new BadRequestException(
          `Plate "${vehiclePlate}" matches multiple vehicles`,
        );
      }
      vehicle = vehicles[0];
    } else if (vehicleCapacity !== undefined) {
      const vehicles = await this.prisma.vehicle.findMany({
        where: { providerId: provider.id, capacity: vehicleCapacity },
      });
      if (vehicles.length === 0) {
        throw new BadRequestException(
          `${provider.name} has no ${vehicleCapacity}-seat vehicle`,
        );
      }
      if (vehicles.length > 1) {
        throw new BadRequestException(
          `${provider.name} has multiple ${vehicleCapacity}-seat vehicles; use vehicle_plate`,
        );
      }
      vehicle = vehicles[0];
    } else {
      throw new BadRequestException(
        'vehicle_plate or vehicle_capacity is required',
      );
    }

    const existing = await this.prisma.routePrice.findUnique({
      where: {
        tourId_providerId_vehicleId: {
          tourId: tour.id,
          providerId: provider.id,
          vehicleId: vehicle.id,
        },
      },
    });

    if (existing) {
      if (mode === 'create') {
        result.pricesSkipped += 1;
        return;
      }
      await this.routePricesService.update(actor, existing.id, { price });
      result.pricesUpdated += 1;
      return;
    }

    await this.routePricesService.create(actor, {
      tourId: tour.id,
      providerId: provider.id,
      vehicleId: vehicle.id,
      price,
    });
    result.pricesCreated += 1;
  }
}
