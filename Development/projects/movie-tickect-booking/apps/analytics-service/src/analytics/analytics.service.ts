import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { KafkaConsumerService, KAFKA_TOPICS, KAFKA_CONSUMER_GROUPS } from '@movie-ticket/kafka';
import { KafkaEventType } from '@movie-ticket/types';

@Injectable()
export class AnalyticsService implements OnModuleInit {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly kafkaConsumer: KafkaConsumerService,
  ) {}

  async onModuleInit() {
    try {
      await this.kafkaConsumer.subscribe(
        [KAFKA_TOPICS.BOOKING_EVENTS, KAFKA_TOPICS.PAYMENT_EVENTS, KAFKA_TOPICS.ANALYTICS_EVENTS],
        async ({ message }) => {
          const event = JSON.parse(message.value?.toString() || '{}');
          await this.recordEvent(event);
        },
      );
      this.logger.log('Analytics Kafka consumer started');
    } catch (error: any) {
      this.logger.warn(`Kafka unavailable; analytics HTTP endpoints will still run. ${error.message || error}`);
    }
  }

  private async recordEvent(event: any) {
    const { eventType, payload } = event;
    try {
      await this.prisma.analyticsEvent.create({
        data: {
          eventType,
          userId: payload.userId,
          showId: payload.showId,
          bookingId: payload.bookingId,
          revenue: eventType === KafkaEventType.PAYMENT_COMPLETED ? payload.amount : undefined,
          seats: payload.seatIds?.length,
          metadata: payload,
          createdAt: new Date(event.metadata?.timestamp || Date.now()),
        },
      });
    } catch (err) {
      this.logger.error(`Failed to record analytics event ${eventType}:`, err);
    }
  }

  async getRevenueReport(startDate: string, endDate: string) {
    const result = await this.prisma.analyticsEvent.aggregate({
      where: {
        eventType: KafkaEventType.PAYMENT_COMPLETED,
        createdAt: { gte: new Date(startDate), lte: new Date(endDate) },
      },
      _sum: { revenue: true },
      _count: { id: true },
    });

    const daily = await this.prisma.$queryRaw<any[]>`
      SELECT DATE(created_at) as date, SUM(revenue) as revenue, COUNT(*) as transactions
      FROM analytics_events
      WHERE event_type = 'payment.completed'
        AND created_at >= ${new Date(startDate)}
        AND created_at <= ${new Date(endDate)}
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `;

    return {
      totalRevenue: result._sum.revenue || 0,
      totalTransactions: result._count.id,
      daily,
    };
  }

  async getOccupancyReport(showId?: string) {
    const where: any = {};
    if (showId) where.showId = showId;

    const result = await this.prisma.analyticsEvent.groupBy({
      by: ['showId'],
      where: { eventType: KafkaEventType.SEAT_BOOKED, ...where },
      _sum: { seats: true },
      _count: { id: true },
    });

    return result.map((r) => ({
      showId: r.showId,
      totalBookings: r._count.id,
      totalSeats: r._sum.seats || 0,
    }));
  }

  async getConversionFunnel(startDate: string, endDate: string) {
    const range = { createdAt: { gte: new Date(startDate), lte: new Date(endDate) } };
    const [initiated, locked, confirmed, failed] = await Promise.all([
      this.prisma.analyticsEvent.count({ where: { eventType: KafkaEventType.BOOKING_CREATED, ...range } }),
      this.prisma.analyticsEvent.count({ where: { eventType: KafkaEventType.PAYMENT_INITIATED, ...range } }),
      this.prisma.analyticsEvent.count({ where: { eventType: KafkaEventType.PAYMENT_COMPLETED, ...range } }),
      this.prisma.analyticsEvent.count({ where: { eventType: KafkaEventType.PAYMENT_FAILED, ...range } }),
    ]);

    return {
      bookingInitiated: initiated,
      paymentInitiated: locked,
      paymentCompleted: confirmed,
      paymentFailed: failed,
      conversionRate: initiated > 0 ? ((confirmed / initiated) * 100).toFixed(2) + '%' : '0%',
    };
  }
}
