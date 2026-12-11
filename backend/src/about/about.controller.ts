import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AboutService } from './about.service';
import { UpdateAboutDto } from './dto/about.dto';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Public } from '@/common/decorators/public.decorator';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface';

@Controller('about')
export class AboutController {
  constructor(private readonly aboutService: AboutService) {}

  /** Public about page content. */
  @Public()
  @Get('public')
  getPublic() {
    return this.aboutService.getPublic();
  }

  /** Admin editor — includes hidden slides and modules. */
  @Get('all')
  @Permissions('about.manage')
  getAll() {
    return this.aboutService.getAll();
  }

  @Put()
  @Permissions('about.manage')
  update(
    @Body() dto: UpdateAboutDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.aboutService.update(dto, user.id);
  }

  @Post('upload')
  @Permissions('about.manage')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  upload(@UploadedFile() file: Express.Multer.File | undefined) {
    return this.aboutService.uploadImage(file);
  }
}
