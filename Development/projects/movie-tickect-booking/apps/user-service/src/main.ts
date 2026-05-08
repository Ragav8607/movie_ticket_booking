import { NestFactory } from '@nestjs/core'; import { ValidationPipe, Logger } from '@nestjs/common'; import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger'; import { AppModule } from './app.module'; import { AllExceptionsFilter } from '@movie-ticket/common';
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1'); app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true })); app.useGlobalFilters(new AllExceptionsFilter());
  const config = new DocumentBuilder().setTitle('User Service API').setVersion('1.0.0').addBearerAuth().addTag('users').build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  const port = parseInt(process.env.USER_SERVICE_PORT || '3002'); await app.listen(port); new Logger('UserService').log(`User Service running on port ${port}`);
}
bootstrap().catch((e) => { console.error(e); process.exit(1); });
