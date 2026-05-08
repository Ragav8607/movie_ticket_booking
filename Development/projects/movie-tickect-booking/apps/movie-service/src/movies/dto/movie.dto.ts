import {
  IsString, IsOptional, IsInt, IsArray, IsUrl, IsDateString,
  ValidateNested, IsPositive, Min, Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { PaginationDto } from '@movie-ticket/common';

export class CastDto {
  @ApiProperty() @IsString() name: string;
  @ApiProperty({ example: 'actor' }) @IsString() role: string;
  @ApiPropertyOptional() @IsOptional() @IsString() character?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() photoUrl?: string;
}

export class CreateMovieDto {
  @ApiProperty() @IsString() title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() releaseDate?: string;
  @ApiProperty({ minimum: 1 }) @IsInt() @IsPositive() duration: number;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) language?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) genres?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() posterUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() trailerUrl?: string;
  @ApiPropertyOptional({ type: [CastDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CastDto)
  cast?: CastDto[];
}

export class UpdateMovieDto extends PartialType(CreateMovieDto) {}

export class MovieQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() genre?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() language?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;
}
