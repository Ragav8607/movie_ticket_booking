import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ShowsService {
  constructor(private prisma: PrismaService) {}

  async findAll(movieId?: string, city?: string, date?: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const where: any = { isActive: true, status: 'SCHEDULED' };

    if (movieId) where.movieId = movieId;
    if (date) {
      const d = new Date(date);
      where.startTime = { gte: new Date(d.setHours(0,0,0,0)), lte: new Date(d.setHours(23,59,59,999)) };
    }
    if (city) where.screen = { theater: { city: { contains: city, mode: 'insensitive' } } };

    const [data, total] = await Promise.all([
      this.prisma.show.findMany({
        where,
        include: {
          movie: { select: { id: true, title: true, duration: true, posterUrl: true, genres: true, language: true } },
          screen: { include: { theater: { select: { id: true, name: true, city: true, address: true } } } },
          showSeats: { select: { status: true } },
        },
        orderBy: { startTime: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.show.count({ where }),
    ]);

    const enriched = data.map((show) => ({
      ...show,
      availableSeats: show.showSeats.filter((s) => s.status === 'AVAILABLE').length,
      totalSeats: show.showSeats.length,
    }));

    return { data: enriched, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string) {
    const show = await this.prisma.show.findUnique({
      where: { id },
      include: {
        movie: true,
        screen: { include: { theater: true, seats: true } },
        showSeats: { include: { seat: true }, orderBy: [{ seat: { row: 'asc' } }, { seat: { column: 'asc' } }] },
      },
    });
    if (!show) throw new NotFoundException(`Show ${id} not found`);
    return show;
  }

  async create(dto: any) {
    const screen = await this.prisma.screen.findUnique({ where: { id: dto.screenId }, include: { seats: true } });
    if (!screen) throw new NotFoundException('Screen not found');

    // Validate no overlapping shows
    const overlap = await this.prisma.show.findFirst({
      where: {
        screenId: dto.screenId, isActive: true, status: { in: ['SCHEDULED', 'ONGOING'] },
        OR: [
          { startTime: { gte: new Date(dto.startTime), lt: new Date(dto.endTime) } },
          { endTime: { gt: new Date(dto.startTime), lte: new Date(dto.endTime) } },
        ],
      },
    });
    if (overlap) throw new BadRequestException(`Screen already has a show at this time (${overlap.id})`);

    // Create show with show seats for dynamic pricing
    const show = await this.prisma.show.create({
      data: {
        movieId: dto.movieId,
        screenId: dto.screenId,
        startTime: new Date(dto.startTime),
        endTime: new Date(dto.endTime),
        language: dto.language,
        format: dto.format || '2D',
        basePrice: dto.basePrice,
        showSeats: {
          create: screen.seats.map((seat: any) => ({
            seatId: seat.id,
            price: this.calculateSeatPrice(dto.basePrice, seat.seatType),
            status: 'AVAILABLE',
          })),
        },
      },
      include: { showSeats: { select: { seatId: true, price: true, status: true } } },
    });

    return show;
  }

  private calculateSeatPrice(basePrice: number, seatType: string): number {
    const multipliers: Record<string, number> = {
      STANDARD: 1.0,
      PREMIUM: 1.5,
      RECLINER: 2.0,
      VIP: 2.5,
    };
    return basePrice * (multipliers[seatType] || 1.0);
  }
}
