import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Request } from 'express';
import refreshJwtConfig from '../config/refresh-jwt-config';
import { REFRESH_COOKIE_NAME } from '../config/refresh-cookie';
import { RefreshJwtPayload } from '../type/auth-jwtPayload';

@Injectable()
export class RefreshJwtStrategy extends PassportStrategy(
  Strategy,
  'refresh-jwt',
) {
  constructor(
    @Inject(refreshJwtConfig.KEY)
    refreshJwtConfiguration: ConfigType<typeof refreshJwtConfig>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req: Request) => req?.cookies?.[REFRESH_COOKIE_NAME] ?? null,
      ]),
      secretOrKey: refreshJwtConfiguration.secret as string,
      ignoreExpiration: false,
    });
  }

  validate(payload: RefreshJwtPayload) {
    return { userId: payload.sub, familyId: payload.fid, jti: payload.jti };
  }
}
