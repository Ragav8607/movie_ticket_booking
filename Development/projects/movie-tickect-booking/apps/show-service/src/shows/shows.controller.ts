import { Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ShowsService } from './shows.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { Public, Roles, RolesGuard } from '@movie-ticket/common';
import { UserRole } from '@movie-ticket/types';

@ApiTags('shows')
@Controller('shows')
export class ShowsController {
  constructor(private readonly showsService: ShowsService) {}

  @Public() @Get()
  @ApiOperation({ summary: 'Find shows by movie, city, date' })
  getAll(
    @Query('movieId') movieId?: string,
    @Query('city') city?: string,
    @Query('date') date?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.showsService.findAll(movieId, city, date, +page, +limit);
  }

  @Public() @Get('health')
  health() { return { status: 'ok', service: 'show-service' }; }

  @Public() @Get(':id')
  @ApiOperation({ summary: 'Get show details with seat layout' })
  getOne(@Param('id') id: string) { return this.showsService.findOne(id); }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles(UserRole.ADMIN, UserRole.THEATER_OWNER)
  @Post() @ApiBearerAuth() @ApiOperation({ summary: '[ADMIN] Schedule a show' })
  create(@Body() dto: any) { return this.showsService.create(dto); }
}
