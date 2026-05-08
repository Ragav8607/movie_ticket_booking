import {
  Injectable, BadRequestException, ConflictException,
  NotFoundException, Logger, InternalServerErrorException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService, RedisKeys } from '@movie-ticket/redis';
import { KafkaProducerService, buildKafkaMessage, KAFKA_TOPICS } from '@movie-ticket/kafka';
import {
  BookingStatus, KafkaEventType, BookingEventPayload, PaymentStatus,
} from '@movie-ticket/types';
import { CreateBookingDto, CancelBookingDto } from './dto/booking.dto';

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly kafkaProducer: KafkaProducerService,
  ) {}

  // ============================================================
  // CREATE BOOKING — with idempotency + transaction safety
  // ============================================================

  async createBooking(dto: CreateBookingDto, userId: string) {
    const { showId, seatIds, lockToken, idempotencyKey } = dto;

    // 1. Idempotency check — prevent duplicate submissions
    const idempKey = RedisKeys.idempotency(idempotencyKey);
    const existingResponse = await this.redis.getJson<any>(idempKey);
    if (existingResponse) {
      this.logger.log(`Idempotent request: ${idempotencyKey}`);
      return existingResponse;
    }

    // 2. Validate show
    const show = await this.prisma.show.findUnique({
      where: { id: showId, isActive: true },
      include: { movie: { select: { title: true } } },
    });
    if (!show) throw new NotFoundException(`Show ${showId} not found`);

    // 3. Validate seats belong to show and are AVAILABLE in DB
    const showSeats = await this.prisma.showSeat.findMany({
      where: { showId, seatId: { in: seatIds }, status: 'AVAILABLE' },
      include: { seat: true },
    });
    if (showSeats.length !== seatIds.length) {
      throw new ConflictException('One or more seats are no longer available');
    }

    // 4. Verify Redis lock ownership
    for (const seatId of seatIds) {
      const owner = await this.redis.getLockOwner(RedisKeys.seatLock(showId, seatId));
      if (owner !== lockToken) {
        throw new BadRequestException(`Seat lock expired or invalid for seat ${seatId}. Please re-select.`);
      }
    }

    // 5. Calculate amounts
    const seatTotal = showSeats.reduce((sum, ss) => sum + ss.price, 0);
    const convenienceFee = Math.round(seatTotal * 0.02 * 100) / 100;
    const taxes = Math.round(seatTotal * 0.18 * 100) / 100;
    const grandTotal = seatTotal + convenienceFee + taxes;

    // 6. Create booking + booking seats in a transaction
    const booking = await this.prisma.$transaction(async (tx) => {
      const b = await tx.booking.create({
        data: {
          userId,
          showId,
          status: BookingStatus.LOCKED,
          totalAmount: seatTotal,
          convenienceFee,
          taxes,
          grandTotal,
          idempotencyKey,
          lockToken,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 min payment window
          bookingSeats: {
            create: showSeats.map((ss) => ({
              seatId: ss.seatId,
              price: ss.price,
            })),
          },
        },
        include: { bookingSeats: { include: { seat: true } }, show: { include: { movie: true, screen: { include: { theater: true } } } } },
      });
      return b;
    });

    // 7. Publish booking event to Kafka
    const payload: BookingEventPayload = {
      bookingId: booking.id,
      userId,
      showId,
      seatIds,
      totalAmount: grandTotal,
      status: BookingStatus.LOCKED,
      idempotencyKey,
    };
    await this.kafkaProducer.publish(
      KAFKA_TOPICS.BOOKING_EVENTS,
      buildKafkaMessage(KafkaEventType.BOOKING_CREATED, KAFKA_TOPICS.BOOKING_EVENTS, payload),
      booking.id,
    );

    // 8. Cache idempotency response (30 min)
    const response = {
      bookingId: booking.id,
      bookingRef: booking.bookingRef,
      status: booking.status,
      totalAmount: booking.totalAmount,
      grandTotal: booking.grandTotal,
      convenienceFee: booking.convenienceFee,
      taxes: booking.taxes,
      expiresAt: booking.expiresAt,
      seats: booking.bookingSeats.map((bs) => ({
        seatId: bs.seatId,
        row: bs.seat.row,
        column: bs.seat.column,
        price: bs.price,
      })),
    };
    await this.redis.setJson(idempKey, response, 1800);

    this.logger.log(`Booking created: ${booking.id} for user ${userId}`);
    return response;
  }

  // ============================================================
  // CONFIRM BOOKING — called after payment success
  // ============================================================

  async confirmBooking(bookingId: string, paymentId: string): Promise<void> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { bookingSeats: true },
    });

    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status === BookingStatus.CONFIRMED) return; // idempotent

    await this.prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: bookingId },
        data: { status: BookingStatus.CONFIRMED, confirmedAt: new Date() },
      });
      await tx.showSeat.updateMany({
        where: { showId: booking.showId, seatId: { in: booking.bookingSeats.map((bs) => bs.seatId) } },
        data: { status: 'BOOKED' },
      });
    });

    // Publish confirmed event
    const payload: BookingEventPayload = {
      bookingId,
      userId: booking.userId,
      showId: booking.showId,
      seatIds: booking.bookingSeats.map((bs) => bs.seatId),
      totalAmount: booking.grandTotal,
      status: BookingStatus.CONFIRMED,
      idempotencyKey: booking.idempotencyKey,
    };
    await this.kafkaProducer.publish(
      KAFKA_TOPICS.BOOKING_EVENTS,
      buildKafkaMessage(KafkaEventType.BOOKING_CONFIRMED, KAFKA_TOPICS.BOOKING_EVENTS, payload),
      bookingId,
    );
    this.logger.log(`Booking confirmed: ${bookingId}`);
  }

  // ============================================================
  // CANCEL BOOKING
  // ============================================================

  async cancelBooking(bookingId: string, userId: string, dto: CancelBookingDto) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { bookingSeats: true },
    });

    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.userId !== userId) throw new BadRequestException('Unauthorized');
    if ([BookingStatus.CANCELLED, BookingStatus.REFUNDED].includes(booking.status as BookingStatus)) {
      throw new ConflictException('Booking already cancelled');
    }
    if (booking.status === BookingStatus.CONFIRMED) {
      // Confirmed bookings need refund flow
      return this.initiateRefundFlow(booking, dto.reason);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: BookingStatus.CANCELLED,
          cancelledAt: new Date(),
          cancellationReason: dto.reason,
        },
      });
      // Release seats back to AVAILABLE
      await tx.showSeat.updateMany({
        where: { showId: booking.showId, seatId: { in: booking.bookingSeats.map((bs) => bs.seatId) } },
        data: { status: 'AVAILABLE' },
      });
    });

    const payload: BookingEventPayload = {
      bookingId,
      userId: booking.userId,
      showId: booking.showId,
      seatIds: booking.bookingSeats.map((bs) => bs.seatId),
      totalAmount: booking.grandTotal,
      status: BookingStatus.CANCELLED,
      idempotencyKey: booking.idempotencyKey,
    };
    await this.kafkaProducer.publish(
      KAFKA_TOPICS.BOOKING_EVENTS,
      buildKafkaMessage(KafkaEventType.BOOKING_CANCELLED, KAFKA_TOPICS.BOOKING_EVENTS, payload),
      bookingId,
    );

    return { bookingId, status: BookingStatus.CANCELLED };
  }

  // ============================================================
  // GET BOOKING
  // ============================================================

  async getBooking(bookingId: string, userId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        bookingSeats: { include: { seat: true } },
        show: { include: { movie: true, screen: { include: { theater: true } } } },
        payments: { select: { status: true, provider: true, amount: true } },
      },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.userId !== userId) throw new BadRequestException('Unauthorized');
    return booking;
  }

  async getUserBookings(userId: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const [bookings, total] = await Promise.all([
      this.prisma.booking.findMany({
        where: { userId },
        include: { show: { include: { movie: { select: { title: true, posterUrl: true } } } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.booking.count({ where: { userId } }),
    ]);
    return { data: bookings, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  private async initiateRefundFlow(booking: any, reason?: string) {
    await this.prisma.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.CANCELLED, cancelledAt: new Date(), cancellationReason: reason },
    });
    await this.kafkaProducer.publish(
      KAFKA_TOPICS.PAYMENT_EVENTS,
      buildKafkaMessage(KafkaEventType.PAYMENT_REFUNDED, KAFKA_TOPICS.PAYMENT_EVENTS, {
        bookingId: booking.id, userId: booking.userId, amount: booking.grandTotal,
      }),
      booking.id,
    );
    return { bookingId: booking.id, status: BookingStatus.CANCELLED, refundInitiated: true };
  }
}
