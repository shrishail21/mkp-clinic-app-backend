import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';

describe('AuthService refresh token rotation', () => {
  const userId = 'user-1';
  const familyId = 'family-1';
  const jwtService = new JwtService({ secret: 'access-secret' });
  const refreshOptions = { secret: 'refresh-secret', expiresIn: '30d' };
  const userService = {
    findOne: jest.fn().mockResolvedValue({ _id: userId, role: 'Doctor' }),
  };
  const model = {
    create: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOne: jest.fn(),
    updateMany: jest.fn(),
  };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(
      userService as any,
      jwtService,
      refreshOptions,
      model as any,
    );
  });

  it('rotates a valid token into the same family', async () => {
    model.findOneAndUpdate.mockResolvedValue({ jti: 'old' });

    const result = await service.refreshToken({ userId, familyId, jti: 'old' });

    expect(result.refreshToken).toBeDefined();
    expect(result.session.token).toBeDefined();
    expect(model.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId, familyId }),
    );
  });

  it('revokes the whole family when a rotated token is replayed late', async () => {
    model.findOneAndUpdate.mockResolvedValue(null);
    model.findOne.mockResolvedValue({
      rotatedAt: new Date(Date.now() - 60_000),
    });

    await expect(
      service.refreshToken({ userId, familyId, jti: 'old' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(model.updateMany).toHaveBeenCalledWith(
      { familyId, revokedAt: null },
      expect.any(Object),
    );
  });

  it('only issues an access token for a replay inside the grace window', async () => {
    model.findOneAndUpdate.mockResolvedValue(null);
    model.findOne.mockResolvedValue({ rotatedAt: new Date() });

    const result = await service.refreshToken({ userId, familyId, jti: 'old' });

    expect(result.session.token).toBeDefined();
    expect(result.refreshToken).toBeUndefined();
    expect(model.updateMany).not.toHaveBeenCalled();
  });

  it('rejects unknown tokens without revoking anything', async () => {
    model.findOneAndUpdate.mockResolvedValue(null);
    model.findOne.mockResolvedValue(null);

    await expect(
      service.refreshToken({ userId, familyId, jti: 'missing' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(model.updateMany).not.toHaveBeenCalled();
  });
});
