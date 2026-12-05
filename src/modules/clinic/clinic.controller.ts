import {
  Body,
  Controller,
  Get,
  Logger,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ClinicService } from './clinic.service';
import { CreateClinicDto } from 'src/dto/create-clinic.dto';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles/roles.guard';
import { Roles } from 'src/auth/decorators/Role.decorator';
import { Role } from 'src/schema/user.schema';
import { BillingUser, isAdminUser } from 'src/shared/functions/billing-permissions';
import { UpdateBillingSettingsDto } from '../invoice/dto/bill.dto';

type AuthenticatedRequest = {
  user: BillingUser & { clinicId: string; organizationId: string };
};

@Controller('clinic')
export class ClinicController {
    private readonly logger = new Logger(ClinicController.name);

    constructor(private readonly clinicService: ClinicService) {}

    // Admins see the full configuration; other staff only get what billing needs.
    @Get('billing-settings')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
    getBillingSettings(@Req() req: AuthenticatedRequest) {
        return this.clinicService.getBillingSettings(req.user, isAdminUser(req.user));
    }

    @Put('billing-settings')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles([Role.ADMIN])
    updateBillingSettings(
        @Body() dto: UpdateBillingSettingsDto,
        @Req() req: AuthenticatedRequest,
    ) {
        return this.clinicService.updateBillingSettings(req.user, dto);
    }

    @Post('create')
    @Throttle({ default: { limit: 3, ttl: 60 * 60_000 } })
    async createClinic(@Body() clinicData: CreateClinicDto): Promise<any> {
        this.logger.log('Received clinic creation request');
        const response = await this.clinicService.createClinic(clinicData);
        return response;
    }
}