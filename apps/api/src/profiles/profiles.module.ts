import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProfileController, AuthorController } from './profile.controller';
import { ProfileService } from './profile.service';

@Module({
  imports: [AuthModule],
  controllers: [ProfileController, AuthorController],
  providers: [ProfileService],
})
export class ProfilesModule {}
