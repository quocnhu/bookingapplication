import { BadRequestException, Injectable } from '@nestjs/common';
import { AuthProvider, DriverType, GuideType, RoleType } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { PrismaService } from '@/prisma/prisma.service';
import { UsersService } from './users.service';
import type { CreateUserDto, UpdateUserDto } from './dto/user.dto';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface';

export type UserImportMode = 'create' | 'upsert';

export interface UserImportError {
  row: number;
  message: string;
}

export interface UserImportResult {
  rows: number;
  usersCreated: number;
  usersUpdated: number;
  usersSkipped: number;
  errors: UserImportError[];
}

const HEADER_ALIASES = {
  email: ['email', 'user_email'],
  name: ['name', 'full_name'],
  role: ['role', 'user_role'],
  password: ['password', 'temporary_password'],
  providerName: ['provider_name', 'provider', 'transportation_provider'],
  hotelName: ['hotel_name', 'hotel'],
  isActive: ['is_active', 'active'],
  guideType: ['guide_type'],
  languages: ['languages', 'guide_languages'],
  driverLicense: ['driver_license', 'license_number'],
  driverType: ['driver_type'],
  hotelCommissionPercent: ['hotel_commission_percent', 'commission_percent'],
  storageQuotaMb: ['storage_quota_mb', 'storage_quota'],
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

const parseBoolean = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined || value === '') return fallback;
  if (/^(1|true|yes|y)$/i.test(value)) return true;
  if (/^(0|false|no|n)$/i.test(value)) return false;
  return fallback;
};

const parseNumber = (value?: string): number | undefined => {
  if (value === undefined || value === '') return undefined;
  const number = Number(value.replace(/[^\d.-]/g, ''));
  return Number.isFinite(number) ? number : undefined;
};

const normalizeRole = (value?: string): RoleType => {
  const raw = (value ?? 'OFFICE')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  const aliases: Record<string, RoleType> = {
    ADMIN: RoleType.ADMIN,
    OFFICE: RoleType.OFFICE,
    TRAVEL_AGENT: RoleType.OFFICE,
    AGENT: RoleType.OFFICE,
    TOUR_GUIDE: RoleType.TOUR_GUIDE,
    GUIDE: RoleType.TOUR_GUIDE,
    DRIVER: RoleType.DRIVER,
    TRANSPORT_PROVIDER: RoleType.TRANSPORT_PROVIDER,
    PROVIDER: RoleType.TRANSPORT_PROVIDER,
    HOTEL: RoleType.HOTEL,
    TOURIST: RoleType.TOURIST,
    CUSTOMER: RoleType.TOURIST,
  };
  return aliases[raw] ?? (() => {
    throw new BadRequestException(`Invalid role "${value}"`);
  })();
};

const normalizeGuideType = (value?: string): GuideType | undefined => {
  if (!value) return undefined;
  const raw = value.trim().toUpperCase();
  if (raw === 'OFFICIAL' || raw === 'COMPANY') return GuideType.OFFICIAL;
  if (raw === 'FREELANCE') return GuideType.FREELANCE;
  throw new BadRequestException(`Invalid guide_type "${value}"`);
};

const normalizeDriverType = (value?: string): DriverType | undefined => {
  if (!value) return undefined;
  const raw = value.trim().toUpperCase();
  if (raw === 'COMPANY') return DriverType.COMPANY;
  if (raw === 'FREELANCE') return DriverType.FREELANCE;
  throw new BadRequestException(`Invalid driver_type "${value}"`);
};

const splitList = (value?: string): string[] =>
  value
    ? value
        .split(/[|;]/)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

