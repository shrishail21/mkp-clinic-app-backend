import {
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PatientDto } from 'src/dto/patient.dto';
import { UpdatePatientDto } from 'src/dto/update-patient.dto';
import { PatientSearchDto } from 'src/dto/patient-search.dto';
import { PatientService } from './patient.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth/jwt-auth.guard';
import { Roles } from 'src/auth/decorators/Role.decorator';
import { OrganizationRole, Role } from 'src/schema/user.schema';
import { RolesGuard } from 'src/auth/guards/roles/roles.guard';
import { Throttle } from '@nestjs/throttler';

type AuthenticatedRequest = {
  user: {
    id: string;
    clinicId: string;
    organizationId: string;
    organizationRole?: OrganizationRole;
    role: Role;
  };
};

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('patient')
export class PatientController {
  private readonly logger = new Logger(PatientController.name);

  constructor(private readonly patientService: PatientService) {}

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('create')
  async createPatient(
    @Body() patientData: PatientDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<any> {
    this.logger.log('Received patient creation request');
    return this.patientService.createPatient(patientData, request.user);
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('getPatient')
  async getPatients(
    @Body() searchData: PatientSearchDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<any> {
    return this.patientService.getPatient(searchData, request.user);
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @Get('/:id')
  async getSinglePatient(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<any> {
    return this.patientService.getSinglePatient(id, request.user);
  }

  @Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
  @UseGuards(RolesGuard)
  @Put('/:id')
  async updatePatient(
    @Param('id') id: string,
    @Body() updatePatientData: UpdatePatientDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<any> {
    return this.patientService.updatePatient(
      id,
      updatePatientData,
      request.user,
    );
  }

  @Roles([Role.ADMIN])
  @Delete('/:id')
  async deletePatient(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<any> {
    return this.patientService.deletePatient(id, request.user);
  }
}
