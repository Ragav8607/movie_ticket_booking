import {
  Controller, Post, Get, Body, Param,
  UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { LockSeatsDto, ReleaseSeatsDto } from './dto/inventory.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { CurrentUser, Public } from '@movie-ticket/common';

@ApiTags('inventory')
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @UseGuards(JwtAuthGuard)
  @Post('lock')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Atomically lock seats using Redis SET NX EX' })
  @ApiResponse({ status: 200, description: 'Seats locked' })
  @ApiResponse({ status: 409, description: 'Seats already locked' })
  async lockSeats(@Body() dto: LockSeatsDto, @CurrentUser('id') userId: string) {
    dto.userId = userId;
    return this.inventoryService.lockSeats(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('release')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Release locked seats with ownership validation' })
  async releaseSeats(@Body() dto: ReleaseSeatsDto, @CurrentUser('id') userId: string) {
    dto.userId = userId;
    return this.inventoryService.releaseSeats(dto);
  }

  @Public()
  @Get('availability/:showId')
  @ApiOperation({ summary: 'Real-time seat availability (Redis + DB merged)' })
  async getAvailability(@Param('showId') showId: string) {
    return this.inventoryService.getShowAvailability(showId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('validate-lock')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Validate seat lock ownership' })
  async validateLock(@Body() body: { showId: string; seatIds: string[]; lockToken: string }) {
    return this.inventoryService.validateLock(body.showId, body.seatIds, body.lockToken);
  }

  @UseGuards(JwtAuthGuard)
  @Post('extend-lock')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Extend lock TTL' })
  async extendLock(
    @Body() body: { showId: string; seatIds: string[]; lockToken: string; additionalSeconds: number },
  ) {
    return this.inventoryService.extendLock(body.showId, body.seatIds, body.lockToken, body.additionalSeconds);
  }

  @Public()
  @Get('health')
  health() {
    return { status: 'ok', service: 'inventory-service', timestamp: new Date().toISOString() };
  }
}
