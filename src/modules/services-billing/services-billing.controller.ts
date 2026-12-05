import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Logger,
  UseGuards,
  Put,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { ServicesBillingService } from './services-billing.service';
import { CreateServicesBillingDto } from './dto/create-services-billing.dto';
import { UpdateServicesBillingDto } from './dto/update-services-billing.dto';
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
@Controller('services-billing')
export class ServicesBillingController {
  private readonly logger = new Logger(ServicesBillingController.name);

  constructor(
    private readonly servicesBillingService: ServicesBillingService,
  ) {}

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Post()
  create(
    @Body() createServicesBillingDto: CreateServicesBillingDto,
    @Req() request: AuthenticatedRequest,
  ): unknown {
    this.logger.log('Received service billing creation request');
    assertAdminForTaxFields(request.user, createServicesBillingDto, ['sacCode', 'gstRate', 'category']);
    const result: unknown = this.servicesBillingService.create(
      createServicesBillingDto,
      request.user.clinicId,
      isAdminUser(request.user),
    );
    return result;
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get()
  findAll(@Req() request: AuthenticatedRequest): unknown {
    const result: unknown = this.servicesBillingService.findAll(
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
    const result: unknown = this.servicesBillingService.findOne(
      request.user.clinicId,
    );
    return result;
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() updateServicesBillingDto: UpdateServicesBillingDto,
    @Req() request: AuthenticatedRequest,
  ): unknown {
    assertAdminForTaxFields(request.user, updateServicesBillingDto, ['sacCode', 'gstRate', 'category']);
    const result: unknown = this.servicesBillingService.update(
      id,
      updateServicesBillingDto,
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
    this.logger.log('Received service billing deletion request');
    const result: unknown = this.servicesBillingService.remove(
      id,
      request.user.clinicId,
    );
    return result;
  }
}
