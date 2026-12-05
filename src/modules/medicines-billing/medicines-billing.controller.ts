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
import { MedicinesBillingService } from './medicines-billing.service';
import { CreateMedicinesBillingDto } from './dto/create-medicines-billing.dto';
import { UpdateMedicinesBillingDto } from './dto/update-medicines-billing.dto';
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
@Controller('medicines-billing')
export class MedicinesBillingController {
  constructor(
    private readonly medicinesBillingService: MedicinesBillingService,
  ) {}

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Post()
  create(
    @Body() createMedicinesBillingDto: CreateMedicinesBillingDto,
    @Req() request: AuthenticatedRequest,
  ): unknown {
    assertAdminForTaxFields(request.user, createMedicinesBillingDto, ['hsnCode', 'gstRate']);
    const result: unknown = this.medicinesBillingService.create(
      createMedicinesBillingDto,
      request.user.clinicId,
      isAdminUser(request.user),
    );
    return result;
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get()
  findAll(@Req() request: AuthenticatedRequest): unknown {
    const result: unknown = this.medicinesBillingService.findAll(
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
    const result: unknown = this.medicinesBillingService.findOne(
      request.user.clinicId,
    );
    return result;
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() updateMedicinesBillingDto: UpdateMedicinesBillingDto,
    @Req() request: AuthenticatedRequest,
  ): unknown {
    assertAdminForTaxFields(request.user, updateMedicinesBillingDto, ['hsnCode', 'gstRate']);
    const result: unknown = this.medicinesBillingService.update(
      id,
      updateMedicinesBillingDto,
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
    const result: unknown = this.medicinesBillingService.remove(
      id,
      request.user.clinicId,
    );
    return result;
  }
}
