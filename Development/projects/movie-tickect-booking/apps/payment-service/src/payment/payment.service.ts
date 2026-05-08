import {
  Injectable, BadRequestException, NotFoundException,
  Logger, InternalServerErrorException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { KafkaProducerService, buildKafkaMessage, KAFKA_TOPICS } from '@movie-ticket/kafka';
import { PaymentStatus, PaymentProvider, KafkaEventType, PaymentEventPayload } from '@movie-ticket/types';
import { CreatePaymentDto, VerifyRazorpayDto, StripeWebhookDto } from './dto/payment.dto';

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly kafkaProducer: KafkaProducerService,
  ) {}

  // ============================================================
  // RAZORPAY — Create order
  // ============================================================

  async createRazorpayOrder(dto: CreatePaymentDto, userId: string) {
    const booking = await this.getValidBooking(dto.bookingId, userId);

    // Create payment record in DB first
    const payment = await this.prisma.payment.create({
      data: {
        bookingId: dto.bookingId,
        userId,
        amount: booking.grandTotal,
        currency: dto.currency || 'INR',
        status: PaymentStatus.PENDING,
        provider: PaymentProvider.RAZORPAY,
        metadata: { bookingRef: booking.bookingRef },
      },
    });

    // Create Razorpay order — in production use official SDK
    // const razorpay = new Razorpay({ key_id, key_secret });
    // const order = await razorpay.orders.create({...});
    const mockRazorpayOrderId = `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { providerOrderId: mockRazorpayOrderId, status: PaymentStatus.PROCESSING },
    });

    await this.publishPaymentEvent(KafkaEventType.PAYMENT_INITIATED, payment.id, dto.bookingId, userId, booking.grandTotal, PaymentProvider.RAZORPAY, PaymentStatus.PROCESSING);

    return {
      paymentId: payment.id,
      orderId: mockRazorpayOrderId,
      amount: booking.grandTotal * 100, // Razorpay expects paise
      currency: dto.currency || 'INR',
      keyId: process.env.RAZORPAY_KEY_ID,
    };
  }

  // ============================================================
  // RAZORPAY — Verify signature (NEVER trust frontend)
  // ============================================================

  async verifyRazorpayPayment(dto: VerifyRazorpayDto, userId: string) {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = dto;

    // 1. Cryptographic signature verification
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    if (expectedSignature !== razorpaySignature) {
      this.logger.warn(`Invalid Razorpay signature for order ${razorpayOrderId}`);
      throw new BadRequestException('Payment verification failed: invalid signature');
    }

    // 2. Find payment by provider order ID
    const payment = await this.prisma.payment.findFirst({
      where: { providerOrderId: razorpayOrderId },
      include: { booking: true },
    });

    if (!payment) throw new NotFoundException('Payment record not found');
    if (payment.status === PaymentStatus.COMPLETED) {
      return { success: true, paymentId: payment.id, idempotent: true };
    }

    // 3. Update payment record
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.COMPLETED,
        providerPaymentId: razorpayPaymentId,
        providerSignature: razorpaySignature,
      },
    });

    // 4. Update booking status
    await this.prisma.booking.update({
      where: { id: payment.bookingId },
      data: { status: 'CONFIRMED', confirmedAt: new Date() },
    });

    // 5. Update show seats to BOOKED
    const bookingSeats = await this.prisma.bookingSeat.findMany({ where: { bookingId: payment.bookingId } });
    await this.prisma.showSeat.updateMany({
      where: { showId: payment.booking.showId, seatId: { in: bookingSeats.map((bs) => bs.seatId) } },
      data: { status: 'BOOKED' },
    });

    // 6. Publish payment completed event
    await this.publishPaymentEvent(
      KafkaEventType.PAYMENT_COMPLETED, payment.id, payment.bookingId,
      userId, payment.amount, PaymentProvider.RAZORPAY, PaymentStatus.COMPLETED,
      razorpayPaymentId,
    );

    this.logger.log(`Payment verified and booking confirmed: ${payment.bookingId}`);
    return { success: true, paymentId: payment.id, bookingId: payment.bookingId };
  }

  // ============================================================
  // STRIPE — Create payment intent
  // ============================================================

  async createStripePaymentIntent(dto: CreatePaymentDto, userId: string) {
    const booking = await this.getValidBooking(dto.bookingId, userId);

    const payment = await this.prisma.payment.create({
      data: {
        bookingId: dto.bookingId,
        userId,
        amount: booking.grandTotal,
        currency: dto.currency || 'usd',
        status: PaymentStatus.PENDING,
        provider: PaymentProvider.STRIPE,
      },
    });

    // In production: const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    // const intent = await stripe.paymentIntents.create({ amount: ..., currency: ..., metadata: { bookingId } });
    const mockClientSecret = `pi_${Date.now()}_secret_${Math.random().toString(36).substr(2, 9)}`;
    const mockIntentId = `pi_${Date.now()}`;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { providerOrderId: mockIntentId, status: PaymentStatus.PROCESSING },
    });

    return {
      paymentId: payment.id,
      clientSecret: mockClientSecret,
      amount: Math.round(booking.grandTotal * 100),
      currency: dto.currency || 'usd',
    };
  }

  // ============================================================
  // STRIPE — Webhook handler (NEVER trust client)
  // ============================================================

  async handleStripeWebhook(payload: Buffer, signature: string): Promise<void> {
    let event: any;

    // Verify webhook signature
    try {
      const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';
      const expectedSig = crypto
        .createHmac('sha256', webhookSecret)
        .update(payload)
        .digest('hex');

      if (!signature.includes(expectedSig)) {
        throw new Error('Invalid signature');
      }
      event = JSON.parse(payload.toString());
    } catch (err) {
      this.logger.error('Stripe webhook signature verification failed');
      throw new BadRequestException('Invalid webhook signature');
    }

    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handleStripePaymentSuccess(event.data.object);
        break;
      case 'payment_intent.payment_failed':
        await this.handleStripePaymentFailed(event.data.object);
        break;
      default:
        this.logger.log(`Unhandled Stripe event: ${event.type}`);
    }
  }

  // ============================================================
  // REFUND
  // ============================================================

  async initiateRefund(bookingId: string, userId: string, amount?: number) {
    const payment = await this.prisma.payment.findFirst({
      where: { bookingId, status: PaymentStatus.COMPLETED },
    });
    if (!payment) throw new NotFoundException('No completed payment found for this booking');

    const refundAmount = amount || payment.amount;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: refundAmount < payment.amount ? PaymentStatus.PARTIALLY_REFUNDED : PaymentStatus.REFUNDED,
        refundAmount,
        refundedAt: new Date(),
      },
    });

    await this.publishPaymentEvent(
      KafkaEventType.PAYMENT_REFUNDED, payment.id, bookingId,
      userId, refundAmount, payment.provider as PaymentProvider, PaymentStatus.REFUNDED,
    );

    return { refunded: true, refundAmount, bookingId };
  }

  // ============================================================
  // PRIVATE HELPERS
  // ============================================================

  private async getValidBooking(bookingId: string, userId: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.userId !== userId) throw new BadRequestException('Unauthorized');
    if (!['LOCKED', 'PAYMENT_PENDING'].includes(booking.status)) {
      throw new BadRequestException(`Cannot pay for booking in status: ${booking.status}`);
    }
    if (booking.expiresAt && booking.expiresAt < new Date()) {
      throw new BadRequestException('Booking session expired. Please re-select seats.');
    }
    return booking;
  }

  private async handleStripePaymentSuccess(intent: any) {
    const payment = await this.prisma.payment.findFirst({ where: { providerOrderId: intent.id } });
    if (!payment || payment.status === PaymentStatus.COMPLETED) return;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.COMPLETED, providerPaymentId: intent.id },
    });
    await this.prisma.booking.update({
      where: { id: payment.bookingId },
      data: { status: 'CONFIRMED', confirmedAt: new Date() },
    });
    this.logger.log(`Stripe payment succeeded for booking ${payment.bookingId}`);
  }

  private async handleStripePaymentFailed(intent: any) {
    const payment = await this.prisma.payment.findFirst({ where: { providerOrderId: intent.id } });
    if (!payment) return;
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.FAILED, failureReason: intent.last_payment_error?.message },
    });
    await this.prisma.booking.update({ where: { id: payment.bookingId }, data: { status: 'FAILED' } });
    await this.publishPaymentEvent(
      KafkaEventType.PAYMENT_FAILED, payment.id, payment.bookingId,
      payment.userId, payment.amount, PaymentProvider.STRIPE, PaymentStatus.FAILED,
    );
  }

  private async publishPaymentEvent(
    eventType: KafkaEventType, paymentId: string, bookingId: string,
    userId: string, amount: number, provider: PaymentProvider,
    status: PaymentStatus, providerPaymentId?: string, errorMessage?: string,
  ) {
    try {
      const payload: PaymentEventPayload = {
        paymentId, bookingId, userId, amount, currency: 'INR',
        provider, status, providerPaymentId, errorMessage,
      };
      await this.kafkaProducer.publish(
        KAFKA_TOPICS.PAYMENT_EVENTS,
        buildKafkaMessage(eventType, KAFKA_TOPICS.PAYMENT_EVENTS, payload),
        bookingId,
      );
    } catch (err) {
      this.logger.error('Failed to publish payment event', err);
    }
  }
}
