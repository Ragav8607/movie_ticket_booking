import {
  IsString, IsArray, ArrayNotEmpty, ArrayMinSize,
  ArrayMaxSize, IsOptional, MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateBookingDto {
  @ApiProperty() @IsString() showId: string;

  @ApiProperty({ type: [String] })
  @IsArray() @ArrayNotEmpty() @ArrayMinSize(1) @ArrayMaxSize(10)
  @IsString({ each: true })
  seatIds: string[];

  @ApiProperty({ description: 'Redis lock token received from /inventory/lock' })
  @IsString() lockToken: string;

  @ApiProperty({ description: 'Unique key to prevent duplicate submissions' })
  @IsString() @MinLength(8) idempotencyKey: string;
}

export class CancelBookingDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}

export class UpdateBookingStatusDto {
  @ApiProperty() @IsString() bookingId: string;
  @ApiProperty() @IsString() status: string;
  @ApiPropertyOptional() @IsOptional() @IsString() paymentId?: string;
}
