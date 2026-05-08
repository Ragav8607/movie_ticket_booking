import { NestFactory } from '@nestjs/core'; import { ValidationPipe, Logger } from '@nestjs/common'; import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger'; import { AppModule } from './app.module'; import { AllExceptionsFilter } from '@movie-ticket/common';
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1'); app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true })); app.useGlobalFilters(new AllExceptionsFilter());
  const config = new DocumentBuilder().setTitle('Search Service').setVersion('1.0.0').addTag('search').build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  const port = parseInt(process.env.SEARCH_SERVICE_PORT || '3011'); await app.listen(port); new Logger('SearchService').log(`Search Service running on port ${port}`);
}
bootstrap().catch((e) => { console.error(e); process.exit(1); });
