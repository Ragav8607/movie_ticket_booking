import { Test, TestingModule } from '@nestjs/testing';
import { InventoryService } from './inventory.service';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '@movie-ticket/redis';
import { KafkaProducerService } from '@movie-ticket/kafka';

const mockPrisma: {
  show: { findUnique: jest.Mock };
  showSeat: { findMany: jest.Mock; updateMany: jest.Mock };
  $transaction: jest.Mock;
} = {
  show: { findUnique: jest.fn() },
  showSeat: { findMany: jest.fn(), updateMany: jest.fn() },
  $transaction: jest.fn((fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma)),
};

const mockRedis = {
  acquireLock: jest.fn(),
  releaseLock: jest.fn(),
  getLockOwner: jest.fn(),
  extendLock: jest.fn(),
  ttl: jest.fn(),
};

const mockKafka = { publish: jest.fn(), connect: jest.fn() };

describe('InventoryService', () => {
  let service: InventoryService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RedisService, useValue: mockRedis },
        { provide: KafkaProducerService, useValue: mockKafka },
      ],
    }).compile();
    service = module.get<InventoryService>(InventoryService);
    jest.clearAllMocks();
  });

  describe('lockSeats', () => {
    const dto = { showId: 'show-1', seatIds: ['s1', 's2'], userId: 'user-1' };

    it('should lock available seats and return lockToken', async () => {
      mockPrisma.show.findUnique.mockResolvedValue({ id: 'show-1', isActive: true });
      mockPrisma.showSeat.findMany.mockResolvedValue([
        { seatId: 's1', status: 'AVAILABLE', seat: {} },
        { seatId: 's2', status: 'AVAILABLE', seat: {} },
      ]);
      mockRedis.acquireLock.mockResolvedValue(true);
      mockKafka.publish.mockResolvedValue(undefined);

      const result = await service.lockSeats(dto);

      expect(result.lockToken).toContain('user-1:');
      expect(result.lockedSeats).toEqual(['s1', 's2']);
      expect(mockRedis.acquireLock).toHaveBeenCalledTimes(2);
    });

    it('should rollback all locks if one seat is already locked', async () => {
      mockPrisma.show.findUnique.mockResolvedValue({ id: 'show-1', isActive: true });
      mockPrisma.showSeat.findMany.mockResolvedValue([
        { seatId: 's1', status: 'AVAILABLE', seat: {} },
        { seatId: 's2', status: 'AVAILABLE', seat: {} },
      ]);
      // s1 acquired, s2 fails
      mockRedis.acquireLock
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);
      mockRedis.releaseLock.mockResolvedValue(true);

      await expect(service.lockSeats(dto)).rejects.toThrow(ConflictException);
      // Rollback: release s1
      expect(mockRedis.releaseLock).toHaveBeenCalledTimes(1);
    });

    it('should throw NotFoundException for invalid show', async () => {
      mockPrisma.show.findUnique.mockResolvedValue(null);
      await expect(service.lockSeats(dto)).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException for already-booked seats in DB', async () => {
      mockPrisma.show.findUnique.mockResolvedValue({ id: 'show-1', isActive: true });
      mockPrisma.showSeat.findMany.mockResolvedValue([
        { seatId: 's1', status: 'BOOKED', seat: {} },
        { seatId: 's2', status: 'AVAILABLE', seat: {} },
      ]);
      await expect(service.lockSeats(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('releaseSeats', () => {
    it('should release owned locks', async () => {
      mockRedis.releaseLock.mockResolvedValue(true);
      mockKafka.publish.mockResolvedValue(undefined);

      const result = await service.releaseSeats({
        showId: 'show-1',
        seatIds: ['s1'],
        lockToken: 'user-1:abc-123',
        userId: 'user-1',
      });

      expect(result.released).toContain('s1');
      expect(result.failed).toHaveLength(0);
    });

    it('should throw ForbiddenException if token does not match userId', async () => {
      await expect(
        service.releaseSeats({
          showId: 'show-1',
          seatIds: ['s1'],
          lockToken: 'other-user:abc',
          userId: 'user-1',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('validateLock', () => {
    it('should return valid=true when all locks are owned', async () => {
      const token = 'user-1:token-abc';
      mockRedis.getLockOwner.mockResolvedValue(token);

      const result = await service.validateLock('show-1', ['s1', 's2'], token);
      expect(result.valid).toBe(true);
      expect(result.invalidSeats).toHaveLength(0);
    });

    it('should return invalid seats when lock expired', async () => {
      mockRedis.getLockOwner.mockResolvedValue(null);

      const result = await service.validateLock('show-1', ['s1'], 'user-1:token');
      expect(result.valid).toBe(false);
      expect(result.invalidSeats).toContain('s1');
    });
  });
});
