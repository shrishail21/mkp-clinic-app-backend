import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  UseGuards,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { LabTestBillingService } from './lab-test-billing.service';
import { CreateLabTestBillingDto } from './dto/create-lab-test-billing.dto';
import { UpdateLabTestBillingDto } from './dto/update-lab-test-billing.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles/roles.guard';
import { Roles } from 'src/auth/decorators/Role.decorator';
import { Role } from 'src/schema/user.schema';
import { Throttle } from '@nestjs/throttler';
import {
  assertAdminForTaxFields,
  BillingUser,
  isAdminUser,
} from 'src/shared/functions/billing-permissions';

type AuthenticatedRequest = { user: BillingUser & { clinicId: string } };

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('lab-test-billing')
export class LabTestBillingController {
  constructor(private readonly labTestBillingService: LabTestBillingService) {}

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Post()
  create(
    @Body() createLabTestBillingDto: CreateLabTestBillingDto,
    @Req() request: AuthenticatedRequest,
  ): unknown {
    assertAdminForTaxFields(request.user, createLabTestBillingDto, ['sacCode', 'gstRate']);
    const result: unknown = this.labTestBillingService.create(
      createLabTestBillingDto,
      request.user.clinicId,
      isAdminUser(request.user),
    );
    return result;
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get()
  findAll(@Req() request: AuthenticatedRequest): unknown {
    const result: unknown = this.labTestBillingService.findAll(
      request.user.clinicId,
    );
    return result;
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ): unknown {
    if (id !== request.user.clinicId) {
      throw new ForbiddenException('Clinic does not match the active clinic');
    }
    const result: unknown = this.labTestBillingService.findOne(
      request.user.clinicId,
    );
    return result;
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() updateLabTestBillingDto: UpdateLabTestBillingDto,
    @Req() request: AuthenticatedRequest,
  ): unknown {
    assertAdminForTaxFields(request.user, updateLabTestBillingDto, ['sacCode', 'gstRate']);
    const result: unknown = this.labTestBillingService.update(
      id,
      updateLabTestBillingDto,
      request.user.clinicId,
      isAdminUser(request.user),
    );
    return result;
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ): unknown {
    const result: unknown = this.labTestBillingService.remove(
      id,
      request.user.clinicId,
    );
    return result;
  }
}
