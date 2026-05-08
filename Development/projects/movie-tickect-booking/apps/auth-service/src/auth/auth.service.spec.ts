import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '@movie-ticket/redis';
import * as bcrypt from 'bcrypt';

// ────────────────────────────────────────────────────────────
// Mock factories
// ────────────────────────────────────────────────────────────

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  refreshToken: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
};

const mockJwt = {
  signAsync: jest.fn().mockResolvedValue('mock-token'),
};

const mockConfig = {
  get: jest.fn((key: string, defaultVal?: string) => {
    const vals: Record<string, string> = {
      BCRYPT_ROUNDS: '10',
      OTP_TTL_SECONDS: '300',
      JWT_SECRET: 'test-secret-at-least-32-chars-long-123',
      JWT_REFRESH_SECRET: 'test-refresh-secret-at-least-32-chars',
      JWT_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
    };
    return vals[key] ?? defaultVal;
  }),
};

const mockRedis = {
  set: jest.fn(),
  get: jest.fn(),
  del: jest.fn(),
  setJson: jest.fn(),
};

// ────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
        { provide: RedisService, useValue: mockRedis },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jest.clearAllMocks();
  });

  // ────────────────────────────────────────────────
  // SIGNUP
  // ────────────────────────────────────────────────

  describe('signup', () => {
    const signupDto = {
      email: 'test@example.com',
      firstName: 'John',
      lastName: 'Doe',
      password: 'SecurePass123!',
    };

    it('should create user and return tokens', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: signupDto.email,
        role: 'USER',
      });
      mockPrisma.refreshToken.create.mockResolvedValue({});
      mockRedis.setJson.mockResolvedValue(undefined);

      const result = await service.signup(signupDto);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(mockPrisma.user.create).toHaveBeenCalledTimes(1);
    });

    it('should throw ConflictException if email exists', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });

      await expect(service.signup(signupDto)).rejects.toThrow(ConflictException);
    });
  });

  // ────────────────────────────────────────────────
  // LOGIN
  // ────────────────────────────────────────────────

  describe('login', () => {
    it('should return tokens for valid credentials', async () => {
      const hashedPassword = await bcrypt.hash('SecurePass123!', 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        passwordHash: hashedPassword,
        role: 'USER',
        isActive: true,
      });
      mockPrisma.refreshToken.create.mockResolvedValue({});
      mockRedis.setJson.mockResolvedValue(undefined);

      const result = await service.login({
        email: 'test@example.com',
        password: 'SecurePass123!',
      });

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
    });

    it('should throw UnauthorizedException for wrong password', async () => {
      const hashedPassword = await bcrypt.hash('CorrectPass123!', 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        passwordHash: hashedPassword,
        role: 'USER',
        isActive: true,
      });

      await expect(
        service.login({ email: 'test@example.com', password: 'WrongPass123!' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if user not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'ghost@example.com', password: 'Pass123!' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for inactive user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        isActive: false,
        passwordHash: 'hash',
      });

      await expect(
        service.login({ email: 'test@example.com', password: 'Pass123!' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  // ────────────────────────────────────────────────
  // LOGOUT
  // ────────────────────────────────────────────────

  describe('logout', () => {
    it('should revoke refresh token and clear session', async () => {
      mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      mockRedis.del.mockResolvedValue(1);

      await service.logout('user-1', 'some-refresh-token');

      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', token: 'some-refresh-token', isRevoked: false },
        data: { isRevoked: true },
      });
      expect(mockRedis.del).toHaveBeenCalled();
    });
  });

  // ────────────────────────────────────────────────
  // OTP
  // ────────────────────────────────────────────────

  describe('verifyOtp', () => {
    it('should verify correct OTP and mark email as verified', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'test@example.com' });
      mockRedis.get.mockResolvedValue('123456');
      mockPrisma.user.update.mockResolvedValue({});
      mockRedis.del.mockResolvedValue(1);

      const result = await service.verifyOtp('test@example.com', '123456');
      expect(result.verified).toBe(true);
    });

    it('should reject wrong OTP', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
      mockRedis.get.mockResolvedValue('999999');

      await expect(service.verifyOtp('test@example.com', '123456')).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});

// Need to import BadRequestException
import { BadRequestException } from '@nestjs/common';
