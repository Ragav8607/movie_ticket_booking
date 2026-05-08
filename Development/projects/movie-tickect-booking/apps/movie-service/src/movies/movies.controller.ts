import {
  Controller, Get, Post, Body, Param, Patch,
  Delete, Query, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { MoviesService } from './movies.service';
import { CreateMovieDto, UpdateMovieDto, MovieQueryDto } from './dto/movie.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { Roles, RolesGuard } from '@movie-ticket/common';
import { UserRole } from '@movie-ticket/types';
import { Public } from '@movie-ticket/common';

@ApiTags('movies')
@Controller('movies')
export class MoviesController {
  constructor(private readonly moviesService: MoviesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Get all movies with filters and pagination' })
  getAll(@Query() query: MovieQueryDto) {
    return this.moviesService.findAll(query);
  }

  @Public()
  @Get('trending')
  @ApiOperation({ summary: 'Get trending movies' })
  getTrending() {
    return this.moviesService.getTrending();
  }

  @Public()
  @Get('health')
  health() { return { status: 'ok', service: 'movie-service' }; }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get movie by ID with cast' })
  getOne(@Param('id') id: string) {
    return this.moviesService.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[ADMIN] Create a new movie' })
  create(@Body() dto: CreateMovieDto) {
    return this.moviesService.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[ADMIN] Update movie' })
  update(@Param('id') id: string, @Body() dto: UpdateMovieDto) {
    return this.moviesService.update(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Delete(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[ADMIN] Delete movie' })
  remove(@Param('id') id: string) {
    return this.moviesService.remove(id);
  }
}
