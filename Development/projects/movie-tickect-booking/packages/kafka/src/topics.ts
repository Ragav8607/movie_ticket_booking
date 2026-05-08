import { KafkaTopic } from '@movie-ticket/types';

export const KAFKA_TOPICS = {
  BOOKING_EVENTS: KafkaTopic.BOOKING_EVENTS,
  PAYMENT_EVENTS: KafkaTopic.PAYMENT_EVENTS,
  NOTIFICATION_EVENTS: KafkaTopic.NOTIFICATION_EVENTS,
  ANALYTICS_EVENTS: KafkaTopic.ANALYTICS_EVENTS,
  SEAT_EVENTS: KafkaTopic.SEAT_EVENTS,
} as const;

export const KAFKA_CONSUMER_GROUPS = {
  NOTIFICATION: 'notification-consumer-group',
  ANALYTICS: 'analytics-consumer-group',
  WEBSOCKET: 'websocket-consumer-group',
  BOOKING: 'booking-consumer-group',
} as const;
