import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { RedisService, RedisKeys } from '@movie-ticket/redis';
import { KafkaProducerService, buildKafkaMessage, KAFKA_TOPICS } from '@movie-ticket/kafka';
import {
  SeatStatus,
  SeatAvailability,
  SeatLockInfo,
  KafkaEventType,
  SeatEventPayload,
} from '@movie-ticket/types';
import { PrismaService } from '../prisma/prisma.service';
import { LockSeatsDto, ReleaseSeatsDto } from './dto/inventory.dto';

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);
  private readonly DEFAULT_LOCK_TTL: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly kafkaProducer: KafkaProducerService,
  ) {
    this.DEFAULT_LOCK_TTL = parseInt(process.env.SEAT_LOCK_TTL_SECONDS || '600');
  }

  // ============================================================
  // LOCK SEATS — Atomic distributed lock using Redis SET NX EX
  // ============================================================

  async lockSeats(dto: LockSeatsDto): Promise<{
    lockToken: string;
    lockedSeats: string[];
    expiresAt: Date;
    ttl: number;
  }> {
    const { showId, seatIds, userId } = dto;
    const ttl = dto.ttlSeconds ?? this.DEFAULT_LOCK_TTL;
    if (!userId) {
      throw new BadRequestException('Authenticated user missing from seat lock request');
    }

    // 1. Validate show exists and is active
    const show = await this.prisma.show.findUnique({
      where: { id: showId, isActive: true },
    });
    if (!show) {
      throw new NotFoundException(`Show ${showId} not found or inactive`);
    }

    // 2. Validate all seats belong to show and are in DB as AVAILABLE
    const showSeats = await this.prisma.showSeat.findMany({
      where: { showId, seatId: { in: seatIds } },
      include: { seat: true },
    });

    if (showSeats.length !== seatIds.length) {
      throw new BadRequestException('One or more seats not found for this show');
    }

    const unavailableInDb = showSeats.filter((s) => s.status !== 'AVAILABLE');
    if (unavailableInDb.length > 0) {
      const ids = unavailableInDb.map((s) => s.seatId);
      throw new ConflictException(`Seats already booked: ${ids.join(', ')}`);
    }

    // 3. Generate unique lock token for this user's lock session
    const lockToken = `${userId}:${uuidv4()}`;
    const failedLocks: string[] = [];
    const acquiredKeys: string[] = [];

    // 4. Attempt to acquire Redis locks atomically for each seat
    for (const seatId of seatIds) {
      const lockKey = RedisKeys.seatLock(showId, seatId);
      const acquired = await this.redis.acquireLock(lockKey, lockToken, ttl);

      if (!acquired) {
        // Someone else holds this lock
        failedLocks.push(seatId);
      } else {
        acquiredKeys.push(lockKey);
      }
    }

    // 5. If ANY lock failed, release all acquired locks (rollback)
    if (failedLocks.length > 0) {
      await this.rollbackLocks(acquiredKeys, lockToken);
      throw new ConflictException(
        `Seats already locked by another user: ${failedLocks.join(', ')}. Please choose different seats.`,
      );
    }

    const expiresAt = new Date(Date.now() + ttl * 1000);

    // 6. Publish seat lock event for WebSocket broadcast
    await this.publishSeatEvent(showId, seatIds, SeatStatus.LOCKED, userId, lockToken);

    this.logger.log(
      `[LOCK] User ${userId} locked ${seatIds.length} seats for show ${showId}. Token: ${lockToken.split(':')[1]}`,
    );

    return {
      lockToken,
      lockedSeats: seatIds,
      expiresAt,
      ttl,
    };
  }

  // ============================================================
  // RELEASE SEATS — With ownership validation
  // ============================================================

  async releaseSeats(dto: ReleaseSeatsDto): Promise<{ released: string[]; failed: string[] }> {
    const { showId, seatIds, lockToken, userId } = dto;
    if (!userId) {
      throw new BadRequestException('Authenticated user missing from seat release request');
    }

    // Validate token belongs to this user
    if (!lockToken.startsWith(`${userId}:`)) {
      throw new ForbiddenException('Lock token does not belong to this user');
    }

    const released: string[] = [];
    const failed: string[] = [];

    for (const seatId of seatIds) {
      const lockKey = RedisKeys.seatLock(showId, seatId);
      const wasReleased = await this.redis.releaseLock(lockKey, lockToken);

      if (wasReleased) {
        released.push(seatId);
      } else {
        failed.push(seatId);
      }
    }

    if (released.length > 0) {
      await this.publishSeatEvent(showId, released, SeatStatus.AVAILABLE, userId);
      this.logger.log(`[RELEASE] ${released.length} seats released for show ${showId}`);
    }

    return { released, failed };
  }

  // ============================================================
  // GET AVAILABILITY — Merged Redis + DB view
  // ============================================================

  async getShowAvailability(showId: string): Promise<{
    showId: string;
    totalSeats: number;
    availableSeats: number;
    lockedSeats: number;
    bookedSeats: number;
    seats: SeatAvailability[];
  }> {
    const show = await this.prisma.show.findUnique({
      where: { id: showId },
    });
    if (!show) throw new NotFoundException(`Show ${showId} not found`);

    // Get all show seats from DB
    const showSeats = await this.prisma.showSeat.findMany({
      where: { showId },
      include: {
        seat: {
          select: { id: true, row: true, column: true, seatType: true, seatNumber: true },
        },
      },
    });

    // Check Redis for live lock status
    const availability: SeatAvailability[] = await Promise.all(
      showSeats.map(async (ss) => {
        const lockKey = RedisKeys.seatLock(showId, ss.seatId);
        const lockOwner = await this.redis.getLockOwner(lockKey);
        const lockTtl = lockOwner ? await this.redis.ttl(lockKey) : -1;

        let status: SeatStatus;
        let lockExpiresAt: Date | undefined;

        if (ss.status === 'BOOKED') {
          status = SeatStatus.BOOKED;
        } else if (lockOwner) {
          status = SeatStatus.LOCKED;
          lockExpiresAt = new Date(Date.now() + lockTtl * 1000);
        } else {
          status = SeatStatus.AVAILABLE;
        }

        return {
          seatId: ss.seatId,
          row: ss.seat.row,
          column: ss.seat.column,
          seatType: ss.seat.seatType as any,
          price: ss.price,
          status,
          lockExpiresAt,
        };
      }),
    );

    const totalSeats = availability.length;
    const availableSeats = availability.filter((s) => s.status === SeatStatus.AVAILABLE).length;
    const lockedSeats = availability.filter((s) => s.status === SeatStatus.LOCKED).length;
    const bookedSeats = availability.filter((s) => s.status === SeatStatus.BOOKED).length;

    return { showId, totalSeats, availableSeats, lockedSeats, bookedSeats, seats: availability };
  }

  // ============================================================
  // CONFIRM SEATS — Called after successful payment
  // ============================================================

  async confirmSeats(
    showId: string,
    seatIds: string[],
    lockToken: string,
    bookingId: string,
  ): Promise<void> {
    // Validate lock ownership before confirming
    for (const seatId of seatIds) {
      const lockKey = RedisKeys.seatLock(showId, seatId);
      const owner = await this.redis.getLockOwner(lockKey);
      if (owner !== lockToken) {
        throw new ForbiddenException(`Lock expired or invalid for seat ${seatId}`);
      }
    }

    // Mark seats as BOOKED in DB (within transaction)
    await this.prisma.$transaction(async (tx) => {
      await tx.showSeat.updateMany({
        where: { showId, seatId: { in: seatIds } },
        data: { status: 'BOOKED' },
      });
    });

    // Release Redis locks (seats are now permanently booked in DB)
    await Promise.all(
      seatIds.map((seatId) =>
        this.redis.releaseLock(RedisKeys.seatLock(showId, seatId), lockToken),
      ),
    );

    // Publish final seat booked event
    await this.publishSeatEvent(showId, seatIds, SeatStatus.BOOKED);

    this.logger.log(`[CONFIRM] ${seatIds.length} seats confirmed for booking ${bookingId}`);
  }

  // ============================================================
  // VALIDATE LOCK — Check if lock is still valid and owned
  // ============================================================

  async validateLock(
    showId: string,
    seatIds: string[],
    lockToken: string,
  ): Promise<{ valid: boolean; invalidSeats: string[] }> {
    const invalidSeats: string[] = [];

    for (const seatId of seatIds) {
      const lockKey = RedisKeys.seatLock(showId, seatId);
      const owner = await this.redis.getLockOwner(lockKey);
      if (owner !== lockToken) {
        invalidSeats.push(seatId);
      }
    }

    return {
      valid: invalidSeats.length === 0,
      invalidSeats,
    };
  }

  // ============================================================
  // EXTEND LOCK TTL
  // ============================================================

  async extendLock(
    showId: string,
    seatIds: string[],
    lockToken: string,
    additionalSeconds: number,
  ): Promise<{ extended: boolean }> {
    for (const seatId of seatIds) {
      const lockKey = RedisKeys.seatLock(showId, seatId);
      const extended = await this.redis.extendLock(lockKey, lockToken, additionalSeconds);
      if (!extended) {
        return { extended: false };
      }
    }
    return { extended: true };
  }

  // ============================================================
  // PRIVATE HELPERS
  // ============================================================

  private async rollbackLocks(lockKeys: string[], lockToken: string): Promise<void> {
    await Promise.all(lockKeys.map((key) => this.redis.releaseLock(key, lockToken)));
  }

  private async publishSeatEvent(
    showId: string,
    seatIds: string[],
    status: SeatStatus,
    userId?: string,
    lockToken?: string,
  ): Promise<void> {
    try {
      const payload: SeatEventPayload = { showId, seatIds, status, userId, lockToken };
      const message = buildKafkaMessage<SeatEventPayload>(
        status === SeatStatus.LOCKED
          ? KafkaEventType.SEAT_LOCKED
          : status === SeatStatus.BOOKED
          ? KafkaEventType.SEAT_BOOKED
          : KafkaEventType.SEAT_RELEASED,
        KAFKA_TOPICS.SEAT_EVENTS,
        payload,
      );
      await this.kafkaProducer.publish(KAFKA_TOPICS.SEAT_EVENTS, message, showId);
    } catch (err) {
      // Non-critical: don't fail the operation if Kafka is down
      this.logger.error('Failed to publish seat event', err);
    }
  }
}
