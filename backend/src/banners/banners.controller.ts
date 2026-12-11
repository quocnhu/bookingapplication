import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { BannersService } from './banners.service';
import { ReorderBannersDto, UpdateBannerDto } from './dto/banner.dto';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Public } from '@/common/decorators/public.decorator';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface';

@Controller('banners')
export class BannersController {
  constructor(private readonly bannersService: BannersService) {}

  /** Public homepage slideshow — only active pictures, in display order. */
  @Public()
  @Get()
  listPublic() {
    return this.bannersService.listPublic();
  }

  /** Admin: every picture, including hidden ones. */
  @Get('all')
  @Permissions('banner.manage')
  listAll() {
    return this.bannersService.listAll();
  }

  /** Import pictures already present in the storage folder. */
  @Post('sync-folder')
  @Permissions('banner.manage')
  syncFolder(@CurrentUser() user: AuthenticatedUser) {
    return this.bannersService.syncFolder(user.id);
  }

  @Post()
  @Permissions('banner.manage')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('title') title: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.bannersService.upload(file, title, user.id);
  }

  @Put('reorder')
  @Permissions('banner.manage')
  reorder(@Body() dto: ReorderBannersDto) {
    return this.bannersService.reorder(dto);
  }

  @Put(':id')
  @Permissions('banner.manage')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateBannerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.bannersService.update(id, dto, user.id);
  }

  @Delete(':id')
  @Permissions('banner.manage')
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.bannersService.remove(id, user.id);
  }
}
