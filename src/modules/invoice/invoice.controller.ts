import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  Put,
  Req,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { InvoiceService } from './invoice.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { UpdateInvoiceDto } from './dto/update-invoice.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth/jwt-auth.guard';
import { PaginationQueryDto } from 'src/dto/pagination-query.dto';
import { Throttle } from '@nestjs/throttler';

type AuthenticatedRequest = { user: { clinicId: string } };

@UseGuards(JwtAuthGuard)
@Controller('invoices')
export class InvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  @Post()
  create(
    @Body() createInvoiceDto: CreateInvoiceDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoiceService.create(createInvoiceDto, request.user.clinicId);
  }

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  findAll(
    @Query(new ValidationPipe({ transform: true }))
    pagination: PaginationQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoiceService.findAllWithPagination(
      request.user.clinicId,
      pagination.page,
      pagination.limit,
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.invoiceService.findOne(id, request.user.clinicId);
  }

  @Get('clinic/:clinicId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  findByClinic(
    @Param('clinicId') clinicId: string,
    @Query(new ValidationPipe({ transform: true }))
    pagination: PaginationQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (clinicId !== request.user.clinicId) {
      throw new BadRequestException('Clinic does not match the active clinic');
    }
    return this.invoiceService.findByClinicWithPagination(
      request.user.clinicId,
      pagination.page,
      pagination.limit,
    );
  }

  @Get('patient/:patientId/latest')
  getLatestByPatient(
    @Param('patientId') patientId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoiceService.getLatestInvoiceByPatient(
      patientId,
      request.user.clinicId,
    );
  }

  @Get('patient/:patientId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  findByPatient(
    @Param('patientId') patientId: string,
    @Query(new ValidationPipe({ transform: true }))
    pagination: PaginationQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoiceService.findByPatientWithPagination(
      patientId,
      request.user.clinicId,
      pagination.page,
      pagination.limit,
    );
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() updateInvoiceDto: UpdateInvoiceDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoiceService.update(
      id,
      updateInvoiceDto,
      request.user.clinicId,
    );
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.invoiceService.remove(id, request.user.clinicId);
  }
}
