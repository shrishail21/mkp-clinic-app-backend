import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth/jwt-auth.guard';
import { AddOrganizationClinicDto } from 'src/dto/add-organization-clinic.dto';
import { UpdateOrganizationClinicDto } from 'src/dto/update-organization-clinic.dto';
import { OrganizationRole, Role } from 'src/schema/user.schema';
import { OrganizationService } from './organization.service';

type AuthenticatedRequest = {
  user: {
    id: string;
    clinicId: string;
    organizationId?: string;
    organizationRole?: OrganizationRole;
    role: Role;
  };
};

@UseGuards(JwtAuthGuard)
@Controller('organization')
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  @Get('current')
  getCurrent(@Req() request: AuthenticatedRequest) {
    return this.organizationService.getCurrentContext(request.user);
  }

  @Post('clinics')
  addClinic(
    @Req() request: AuthenticatedRequest,
    @Body() clinicData: AddOrganizationClinicDto,
  ) {
    return this.organizationService.addClinic(request.user, clinicData);
  }

  @Put('clinics/:id')
  updateClinic(
    @Req() request: AuthenticatedRequest,
    @Param('id') clinicId: string,
    @Body() clinicData: UpdateOrganizationClinicDto,
  ) {
    return this.organizationService.updateClinic(
      request.user,
      clinicId,
      clinicData,
    );
  }

  @Delete('clinics/:id')
  deleteClinic(
    @Req() request: AuthenticatedRequest,
    @Param('id') clinicId: string,
  ) {
    return this.organizationService.deleteClinic(request.user, clinicId);
  }
}
