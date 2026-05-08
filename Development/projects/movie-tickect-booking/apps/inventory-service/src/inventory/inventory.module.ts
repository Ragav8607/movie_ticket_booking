import { Module } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { RedisService } from '@movie-ticket/redis';
import { KafkaProducerService } from '@movie-ticket/kafka';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtStrategy } from '../strategies/jwt.strategy';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (c: ConfigService) => ({ secret: c.get('JWT_SECRET'), signOptions: { expiresIn: c.get('JWT_EXPIRES_IN', '15m') } }),
      inject: [ConfigService],
    }),
  ],
  controllers: [InventoryController],
  providers: [
    InventoryService,
    JwtStrategy,
    JwtAuthGuard,
    { provide: RedisService, useFactory: () => new RedisService() },
    { provide: KafkaProducerService, useFactory: () => new KafkaProducerService() },
  ],
  exports: [InventoryService],
})
export class InventoryModule {}
