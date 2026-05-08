import { Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { TheatersService } from './theaters.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { Public, Roles, RolesGuard } from '@movie-ticket/common';
import { UserRole } from '@movie-ticket/types';

@ApiTags('theaters')
@Controller('theaters')
export class TheatersController {
  constructor(private readonly theatersService: TheatersService) {}

  @Public() @Get()
  @ApiOperation({ summary: 'Get all theaters, filter by city' })
  getAll(@Query('city') city?: string, @Query('page') page = 1, @Query('limit') limit = 20) {
    return this.theatersService.findAll(city, +page, +limit);
  }

  @Public() @Get('health')
  health() { return { status: 'ok', service: 'theater-service' }; }

  @Public() @Get(':id')
  @ApiOperation({ summary: 'Get theater with screens and seats' })
  getOne(@Param('id') id: string) { return this.theatersService.findOne(id); }

  @Public() @Get(':id/shows')
  @ApiOperation({ summary: 'Get shows for a theater on a date' })
  getShows(@Param('id') id: string, @Query('date') date?: string) {
    return this.theatersService.getShowsByTheater(id, date);
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles(UserRole.ADMIN, UserRole.THEATER_OWNER)
  @Post() @ApiBearerAuth() @ApiOperation({ summary: '[ADMIN] Create theater' })
  create(@Body() dto: any) { return this.theatersService.create(dto); }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles(UserRole.ADMIN, UserRole.THEATER_OWNER)
  @Post(':id/screens') @ApiBearerAuth() @ApiOperation({ summary: '[ADMIN] Add screen with auto-generated seats' })
  createScreen(@Param('id') id: string, @Body() dto: any) {
    return this.theatersService.createScreen(id, dto);
  }
}
