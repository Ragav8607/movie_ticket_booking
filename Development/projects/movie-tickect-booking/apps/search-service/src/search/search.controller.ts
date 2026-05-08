import { Controller, Get, Query, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { SearchService } from './search.service';
import { Public } from '@movie-ticket/common';

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Public() @Get('movies')
  @ApiOperation({ summary: 'Full-text search movies with fuzzy matching' })
  searchMovies(
    @Query('q') q: string,
    @Query('genre') genre?: string,
    @Query('language') language?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.searchService.searchMovies(q, { genre, language }, +page, +limit);
  }

  @Public() @Get('theaters')
  @ApiOperation({ summary: 'Search theaters by name, city, or geo location' })
  searchTheaters(
    @Query('q') q: string,
    @Query('city') city?: string,
    @Query('lat') lat?: number,
    @Query('lng') lng?: number,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.searchService.searchTheaters(q, city, lat ? +lat : undefined, lng ? +lng : undefined, +page, +limit);
  }

  @Public() @Get('autocomplete')
  @ApiOperation({ summary: 'Autocomplete suggestions for movies or theaters' })
  autocomplete(
    @Query('q') q: string,
    @Query('type') type: 'movie' | 'theater' = 'movie',
  ) {
    return this.searchService.autocomplete(q, type);
  }

  @Post('index/movie')
  @ApiOperation({ summary: 'Index a movie document in OpenSearch' })
  indexMovie(@Body() dto: any) { return this.searchService.indexMovie(dto); }

  @Post('index/theater')
  @ApiOperation({ summary: 'Index a theater document in OpenSearch' })
  indexTheater(@Body() dto: any) { return this.searchService.indexTheater(dto); }

  @Public() @Get('health')
  health() { return { status: 'ok', service: 'search-service' }; }
}
