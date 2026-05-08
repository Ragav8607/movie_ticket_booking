import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NotificationService } from './notification.service';
import { KafkaConsumerService, KAFKA_CONSUMER_GROUPS } from '@movie-ticket/kafka';

@Module({
  providers: [
    NotificationService,
    { provide: KafkaConsumerService, useFactory: () => new KafkaConsumerService(KAFKA_CONSUMER_GROUPS.NOTIFICATION) },
  ],
})
export class NotificationModule {}
