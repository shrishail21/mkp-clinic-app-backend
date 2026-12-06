import { ExecutionContext, ForbiddenException, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role, OrganizationRole } from 'src/schema/user.schema';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue([Role.ADMIN]),
  };
  const guard = new RolesGuard(reflector as unknown as Reflector);

  function contextFor(user: unknown): ExecutionContext {
    return {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  }

  it.each([
    ['clinic admin', { role: Role.ADMIN }],
    [
      'organization owner',
      { role: Role.DOCTOR, organizationRole: OrganizationRole.OWNER },
    ],
    [
      'organization admin',
      { role: Role.RECEPTIONIST, organizationRole: OrganizationRole.ADMIN },
    ],
  ])('allows %s on admin routes', (_label, user) => {
    expect(guard.canActivate(contextFor(user))).toBe(true);
  });

  it('continues to reject non-admin users on admin routes', () => {
    expect(() => guard.canActivate(contextFor({ role: Role.DOCTOR }))).toThrow(
      ForbiddenException,
    );
  });

  it('does not log request user details', () => {
    const logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    try {
      guard.canActivate(
        contextFor({
          role: Role.ADMIN,
          clinicId: 'clinic-marker',
          organizationId: 'organization-marker',
        }),
      );
      expect(() =>
        guard.canActivate(
          contextFor({
            role: Role.RECEPTIONIST,
            clinicId: 'denied-clinic-marker',
            organizationId: 'denied-organization-marker',
          }),
        ),
      ).toThrow(ForbiddenException);

      const loggedDetails = [...logSpy.mock.calls, ...warnSpy.mock.calls]
        .flat()
        .join(' ');
      expect(loggedDetails).not.toContain('clinic-marker');
      expect(loggedDetails).not.toContain('organization-marker');
      expect(loggedDetails).not.toContain('Receptionist');
      expect(loggedDetails).not.toContain('denied-');
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
