import {
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { compare } from 'bcrypt';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { UserService } from 'src/modules/user/user.service';
import { RefreshToken } from 'src/schema/refresh-token.schema';
import { AuthJwtPayload, RefreshJwtPayload } from './type/auth-jwtPayload';
import refreshJwtConfig from './config/refresh-jwt-config';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private userService: UserService,
    private JwtService: JwtService,
    @Inject(refreshJwtConfig.KEY) private refreshJwtOptions: any,
    @InjectModel('RefreshToken')
    private refreshTokenModel: Model<RefreshToken>,
  ) {}
  async validateUser(email: string, password: string) {
    const user = await this.userService.findUserByEmail(email);
    if (!user) {
      this.logger.warn('Login attempt failed: user not found');
      throw new UnauthorizedException('User not found');
    }
    const isPasswordMatch = await compare(password, user.password);
    if (!isPasswordMatch) {
      throw new UnauthorizedException('Invalid credential');
    }
    this.logger.log('User authenticated successfully');
    return {
      id: user._id,
      clinicId: user.clinicId,
      organizationId: user.organizationId,
      organizationRole: user.organizationRole,
      role: user.role,
    };
  }

  private async issueRefreshToken(userId: string, familyId: string) {
    const jti = randomUUID();
    const payload: Omit<RefreshJwtPayload, 'jti'> = {
      sub: userId,
      fid: familyId,
    };
    const refreshToken = this.JwtService.sign(payload, {
      ...this.refreshJwtOptions,
      jwtid: jti,
    });
    const { exp } = this.JwtService.decode<{ exp: number }>(refreshToken);
    const expiresAt = new Date(exp * 1000);
    await this.refreshTokenModel.create({ jti, userId, familyId, expiresAt });
    return { refreshToken, maxAgeMs: expiresAt.getTime() - Date.now() };
  }

  private signAccessToken(userId: string) {
    const payload: AuthJwtPayload = { sub: userId };
    return this.JwtService.sign(payload);
  }

  private async buildSession(userId: string) {
    const user = await this.userService.findOne(userId as any);
    if (!user) {
      throw new UnauthorizedException('user not found');
    }
    return {
      id: user._id,
      clinicId: user.clinicId,
      organizationId: user.organizationId,
      organizationRole: user.organizationRole,
      role: user.role,
      doctorId: user.doctorId,
      token: this.signAccessToken(userId),
    };
  }

  async login(userId: unknown) {
    const id = String(userId);
    const session = await this.buildSession(id);
    const { refreshToken, maxAgeMs } = await this.issueRefreshToken(
      id,
      randomUUID(),
    );
    return { session, refreshToken, maxAgeMs };
  }

  /**
   * Rotates the refresh token. A token that was already rotated is only
   * accepted inside a short grace window (concurrent tabs / reloads);
   * otherwise it is treated as stolen and the whole family is revoked.
   */
  async refreshToken({
    userId,
    familyId,
    jti,
  }: {
    userId: string;
    familyId: string;
    jti: string;
  }) {
    const now = new Date();
    const current = await this.refreshTokenModel.findOneAndUpdate(
      { jti, userId, familyId, revokedAt: null },
      { revokedAt: now, rotatedAt: now },
    );

    if (current) {
      const session = await this.buildSession(userId);
      const { refreshToken, maxAgeMs } = await this.issueRefreshToken(
        userId,
        familyId,
      );
      return { session, refreshToken, maxAgeMs };
    }

    const existing = await this.refreshTokenModel.findOne({
      jti,
      userId,
      familyId,
    });
    const graceMs = Number(process.env.REFRESH_REUSE_GRACE_SECONDS ?? 10) * 1000;
    if (
      existing?.rotatedAt &&
      Date.now() - existing.rotatedAt.getTime() <= graceMs
    ) {
      // The newer cookie is already in the browser; only mint an access token.
      return {
        session: await this.buildSession(userId),
        refreshToken: undefined,
        maxAgeMs: undefined,
      };
    }

    if (existing) {
      this.logger.warn(`Refresh token reuse detected for user ${userId}`);
      await this.revokeFamily(familyId);
    }
    throw new UnauthorizedException('Invalid refresh token');
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) return;
    try {
      const payload = this.JwtService.verify<RefreshJwtPayload>(refreshToken, {
        secret: this.refreshJwtOptions.secret,
        ignoreExpiration: true,
      });
      await this.revokeFamily(payload.fid);
    } catch {
      // Invalid token: nothing to revoke.
    }
  }

  private revokeFamily(familyId: string) {
    return this.refreshTokenModel.updateMany(
      { familyId, revokedAt: null },
      { revokedAt: new Date() },
    );
  }

  async validateJwtUser(userId: number) {
    const user = await this.userService.findOne(userId);
    if (!user) {
      throw new UnauthorizedException('user not found');
    }
    const currentUser = {
      id: user._id,
      role: user.role,
      clinicId: user.clinicId,
      organizationId: user.organizationId,
      organizationRole: user.organizationRole,
    };
    return currentUser;
  }
}
