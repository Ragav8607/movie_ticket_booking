import {
  IsString,
  IsArray,
  ArrayNotEmpty,
  ArrayMinSize,
  ArrayMaxSize,
  IsUUID,
  IsInt,
  IsOptional,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LockSeatsDto {
  @ApiProperty({ description: 'Show ID', example: 'clxxxxx' })
  @IsString()
  showId: string;

  @ApiProperty({ description: 'Array of seat IDs to lock', example: ['seat-1', 'seat-2'] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  seatIds: string[];

  @ApiPropertyOptional({ description: 'User ID requesting the lock. Set by the server from the JWT.' })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiPropertyOptional({ description: 'Lock TTL in seconds (default: 600)', minimum: 60, maximum: 900 })
  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(900)
  ttlSeconds?: number;
}

export class ReleaseSeatsDto {
  @ApiProperty({ description: 'Show ID' })
  @IsString()
  showId: string;

  @ApiProperty({ description: 'Seat IDs to release' })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  seatIds: string[];

  @ApiProperty({ description: 'Lock token returned during lock operation' })
  @IsString()
  lockToken: string;

  @ApiPropertyOptional({ description: 'User ID that owns the lock. Set by the server from the JWT.' })
  @IsOptional()
  @IsString()
  userId?: string;
}

export class SeatAvailabilityQueryDto {
  @ApiProperty({ description: 'Show ID to check availability' })
  @IsString()
  showId: string;
}
