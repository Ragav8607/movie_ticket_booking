import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SeatGateway } from './seat.gateway';
import { RedisService } from '@movie-ticket/redis';
import { KafkaConsumerService } from '@movie-ticket/kafka';
import { KAFKA_CONSUMER_GROUPS } from '@movie-ticket/kafka';

@Module({
  providers: [
    SeatGateway,
    { provide: RedisService, useFactory: () => new RedisService() },
    {
      provide: KafkaConsumerService,
      useFactory: () => new KafkaConsumerService(KAFKA_CONSUMER_GROUPS.WEBSOCKET),
    },
  ],
  exports: [SeatGateway],
})
export class WebsocketModule {}
