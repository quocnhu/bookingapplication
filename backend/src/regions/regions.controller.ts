import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { RegionsService } from './regions.service';
import {
  CreateRegionDto,
  SetRegionToursDto,
  UpdateRegionDto,
} from './dto/region.dto';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface';

@Controller('regions')
export class RegionsController {
  constructor(private readonly regionsService: RegionsService) {}

  @Get()
  findAll() {
    return this.regionsService.findAll();
  }

  @Post()
  @Permissions('region.manage')
  create(
    @Body() dto: CreateRegionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.regionsService.create(dto, actor?.id ?? null);
  }

  @Put(':id')
  @Permissions('region.manage')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateRegionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.regionsService.update(id, dto, actor?.id ?? null);
  }

  @Put(':id/tours')
  @Permissions('region.manage')
  setTours(
    @Param('id') id: string,
    @Body() dto: SetRegionToursDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.regionsService.setTours(id, dto.tourIds, actor?.id ?? null);
  }

  @Delete(':id')
  @Permissions('region.manage')
  remove(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.regionsService.remove(id, actor?.id ?? null);
  }
}
