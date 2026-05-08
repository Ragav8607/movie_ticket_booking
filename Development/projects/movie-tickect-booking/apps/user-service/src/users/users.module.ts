import { Module } from '@nestjs/common'; import { JwtModule } from '@nestjs/jwt'; import { PassportModule } from '@nestjs/passport'; import { ConfigModule, ConfigService } from '@nestjs/config'; import { UsersController } from './users.controller'; import { UsersService } from './users.service'; import { JwtStrategy } from '../strategies/jwt.strategy'; import { JwtAuthGuard } from '../guards/jwt-auth.guard';
@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), JwtModule.registerAsync({ imports: [ConfigModule], useFactory: (c: ConfigService) => ({ secret: c.get('JWT_SECRET'), signOptions: { expiresIn: '15m' } }), inject: [ConfigService] })],
  controllers: [UsersController], providers: [UsersService, JwtStrategy, JwtAuthGuard],
})
export class UsersModule {}
