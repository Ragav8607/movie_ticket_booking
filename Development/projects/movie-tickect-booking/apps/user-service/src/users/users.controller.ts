import { Controller, Get, Patch, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { CurrentUser } from '@movie-ticket/common';

@ApiTags('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  getProfile(@CurrentUser('id') userId: string) {
    return this.usersService.getProfile(userId);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update current user profile' })
  updateProfile(@CurrentUser('id') userId: string, @Body() dto: any) {
    return this.usersService.updateProfile(userId, dto);
  }

  @Get('me/bookings')
  @ApiOperation({ summary: 'Get booking history' })
  getBookings(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
  ) {
    return this.usersService.getBookingHistory(userId, +page, +limit);
  }

  @Get('me/favorites')
  @ApiOperation({ summary: 'Get favorite movies' })
  getFavorites(@CurrentUser('id') userId: string) {
    return this.usersService.getFavorites(userId);
  }

  @Post('me/favorites/:movieId')
  @ApiOperation({ summary: 'Toggle favorite movie' })
  toggleFavorite(@CurrentUser('id') userId: string, @Param('movieId') movieId: string) {
    return this.usersService.toggleFavorite(userId, movieId);
  }
}
