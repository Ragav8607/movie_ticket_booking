import {
  Controller, Post, Get, Patch, Body, Param,
  UseGuards, HttpCode, HttpStatus, Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { BookingService } from './booking.service';
import { CreateBookingDto, CancelBookingDto } from './dto/booking.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { CurrentUser, IdempotencyKey, Public } from '@movie-ticket/common';

@ApiTags('bookings')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Controller('bookings')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new booking (requires valid seat lock token)' })
  async createBooking(
    @Body() dto: CreateBookingDto,
    @CurrentUser('id') userId: string,
    @IdempotencyKey() idempKey: string,
  ) {
    if (idempKey) dto.idempotencyKey = idempKey;
    return this.bookingService.createBooking(dto, userId);
  }

  @Get()
  @ApiOperation({ summary: 'Get current user bookings' })
  async getUserBookings(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
  ) {
    return this.bookingService.getUserBookings(userId, +page, +limit);
  }

  @Public()
  @Get('health')
  health() { return { status: 'ok', service: 'booking-service' }; }

  @Get(':id')
  @ApiOperation({ summary: 'Get booking by ID' })
  async getBooking(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bookingService.getBooking(id, userId);
  }

  @Patch(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a booking' })
  async cancelBooking(
    @Param('id') id: string,
    @Body() dto: CancelBookingDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.bookingService.cancelBooking(id, userId, dto);
  }
}
