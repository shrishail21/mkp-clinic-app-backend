import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { OrganizationRole, Role } from 'src/schema/user.schema';
import { isAdminUser } from 'src/shared/functions/user-permissions';

export { isAdminUser } from 'src/shared/functions/user-permissions';

export type BillingUser = {
  id?: string | Types.ObjectId;
  role?: Role;
  clinicId?: string;
  organizationRole?: OrganizationRole;
};

export function isClinicalUser(user: BillingUser): boolean {
  return isAdminUser(user) || user.role === Role.DOCTOR;
}

/** HSN/SAC codes and GST rates are compliance data: only an admin may change them. */
export function assertAdminForTaxFields(
  user: BillingUser,
  dto: object,
  fields: string[],
) {
  const touchesTax = fields.some(
    (field) => (dto as Record<string, unknown>)[field] !== undefined,
  );
  if (touchesTax && !isAdminUser(user)) {
    throw new ForbiddenException(
      'Only an admin can change HSN/SAC codes or GST rates',
    );
  }
}
