import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Logger, ValidationPipe } from '@nestjs/common';
import * as express from 'express';
import * as cookieParser from 'cookie-parser';

const server = express();

const defaultCorsOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5174',
];

export const createNestApp = async () => {
  const app = await NestFactory.create(AppModule, new ExpressAdapter(server));

  const proxyHopsValue = process.env.TRUST_PROXY_HOPS;
  if (proxyHopsValue) {
    const proxyHops = Number(proxyHopsValue);
    if (!Number.isInteger(proxyHops) || proxyHops < 1) {
      throw new Error('TRUST_PROXY_HOPS must be a positive integer');
    }
    server.set('trust proxy', proxyHops);
  }

  app.use(cookieParser());
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? defaultCorsOrigins.join(','))
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe());
  await app.listen(process.env.PORT ?? 4000, '0.0.0.0', () => {
    Logger.log(
      `Server is running on port ${process.env.PORT ?? 4000}`,
      'Bootstrap',
    );
  });
  await app.init();
};

createNestApp();

export default server;
