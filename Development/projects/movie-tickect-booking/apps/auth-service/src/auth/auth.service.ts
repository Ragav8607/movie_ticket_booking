import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService, RedisKeys } from '@movie-ticket/redis';
import { AuthTokens, JwtPayload, UserRole } from '@movie-ticket/types';
import { SignupDto, LoginDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly BCRYPT_ROUNDS: number;
  private readonly OTP_TTL: number;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private redisService: RedisService,
  ) {
    this.BCRYPT_ROUNDS = parseInt(this.configService.get('BCRYPT_ROUNDS', '12'));
    this.OTP_TTL = parseInt(this.configService.get('OTP_TTL_SECONDS', '300'));
  }

  // ============================================================
  // SIGNUP
  // ============================================================

  async signup(dto: SignupDto): Promise<AuthTokens> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.BCRYPT_ROUNDS);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        passwordHash,
        phone: dto.phone,
        role: UserRole.USER,
      },
    });

    this.logger.log(`New user registered: ${user.email} (${user.id})`);
    return this.generateAndStoreTokens(user.id, user.email, user.role as UserRole);
  }

  // ============================================================
  // LOGIN
  // ============================================================

  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    this.logger.log(`User logged in: ${user.email}`);
    return this.generateAndStoreTokens(user.id, user.email, user.role as UserRole);
  }

  // ============================================================
  // REFRESH TOKEN
  // ============================================================

  async refreshTokens(userId: string, oldRefreshToken: string): Promise<AuthTokens> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { token: oldRefreshToken },
      include: { user: true },
    });

    if (!stored || stored.isRevoked || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (stored.userId !== userId) {
      throw new UnauthorizedException('Token mismatch');
    }

    // Revoke old token (rotation strategy)
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { isRevoked: true },
    });

    return this.generateAndStoreTokens(
      stored.user.id,
      stored.user.email,
      stored.user.role as UserRole,
    );
  }

  // ============================================================
  // LOGOUT
  // ============================================================

  async logout(userId: string, refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        token: refreshToken,
        isRevoked: false,
      },
      data: { isRevoked: true },
    });

    // Clear any cached session
    await this.redisService.del(RedisKeys.session(userId));
    this.logger.log(`User logged out: ${userId}`);
  }

  // ============================================================
  // OTP
  // ============================================================

  async sendOtp(email: string): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      // Don't reveal if user exists
      return { message: 'If the email exists, OTP has been sent' };
    }

    const otp = this.generateOtp();
    const key = RedisKeys.otp(user.id, 'email-verify');
    await this.redisService.set(key, otp, this.OTP_TTL);

    // In production: send via email
    this.logger.log(`OTP for ${email}: ${otp} (dev mode)`);

    return { message: 'If the email exists, OTP has been sent' };
  }

  async verifyOtp(email: string, otp: string): Promise<{ verified: boolean }> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new BadRequestException('Invalid OTP');
    }

    const key = RedisKeys.otp(user.id, 'email-verify');
    const storedOtp = await this.redisService.get(key);

    if (!storedOtp || storedOtp !== otp) {
      throw new BadRequestException('Invalid or expired OTP');
    }

    await this.redisService.del(key);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { isEmailVerified: true },
    });

    return { verified: true };
  }

  // ============================================================
  // HELPERS
  // ============================================================

  private async generateAndStoreTokens(
    userId: string,
    email: string,
    role: UserRole,
  ): Promise<AuthTokens> {
    const payload: JwtPayload = { sub: userId, email, role };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.configService.get('JWT_SECRET'),
        expiresIn: this.configService.get('JWT_EXPIRES_IN', '15m'),
      }),
      this.jwtService.signAsync(payload, {
        secret: this.configService.get('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get('JWT_REFRESH_EXPIRES_IN', '7d'),
      }),
    ]);

    const refreshExpiresInDays = 7;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + refreshExpiresInDays);

    await this.prisma.refreshToken.create({
      data: {
        token: refreshToken,
        userId,
        expiresAt,
      },
    });

    // Cache user session in Redis for fast validation
    await this.redisService.setJson(
      RedisKeys.session(userId),
      { userId, email, role },
      900, // 15 minutes
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: 900,
    };
  }

  private generateOtp(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  async validateUser(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId, isActive: true },
      select: { id: true, email: true, role: true, firstName: true, lastName: true },
    });
  }
}
