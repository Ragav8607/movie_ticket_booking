import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { IoAdapter } from '@nestjs/platform-socket.io';

async function bootstrap() {
  const logger = new Logger('WebSocketService');
  const app = await NestFactory.create(AppModule);
  app.useWebSocketAdapter(new IoAdapter(app));
  app.enableCors({ origin: (process.env.CORS_ORIGINS || '*').split(','), credentials: true });
  const port = parseInt(process.env.WEBSOCKET_SERVICE_PORT || '3010');
  await app.listen(port);
  logger.log(`WebSocket Service running on port ${port}`);
}
bootstrap().catch((e) => { console.error(e); process.exit(1); });
