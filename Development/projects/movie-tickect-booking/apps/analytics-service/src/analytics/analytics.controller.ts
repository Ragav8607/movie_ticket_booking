import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { Roles, RolesGuard } from '@movie-ticket/common';
import { UserRole } from '@movie-ticket/types';
import { Public } from '@movie-ticket/common';

@ApiTags('analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('revenue')
  @ApiOperation({ summary: '[ADMIN] Revenue report with daily breakdown' })
  getRevenue(@Query('startDate') startDate: string, @Query('endDate') endDate: string) {
    return this.analyticsService.getRevenueReport(startDate, endDate);
  }

  @Get('occupancy')
  @ApiOperation({ summary: '[ADMIN] Show occupancy report' })
  getOccupancy(@Query('showId') showId?: string) {
    return this.analyticsService.getOccupancyReport(showId);
  }

  @Get('conversion')
  @ApiOperation({ summary: '[ADMIN] Conversion funnel: bookings → payments' })
  getConversion(@Query('startDate') startDate: string, @Query('endDate') endDate: string) {
    return this.analyticsService.getConversionFunnel(startDate, endDate);
  }

  @Public() @Roles() @Get('health')
  health() { return { status: 'ok', service: 'analytics-service' }; }
}
