import { Module } from '@nestjs/common'; import { ConfigModule } from '@nestjs/config'; import { AnalyticsController } from './analytics/analytics.controller'; import { AnalyticsService } from './analytics/analytics.service'; import { PrismaModule } from './prisma/prisma.module'; import { KafkaConsumerService, KAFKA_CONSUMER_GROUPS } from '@movie-ticket/kafka'; import { JwtModule } from '@nestjs/jwt'; import { PassportModule } from '@nestjs/passport'; import { JwtStrategy } from './strategies/jwt.strategy'; import { JwtAuthGuard } from './guards/jwt-auth.guard'; import { RolesGuard } from '@movie-ticket/common'; import { Reflector } from '@nestjs/core';
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, PassportModule.register({ defaultStrategy: 'jwt' }), JwtModule.register({ secret: process.env.JWT_SECRET })],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, JwtStrategy, JwtAuthGuard, RolesGuard, Reflector, { provide: KafkaConsumerService, useFactory: () => new KafkaConsumerService(KAFKA_CONSUMER_GROUPS.ANALYTICS) }],
})
export class AppModule {}
