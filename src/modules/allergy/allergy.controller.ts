import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles/roles.guard';
import { Roles } from 'src/auth/decorators/Role.decorator';
import { AllergyDto } from 'src/dto/allergy.dto';
import { Role } from 'src/schema/user.schema';
import { AllergyService } from './allergy.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
@Controller('allergies')
export class AllergyController {
  constructor(private readonly allergyService: AllergyService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async findAll(@Query('search') search?: string) {
    return {
      message: 'Allergies retrieved successfully',
      status: HttpStatus.OK,
      data: await this.allergyService.findAll(search),
    };
  }

  @Roles([Role.ADMIN])
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('create')
  async create(@Body() allergy: AllergyDto) {
    return {
      message: 'Allergy created successfully',
      status: HttpStatus.CREATED,
      data: await this.allergyService.create(allergy),
    };
  }
}
