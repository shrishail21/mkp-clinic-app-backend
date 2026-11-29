import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Clinic } from 'src/schema/clinic.schema';
import { Patient } from 'src/schema/patient.schema';
import { OrganizationRole, Role } from 'src/schema/user.schema';

type ScopedRequest = {
  user?: {
    clinicId?: string | Types.ObjectId;
    organizationId?: string | Types.ObjectId;
    organizationRole?: OrganizationRole;
    role?: Role;
  };
  headers: Record<string, string | undefined>;
  body?: Record<string, unknown>;
  query?: Record<string, unknown>;
  params?: Record<string, string | undefined>;
  method: string;
  path: string;
};

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    @InjectModel('Clinic') private readonly clinicModel: Model<Clinic>,
    @InjectModel('Patient') private readonly patientModel: Model<Patient>,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authenticated = await super.canActivate(context);
    const request = context.switchToHttp().getRequest<ScopedRequest>();
    const user = request.user;
    const requestedClinicId = request.headers['x-clinic-id'];
    const clinicId =
      typeof requestedClinicId === 'string'
        ? requestedClinicId
        : String(user?.clinicId ?? '');
    const organizationId = String(user?.organizationId ?? '');

    if (
      !user?.organizationId ||
      !Types.ObjectId.isValid(clinicId) ||
      !Types.ObjectId.isValid(organizationId)
    ) {
      throw new ForbiddenException('Clinic context is not available');
    }

    const isOrganizationAdmin =
      user.organizationRole === OrganizationRole.OWNER ||
      user.organizationRole === OrganizationRole.ADMIN;

    if (!isOrganizationAdmin && clinicId !== String(user.clinicId)) {
      throw new ForbiddenException('You do not have access to this clinic');
    }

    const clinic = await this.clinicModel
      .findOne({
        _id: new Types.ObjectId(clinicId),
        organizationId: new Types.ObjectId(organizationId),
        delete_status: { $ne: true },
      })
      .select('_id')
      .exec();
    if (!clinic) {
      throw new ForbiddenException('You do not have access to this clinic');
    }

    const explicitClinicIds = [
      request.body?.clinicId,
      request.query?.clinicId,
      request.params?.clinicId,
    ].filter((value): value is string => typeof value === 'string');
    if (explicitClinicIds.some((explicitId) => explicitId !== clinicId)) {
      throw new ForbiddenException(
        'The requested clinic does not match your selected clinic',
      );
    }

    const hasClinicScopedLookup =
      /^\/user\/(doctors|allDoctors|providers)\/[^/]+\/?$/.test(
        request.path,
      ) ||
      /^\/(services-billing|lab-test-billing|medicines-billing)\/[^/]+\/?$/.test(
        request.path,
      );
    if (request.method === 'GET' && hasClinicScopedLookup) {
      const pathClinicId = request.params?.id;
      if (pathClinicId && pathClinicId !== clinicId) {
        throw new ForbiddenException(
          'The requested clinic does not match your selected clinic',
        );
      }
    }

    const patientIdCandidate =
      /^\/patient\/([^/]+)\/?$/.exec(request.path)?.[1] ??
      /^\/prescriptions\/(?:add|patient)\/([^/]+)\/?$/.exec(
        request.path,
      )?.[1] ??
      /^\/invoices\/patient\/([^/]+)(?:\/latest)?\/?$/.exec(request.path)?.[1];
    const patientIdFromPath =
      typeof patientIdCandidate === 'string' &&
      Types.ObjectId.isValid(patientIdCandidate)
        ? patientIdCandidate
        : undefined;
    const patientId =
      request.body?.patientId ?? request.params?.patientId ?? patientIdFromPath;
    if (typeof patientId === 'string') {
      if (!Types.ObjectId.isValid(patientId)) {
        throw new ForbiddenException('You do not have access to this patient');
      }
      const patient = await this.patientModel
        .findOne({
          _id: new Types.ObjectId(patientId),
          organizationId: new Types.ObjectId(organizationId),
          delete_status: { $ne: true },
        })
        .select('_id')
        .exec();
      if (!patient) {
        throw new ForbiddenException('You do not have access to this patient');
      }
    }

    user.clinicId = clinicId;
    return authenticated as boolean;
  }
}
