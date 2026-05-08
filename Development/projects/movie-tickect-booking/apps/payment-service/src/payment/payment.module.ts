import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { KafkaProducerService } from '@movie-ticket/kafka';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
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
  controllers: [PaymentController],
  providers: [
    PaymentService,
    JwtStrategy,
    JwtAuthGuard,
    { provide: KafkaProducerService, useFactory: () => new KafkaProducerService() },
  ],
})
export class PaymentModule {}
