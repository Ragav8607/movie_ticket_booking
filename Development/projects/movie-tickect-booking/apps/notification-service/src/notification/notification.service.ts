import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { KafkaConsumerService, KAFKA_TOPICS, KAFKA_CONSUMER_GROUPS } from '@movie-ticket/kafka';
import { NotificationChannel, KafkaEventType } from '@movie-ticket/types';

@Injectable()
export class NotificationService implements OnModuleInit {
  private readonly logger = new Logger(NotificationService.name);
  private transporter: nodemailer.Transporter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly kafkaConsumer: KafkaConsumerService,
  ) {
    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: false,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }

  async onModuleInit() {
    await this.kafkaConsumer.subscribe(
      [KAFKA_TOPICS.NOTIFICATION_EVENTS, KAFKA_TOPICS.BOOKING_EVENTS, KAFKA_TOPICS.PAYMENT_EVENTS],
      async ({ message }) => {
        const event = JSON.parse(message.value?.toString() || '{}');
        await this.handleEvent(event);
      },
    );
    this.logger.log('Notification Kafka consumer started');
  }

  private async handleEvent(event: any) {
    const { eventType, payload } = event;
    try {
      switch (eventType) {
        case KafkaEventType.BOOKING_CONFIRMED:
          await this.sendBookingConfirmation(payload);
          break;
        case KafkaEventType.BOOKING_CANCELLED:
          await this.sendBookingCancellation(payload);
          break;
        case KafkaEventType.PAYMENT_FAILED:
          await this.sendPaymentFailure(payload);
          break;
        case KafkaEventType.PAYMENT_REFUNDED:
          await this.sendRefundNotification(payload);
          break;
        case KafkaEventType.NOTIFICATION_SEND:
          await this.processDirectNotification(payload);
          break;
      }
    } catch (err) {
      this.logger.error(`Failed to process notification event ${eventType}:`, err);
    }
  }

  private async sendBookingConfirmation(payload: any) {
    const user = await this.prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user?.email) return;

    const subject = `Booking Confirmed! Ref: ${payload.bookingId}`;
    const body = `
      <h2>Your booking is confirmed! 🎬</h2>
      <p>Booking Reference: <strong>${payload.bookingId}</strong></p>
      <p>Show ID: ${payload.showId}</p>
      <p>Seats: ${payload.seatIds?.join(', ')}</p>
      <p>Total: ₹${payload.totalAmount}</p>
      <p>Enjoy the movie!</p>
    `;
    await this.sendEmail(user.email, subject, body);
    await this.saveNotification(user.id, NotificationChannel.EMAIL, 'booking_confirmed', subject, body);
  }

  private async sendBookingCancellation(payload: any) {
    const user = await this.prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user?.email) return;
    const subject = `Booking Cancelled - ${payload.bookingId}`;
    const body = `<h2>Your booking has been cancelled.</h2><p>Booking: ${payload.bookingId}</p>`;
    await this.sendEmail(user.email, subject, body);
    await this.saveNotification(user.id, NotificationChannel.EMAIL, 'booking_cancelled', subject, body);
  }

  private async sendPaymentFailure(payload: any) {
    const user = await this.prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user?.email) return;
    const subject = 'Payment Failed - Action Required';
    const body = `<h2>Your payment failed.</h2><p>Booking: ${payload.bookingId}</p><p>Please retry the payment.</p>`;
    await this.sendEmail(user.email, subject, body);
    await this.saveNotification(user.id, NotificationChannel.EMAIL, 'payment_failed', subject, body);
  }

  private async sendRefundNotification(payload: any) {
    const user = await this.prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user?.email) return;
    const subject = 'Refund Initiated';
    const body = `<h2>Your refund of ₹${payload.amount} has been initiated.</h2><p>It will reflect in 5-7 business days.</p>`;
    await this.sendEmail(user.email, subject, body);
    await this.saveNotification(user.id, NotificationChannel.EMAIL, 'refund_initiated', subject, body);
  }

  private async processDirectNotification(payload: any) {
    if (payload.channel === NotificationChannel.EMAIL && payload.email) {
      await this.sendEmail(payload.email, payload.data?.subject || 'Notification', payload.data?.body || '');
    }
    // SMS via Twilio - add integration here
    // Push via FCM - add integration here
  }

  private async sendEmail(to: string, subject: string, html: string): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: process.env.SMTP_FROM || 'noreply@movieticket.com',
        to, subject, html,
      });
      this.logger.log(`Email sent to ${to}: ${subject}`);
    } catch (err) {
      this.logger.error(`Failed to send email to ${to}:`, err);
      throw err;
    }
  }

  private async saveNotification(
    userId: string, channel: NotificationChannel,
    template: string, subject: string, body: string,
  ) {
    await this.prisma.notification.create({
      data: {
        userId, channel, template, subject, body,
        status: 'SENT', sentAt: new Date(),
      },
    });
  }
}
