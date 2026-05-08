import { NestFactory } from '@nestjs/core'; import { Logger } from '@nestjs/common'; import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger'; import { AppModule } from './app.module';
async function bootstrap() {
  const app = await NestFactory.create(AppModule); app.setGlobalPrefix('api/v1');
  const config = new DocumentBuilder().setTitle('Analytics Service').setVersion('1.0.0').addBearerAuth().addTag('analytics').build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  const port = parseInt(process.env.ANALYTICS_SERVICE_PORT || '3012'); await app.listen(port); new Logger('AnalyticsService').log(`Analytics Service running on port ${port}`);
}
bootstrap().catch((e) => { console.error(e); process.exit(1); });
