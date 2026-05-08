#!/bin/bash
# Setup script for movie-ticket-booking monorepo

set -e

echo "🎬 Movie Ticket Booking Platform Setup"
echo "======================================="

# 1. Copy environment file
if [ ! -f .env ]; then
  cp .env.example .env
  echo "✅ Created .env from .env.example"
  echo "⚠️  Please edit .env with your actual credentials before running"
fi

# 2. Install dependencies
echo "📦 Installing dependencies..."
npm install

# 3. Start infrastructure
echo "🐳 Starting Docker infrastructure..."
docker-compose up -d postgres redis zookeeper kafka opensearch

# 4. Wait for services
echo "⏳ Waiting for PostgreSQL..."
until docker exec mtb-postgres pg_isready -U postgres > /dev/null 2>&1; do sleep 2; done
echo "✅ PostgreSQL ready"

echo "⏳ Waiting for Redis..."
until docker exec mtb-redis redis-cli ping > /dev/null 2>&1; do sleep 2; done
echo "✅ Redis ready"

# 5. Generate Prisma client + run migrations
echo "🗄️ Setting up database..."
npm run db:generate
npm run db:migrate

echo ""
echo "✅ Setup complete!"
echo ""
echo "🚀 Start all services:"
echo "   npm run dev"
echo ""
echo "📖 API Gateway:    http://localhost:3000"
echo "📖 Gateway Docs:   http://localhost:3000/docs"
echo "📊 Kafka UI:       http://localhost:8080"
echo "🔍 OpenSearch:     http://localhost:5601"
