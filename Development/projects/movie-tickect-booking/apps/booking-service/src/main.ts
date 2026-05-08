import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from '@movie-ticket/common';

async function bootstrap() {
  const logger = new Logger('BookingService');
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: (process.env.CORS_ORIGINS || '').split(','), credentials: true });
  const config = new DocumentBuilder()
    .setTitle('Booking Service API').setVersion('1.0.0').addBearerAuth().addTag('bookings').build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  const port = parseInt(process.env.BOOKING_SERVICE_PORT || '3007');
  await app.listen(port);
  logger.log(`Booking Service running on port ${port}`);
}
bootstrap().catch((e) => { console.error(e); process.exit(1); });