@Injectable()
export class UsersImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
  ) {}

  async importCsv(
    file: Express.Multer.File | undefined,
    mode: UserImportMode,
    actor: AuthenticatedUser,
  ): Promise<UserImportResult> {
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

    const result: UserImportResult = {
      rows: records.length,
      usersCreated: 0,
      usersUpdated: 0,
      usersSkipped: 0,
      errors: [],
    };

    for (let index = 0; index < records.length; index += 1) {
      const data = records[index];
      const row = index + 2;
      const emailRaw = pick(data, HEADER_ALIASES.email)?.toLowerCase();
      if (!emailRaw || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailRaw)) {
        result.errors.push({ row, message: 'A valid email is required' });
        continue;
      }
      try {
        await this.applyRow(data, row, emailRaw, mode, actor, result);
      } catch (error) {
        result.errors.push({ row, message: (error as Error).message });
      }
    }

    return result;
  }

  private async applyRow(
    data: CsvRow,
    row: number,
    email: string,
    mode: UserImportMode,
    actor: AuthenticatedUser,
    result: UserImportResult,
  ) {
    const role = normalizeRole(pick(data, HEADER_ALIASES.role));
    const name = pick(data, HEADER_ALIASES.name);
    const password = pick(data, HEADER_ALIASES.password);
    const providerName = pick(data, HEADER_ALIASES.providerName);
    const hotelName = pick(data, HEADER_ALIASES.hotelName);
    const isActive = parseBoolean(pick(data, HEADER_ALIASES.isActive), true);
    const guideType = normalizeGuideType(pick(data, HEADER_ALIASES.guideType));
    const languages = splitList(pick(data, HEADER_ALIASES.languages));
    const driverLicense = pick(data, HEADER_ALIASES.driverLicense);
    const driverType = normalizeDriverType(pick(data, HEADER_ALIASES.driverType));
    const hotelCommissionPercent = parseNumber(
      pick(data, HEADER_ALIASES.hotelCommissionPercent),
    );
    const storageQuotaMb = parseNumber(pick(data, HEADER_ALIASES.storageQuotaMb));

    let providerId: string | null = null;
    if (providerName) {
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
      providerId = providers[0].id;
    } else if (role === RoleType.TRANSPORT_PROVIDER) {
      throw new BadRequestException(
        'provider_name is required for TRANSPORT_PROVIDER accounts',
      );
    }

    let hotelId: string | null = null;
    if (hotelName) {
      const hotels = await this.prisma.hotel.findMany({
        where: { name: { equals: hotelName, mode: 'insensitive' } },
      });
      if (hotels.length === 0) {
        throw new BadRequestException(`Hotel "${hotelName}" was not found`);
      }
      if (hotels.length > 1) {
        throw new BadRequestException(`Hotel name "${hotelName}" is ambiguous`);
      }
      hotelId = hotels[0].id;
    } else if (role === RoleType.HOTEL) {
      throw new BadRequestException(
        'hotel_name is required for HOTEL accounts',
      );
    }

    if (password && password.length < 6) {
      throw new BadRequestException('Password must be at least 6 characters');
    }

    const guideProfile =
      role === RoleType.TOUR_GUIDE
        ? {
            ...(guideType ? { type: guideType } : {}),
            ...(languages.length ? { languages } : {}),
          }
        : undefined;
    const driverProfile =
      role === RoleType.DRIVER
        ? {
            ...(driverLicense ? { licenseNumber: driverLicense } : {}),
            ...(driverType ? { type: driverType } : {}),
          }
        : undefined;

    const existing = await this.prisma.user.findUnique({ where: { email } });

    if (existing) {
      if (existing.authProvider !== AuthProvider.LOCAL) {
        throw new BadRequestException(
          'This email uses a non-local login provider; import only local accounts',
        );
      }
      if (mode === 'create') {
        result.usersSkipped += 1;
        return;
      }

      const update: UpdateUserDto = {
        name,
        role,
        isActive,
        storageQuotaMb,
        providerId,
        hotelId,
        hotelCommissionPercent,
        guideProfile: role === RoleType.TOUR_GUIDE ? guideProfile : null,
        driverProfile: role === RoleType.DRIVER ? driverProfile : null,
      };
      await this.usersService.update(existing.id, update, {
        id: actor.id,
        role: actor.role,
      });
      if (password) {
        await this.usersService.updatePassword(
          existing.id,
          { password },
          { id: actor.id, role: actor.role },
        );
      }
      result.usersUpdated += 1;
      return;
    }

    if (!password) {
      throw new BadRequestException(
        'password is required when creating a new user',
      );
    }

    const create: CreateUserDto = {
      email,
      name,
      password,
      role,
      providerId,
      hotelId,
      hotelCommissionPercent,
      guideProfile: role === RoleType.TOUR_GUIDE ? guideProfile : undefined,
      driverProfile: role === RoleType.DRIVER ? driverProfile : undefined,
    };
    const user = await this.usersService.create(create);
    if (!isActive || storageQuotaMb !== undefined) {
      await this.usersService.update(
        user.id,
        { isActive, storageQuotaMb },
        { id: actor.id, role: actor.role },
      );
    }
    result.usersCreated += 1;
  }
}
