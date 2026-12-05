import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Roles } from 'src/auth/decorators/Role.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles/roles.guard';
import { Role } from 'src/schema/user.schema';
import { BillActor, BillsService } from './bills.service';
import {
  AddPaymentsDto,
  CancelBillDto,
  CreateBillDto,
  ListBillsQueryDto,
  RefundBillDto,
} from './dto/bill.dto';

type AuthenticatedRequest = { user: BillActor };

// Bills are created and collected by any clinic staff member; cancelling and
// refunding is limited to doctors and admins (enforced in the service as well).
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles([Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST])
@Controller('bills')
export class BillsController {
  constructor(private readonly billsService: BillsService) {}

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  create(@Body() dto: CreateBillDto, @Req() req: AuthenticatedRequest) {
    return this.billsService.create(dto, req.user);
  }

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  list(
    @Query(new ValidationPipe({ transform: true })) query: ListBillsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.billsService.list(query, req.user);
  }

  @Get('summary')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  summary(@Query('date') date: string | undefined, @Req() req: AuthenticatedRequest) {
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('date must be YYYY-MM-DD');
    }
    return this.billsService.summary(date, req.user);
  }

  @Get('draft')
  getDraft(
    @Query('patientId') patientId: string,
    @Query('doctorId') doctorId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.billsService.getDraft(patientId, doctorId, req.user);
  }

  @Get('patient/:patientId')
  ledger(@Param('patientId') patientId: string, @Req() req: AuthenticatedRequest) {
    return this.billsService.ledger(patientId, req.user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.billsService.getBill(id, req.user);
  }

  @Get(':id/upi-intent')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  upiIntent(
    @Param('id') id: string,
    @Query('amount') amount: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = amount === undefined || amount === '' ? undefined : Number(amount);
    if (parsed !== undefined && !Number.isFinite(parsed)) {
      throw new BadRequestException('amount must be a number');
    }
    return this.billsService.upiIntent(id, parsed, req.user);
  }

  @Post(':id/payments')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  addPayments(
    @Param('id') id: string,
    @Body() dto: AddPaymentsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.billsService.addPayments(id, dto, req.user);
  }

  @Post(':id/cancel')
  @Roles([Role.ADMIN, Role.DOCTOR])
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelBillDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.billsService.cancel(id, dto, req.user);
  }

  @Post(':id/refunds')
  @Roles([Role.ADMIN, Role.DOCTOR])
  refund(
    @Param('id') id: string,
    @Body() dto: RefundBillDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.billsService.refund(id, dto, req.user);
  }
}
