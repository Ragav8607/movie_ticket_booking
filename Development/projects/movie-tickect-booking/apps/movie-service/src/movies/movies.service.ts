import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMovieDto, UpdateMovieDto, MovieQueryDto } from './dto/movie.dto';

@Injectable()
export class MoviesService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: MovieQueryDto) {
    const { page = 1, limit = 20, genre, language, search, sortBy = 'createdAt', sortOrder = 'desc' } = query;
    const skip = (page - 1) * limit;

    const where: any = { isActive: true };
    if (genre) where.genres = { has: genre };
    if (language) where.language = { has: language };
    if (search) where.title = { contains: search, mode: 'insensitive' };

    const [data, total] = await Promise.all([
      this.prisma.movie.findMany({
        where,
        include: { cast: { take: 5 } },
        orderBy: { [sortBy]: sortOrder },
        skip,
        take: +limit,
      }),
      this.prisma.movie.count({ where }),
    ]);

    return { data, total, page: +page, limit: +limit, totalPages: Math.ceil(total / +limit) };
  }

  async findOne(id: string) {
    const movie = await this.prisma.movie.findUnique({
      where: { id },
      include: {
        cast: true,
        shows: {
          where: { isActive: true, startTime: { gte: new Date() }, status: 'SCHEDULED' },
          include: { screen: { include: { theater: true } } },
          orderBy: { startTime: 'asc' },
          take: 20,
        },
      },
    });
    if (!movie) throw new NotFoundException(`Movie ${id} not found`);
    return movie;
  }

  async getTrending() {
    return this.prisma.movie.findMany({
      where: { isActive: true },
      orderBy: { rating: 'desc' },
      take: 10,
      include: { cast: { take: 3 } },
    });
  }

  async create(dto: CreateMovieDto) {
    return this.prisma.movie.create({
      data: {
        title: dto.title,
        description: dto.description,
        releaseDate: dto.releaseDate ? new Date(dto.releaseDate) : undefined,
        duration: dto.duration,
        language: dto.language || [],
        genres: dto.genres || [],
        posterUrl: dto.posterUrl,
        trailerUrl: dto.trailerUrl,
        cast: dto.cast
          ? { create: dto.cast.map((c) => ({ name: c.name, role: c.role, character: c.character, photoUrl: c.photoUrl })) }
          : undefined,
      },
      include: { cast: true },
    });
  }

  async update(id: string, dto: UpdateMovieDto) {
    await this.findOne(id);
    const { cast, releaseDate, ...rest } = dto;
    return this.prisma.movie.update({
      where: { id },
      data: {
        ...rest,
        releaseDate: releaseDate ? new Date(releaseDate) : undefined,
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.movie.update({ where: { id }, data: { isActive: false } });
  }
}
