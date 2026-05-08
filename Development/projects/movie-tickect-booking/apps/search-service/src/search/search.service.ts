import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Client } from '@opensearch-project/opensearch';

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private client!: Client;
  private searchAvailable = false;

  async onModuleInit() {
    this.client = new Client({
      node: process.env.OPENSEARCH_NODE || 'http://localhost:9200',
      auth: process.env.OPENSEARCH_USERNAME
        ? { username: process.env.OPENSEARCH_USERNAME, password: process.env.OPENSEARCH_PASSWORD || '' }
        : undefined,
    });
    try {
      await this.createIndices();
      this.searchAvailable = true;
    } catch (error: any) {
      this.searchAvailable = false;
      this.logger.warn(`OpenSearch unavailable; search endpoints will return empty results. ${error.message || error}`);
    }
  }

  // ============================================================
  // INDEX MANAGEMENT
  // ============================================================

  private async createIndices() {
    const indices = [
      {
        index: 'movies',
        body: {
          mappings: {
            properties: {
              id: { type: 'keyword' },
              title: { type: 'text', analyzer: 'standard', fields: { keyword: { type: 'keyword' } } },
              description: { type: 'text' },
              genres: { type: 'keyword' },
              language: { type: 'keyword' },
              rating: { type: 'float' },
              releaseDate: { type: 'date' },
              posterUrl: { type: 'keyword', index: false },
              isActive: { type: 'boolean' },
            },
          },
        },
      },
      {
        index: 'theaters',
        body: {
          mappings: {
            properties: {
              id: { type: 'keyword' },
              name: { type: 'text', fields: { keyword: { type: 'keyword' } } },
              city: { type: 'keyword' },
              state: { type: 'keyword' },
              address: { type: 'text' },
              amenities: { type: 'keyword' },
              location: { type: 'geo_point' },
              isActive: { type: 'boolean' },
            },
          },
        },
      },
    ];

    for (const { index, body } of indices) {
      const exists = await this.client.indices.exists({ index });
      if (!exists.body) {
        await this.client.indices.create({ index, body });
        this.logger.log(`Created index: ${index}`);
      }
    }
  }

  // ============================================================
  // SEARCH
  // ============================================================

  async searchMovies(query: string, filters?: { genre?: string; language?: string }, page = 1, limit = 20) {
    if (!this.searchAvailable) return { data: [], total: 0, page, limit };

    const from = (page - 1) * limit;
    const must: any[] = [{ term: { isActive: true } }];
    const filter: any[] = [];

    if (query) {
      must.push({
        multi_match: {
          query,
          fields: ['title^3', 'description', 'genres'],
          fuzziness: 'AUTO',
        },
      });
    }

    if (filters?.genre) filter.push({ term: { genres: filters.genre } });
    if (filters?.language) filter.push({ term: { language: filters.language } });

    const response = await this.client.search({
      index: 'movies',
      body: {
        query: { bool: { must, filter } },
        from,
        size: limit,
        sort: [{ _score: 'desc' }, { rating: 'desc' }],
        highlight: { fields: { title: {}, description: {} } },
      },
    });

    const hits = response.body.hits;
    return {
      data: hits.hits.map((h: any) => ({ ...h._source, _score: h._score, highlights: h.highlight })),
      total: hits.total.value,
      page,
      limit,
    };
  }

  async searchTheaters(query: string, city?: string, lat?: number, lng?: number, page = 1, limit = 20) {
    if (!this.searchAvailable) return { data: [], total: 0, page, limit };

    const from = (page - 1) * limit;
    const must: any[] = [{ term: { isActive: true } }];
    const filter: any[] = [];

    if (query) must.push({ multi_match: { query, fields: ['name^2', 'address', 'city'], fuzziness: 'AUTO' } });
    if (city) filter.push({ term: { city } });

    const sort: any[] = [{ _score: 'desc' }];
    if (lat && lng) {
      sort.push({ _geo_distance: { location: { lat, lon: lng }, order: 'asc', unit: 'km' } });
    }

    const response = await this.client.search({
      index: 'theaters',
      body: { query: { bool: { must, filter } }, from, size: limit, sort },
    });

    const hits = response.body.hits;
    return {
      data: hits.hits.map((h: any) => h._source),
      total: hits.total.value,
      page,
      limit,
    };
  }

  async autocomplete(query: string, type: 'movie' | 'theater' = 'movie') {
    if (!this.searchAvailable) return [];

    const response = await this.client.search({
      index: type === 'movie' ? 'movies' : 'theaters',
      body: {
        query: {
          bool: {
            must: [{ match_phrase_prefix: { title: { query, max_expansions: 10 } } }, { term: { isActive: true } }],
          },
        },
        size: 8,
        _source: ['id', 'title', 'name', 'posterUrl', 'city'],
      },
    });

    return response.body.hits.hits.map((h: any) => h._source);
  }

  // ============================================================
  // INDEXING
  // ============================================================

  async indexMovie(movie: any) {
    if (!this.searchAvailable) return;

    await this.client.index({
      index: 'movies',
      id: movie.id,
      body: {
        id: movie.id, title: movie.title, description: movie.description,
        genres: movie.genres, language: movie.language, rating: movie.rating,
        releaseDate: movie.releaseDate, posterUrl: movie.posterUrl, isActive: movie.isActive,
      },
      refresh: true,
    });
  }

  async indexTheater(theater: any) {
    if (!this.searchAvailable) return;

    await this.client.index({
      index: 'theaters',
      id: theater.id,
      body: {
        id: theater.id, name: theater.name, city: theater.city, state: theater.state,
        address: theater.address, amenities: theater.amenities, isActive: theater.isActive,
        ...(theater.latitude && theater.longitude ? { location: { lat: theater.latitude, lon: theater.longitude } } : {}),
      },
      refresh: true,
    });
  }

  async deleteDocument(index: string, id: string) {
    if (!this.searchAvailable) return;

    await this.client.delete({ index, id }).catch(() => {});
  }
}
