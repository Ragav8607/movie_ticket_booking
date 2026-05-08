import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TheatersService {
  constructor(private prisma: PrismaService) {}

  async findAll(city?: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const where: any = { isActive: true };
    if (city) where.city = { contains: city, mode: 'insensitive' };

    const [data, total] = await Promise.all([
      this.prisma.theater.findMany({ where, include: { screens: { select: { id: true, name: true, capacity: true, screenType: true } } }, skip, take: limit }),
      this.prisma.theater.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string) {
    const theater = await this.prisma.theater.findUnique({
      where: { id },
      include: { screens: { include: { seats: true } } },
    });
    if (!theater) throw new NotFoundException(`Theater ${id} not found`);
    return theater;
  }

  async create(dto: any) {
    return this.prisma.theater.create({
      data: {
        name: dto.name, address: dto.address, city: dto.city, state: dto.state,
        pincode: dto.pincode, amenities: dto.amenities || [],
        latitude: dto.latitude, longitude: dto.longitude,
      },
    });
  }

  async createScreen(theaterId: string, dto: any) {
    await this.findOne(theaterId);
    return this.prisma.screen.create({
      data: {
        theaterId, name: dto.name,
        capacity: dto.capacity, screenType: dto.screenType || 'STANDARD',
        seats: {
          create: this.generateSeats(dto.rows || 10, dto.seatsPerRow || 15, dto.seatTypes),
        },
      },
      include: { seats: true },
    });
  }

  async getShowsByTheater(theaterId: string, date?: string) {
    const startOfDay = date ? new Date(date) : new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(startOfDay);
    endOfDay.setHours(23, 59, 59, 999);

    return this.prisma.show.findMany({
      where: {
        screen: { theaterId },
        startTime: { gte: startOfDay, lte: endOfDay },
        isActive: true, status: 'SCHEDULED',
      },
      include: { movie: { select: { title: true, duration: true, posterUrl: true } }, screen: { select: { name: true, screenType: true } } },
      orderBy: { startTime: 'asc' },
    });
  }

  private generateSeats(rows: number, seatsPerRow: number, seatTypes?: any): any[] {
    const seats = [];
    const rowLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let r = 0; r < rows; r++) {
      for (let c = 1; c <= seatsPerRow; c++) {
        const row = rowLetters[r];
        const seatType = seatTypes?.[row] || (r >= rows - 2 ? 'VIP' : r >= rows - 4 ? 'PREMIUM' : 'STANDARD');
        seats.push({ row, column: c, seatNumber: `${row}${c}`, seatType });
      }
    }
    return seats;
  }
}
