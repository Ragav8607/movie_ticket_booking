import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('NotificationService');
  const app = await NestFactory.create(AppModule);
  const port = parseInt(process.env.NOTIFICATION_SERVICE_PORT || '3009');
  await app.listen(port);
  logger.log(`Notification Service running on port ${port}`);
}
bootstrap().catch((e) => { console.error(e); process.exit(1); });
