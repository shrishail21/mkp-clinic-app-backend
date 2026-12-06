import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Request,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { LocalAuthGuard } from './guards/local-auth/local-auth.guard';
import { RefreshAuthGuard } from './guards/refresh-auth/refresh-auth.guard';
import { LoginDto } from 'src/dto/login.dto';
import {
  clearRefreshCookieOptions,
  REFRESH_COOKIE_NAME,
  refreshCookieOptions,
} from './config/refresh-cookie';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(LocalAuthGuard)
  @Post('login')
  async login(
    @Request() req,
    @Body() _loginData: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, refreshToken, maxAgeMs } = await this.authService.login(
      req.user.id,
    );
    res.cookie(
      REFRESH_COOKIE_NAME,
      refreshToken,
      refreshCookieOptions(maxAgeMs),
    );
    return { data: session };
  }

  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(RefreshAuthGuard)
  @Post('refresh-token')
  async refreshToken(
    @Request() req,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const { session, refreshToken, maxAgeMs } =
        await this.authService.refreshToken(req.user);
      if (refreshToken && maxAgeMs) {
        res.cookie(
          REFRESH_COOKIE_NAME,
          refreshToken,
          refreshCookieOptions(maxAgeMs),
        );
      }
      return { data: session };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
      }
      throw error;
    }
  }

  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('logout')
  async logout(@Req() req, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(req.cookies?.[REFRESH_COOKIE_NAME]);
    res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
    return { data: { success: true } };
  }
}
