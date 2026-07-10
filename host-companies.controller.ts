// backend/src/modules/users/users.module.ts
import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { ExternalEmployeesModule } from '../external-employees/external-employees.module';

@Module({
  imports: [ExternalEmployeesModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
