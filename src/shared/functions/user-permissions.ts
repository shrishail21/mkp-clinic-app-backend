import { OrganizationRole, Role } from 'src/schema/user.schema';

export type PermissionUser = {
  role?: Role;
  organizationRole?: OrganizationRole;
};

export function isAdminUser(user?: PermissionUser | null): boolean {
  return (
    user?.role === Role.ADMIN ||
    user?.organizationRole === OrganizationRole.OWNER ||
    user?.organizationRole === OrganizationRole.ADMIN
  );
}
