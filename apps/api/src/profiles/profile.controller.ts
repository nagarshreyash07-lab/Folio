import { Body, Controller, Get, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ProfileService } from './profile.service';

@Controller('profile')
@UseGuards(SessionGuard)
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get('me') getMyProfile(@Req() request: Request) {
    return this.profiles.getMyProfile(request.user!.id);
  }

  @Patch('me') updateMyProfile(@Req() request: Request, @Body() dto: UpdateProfileDto) {
    return this.profiles.updateMyProfile(request.user!.id, dto);
  }

  @Post('me/author') enableAuthorWorkspace(@Req() request: Request) {
    return this.profiles.becomeAuthor(request.user!.id);
  }
}

@Controller('author')
@UseGuards(SessionGuard, RolesGuard)
export class AuthorController {
  constructor(private readonly profiles: ProfileService) {}

  @Get('dashboard')
  @Roles('AUTHOR')
  dashboard(@Req() request: Request) {
    return this.profiles.getAuthorDashboard(request.user!.id);
  }
}
