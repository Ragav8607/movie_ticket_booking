import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        phone: true, role: true, profilePicture: true, dateOfBirth: true,
        isEmailVerified: true, isPhoneVerified: true, createdAt: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateProfile(userId: string, dto: any) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        profilePicture: dto.profilePicture,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
      },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        phone: true, profilePicture: true, dateOfBirth: true,
      },
    });
  }

  async getBookingHistory(userId: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const [bookings, total] = await Promise.all([
      this.prisma.booking.findMany({
        where: { userId },
        include: {
          show: { include: { movie: { select: { title: true, posterUrl: true, duration: true } }, screen: { include: { theater: { select: { name: true, city: true } } } } } },
          bookingSeats: { include: { seat: { select: { row: true, column: true, seatType: true } } } },
          payments: { select: { status: true, amount: true, provider: true, createdAt: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.booking.count({ where: { userId } }),
    ]);
    return { data: bookings, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getFavorites(userId: string) {
    return this.prisma.favoriteMovie.findMany({
      where: { userId },
      include: { movie: { select: { id: true, title: true, posterUrl: true, rating: true, genres: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async toggleFavorite(userId: string, movieId: string) {
    const existing = await this.prisma.favoriteMovie.findUnique({ where: { userId_movieId: { userId, movieId } } });
    if (existing) {
      await this.prisma.favoriteMovie.delete({ where: { id: existing.id } });
      return { favorited: false, movieId };
    }
    await this.prisma.favoriteMovie.create({ data: { userId, movieId } });
    return { favorited: true, movieId };
  }
}
