import { Module } from '@nestjs/common'; import { JwtModule } from '@nestjs/jwt'; import { PassportModule } from '@nestjs/passport'; import { ConfigModule, ConfigService } from '@nestjs/config'; import { TheatersController } from './theaters.controller'; import { TheatersService } from './theaters.service'; import { JwtStrategy } from '../strategies/jwt.strategy'; import { JwtAuthGuard } from '../guards/jwt-auth.guard'; import { RolesGuard } from '@movie-ticket/common'; import { Reflector } from '@nestjs/core';
@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), JwtModule.registerAsync({ imports: [ConfigModule], useFactory: (c: ConfigService) => ({ secret: c.get('JWT_SECRET') }), inject: [ConfigService] })],
  controllers: [TheatersController], providers: [TheatersService, JwtStrategy, JwtAuthGuard, RolesGuard, Reflector],
})
export class TheatersModule {}
