import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { RedisService } from '@movie-ticket/redis';
import { KafkaProducerService } from '@movie-ticket/kafka';
import { JwtStrategy } from '../strategies/jwt.strategy';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (c: ConfigService) => ({ secret: c.get('JWT_SECRET'), signOptions: { expiresIn: '15m' } }),
      inject: [ConfigService],
    }),
  ],
  controllers: [BookingController],
  providers: [
    BookingService,
    JwtStrategy,
    JwtAuthGuard,
    { provide: RedisService, useFactory: () => new RedisService() },
    { provide: KafkaProducerService, useFactory: () => new KafkaProducerService() },
  ],
})
export class BookingModule {}
