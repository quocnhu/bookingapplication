import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const ABOUT_SLIDE_KINDS = ['image', 'certificate'] as const;

export class AboutPageDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string;

  @IsOptional()
  @IsString()
  intro?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  bannerUrl?: string;
}

export class AboutSlideDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsIn(ABOUT_SLIDE_KINDS)
  kind: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  caption?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AboutModuleDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  icon?: string;

  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAboutDto {
  @ValidateNested()
  @Type(() => AboutPageDto)
  page: AboutPageDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AboutSlideDto)
  slides: AboutSlideDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AboutModuleDto)
  modules: AboutModuleDto[];
}
