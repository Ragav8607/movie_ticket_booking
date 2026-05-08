import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from '@movie-ticket/common';

async function bootstrap() {
  const logger = new Logger('PaymentService');
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: (process.env.CORS_ORIGINS || '').split(','), credentials: true });
  const config = new DocumentBuilder()
    .setTitle('Payment Service API').setVersion('1.0.0').addBearerAuth().addTag('payments').build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  const port = parseInt(process.env.PAYMENT_SERVICE_PORT || '3008');
  await app.listen(port);
  logger.log(`Payment Service running on port ${port}`);
}
bootstrap().catch((e) => { console.error(e); process.exit(1); });
