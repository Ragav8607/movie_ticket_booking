FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json turbo.json tsconfig.json ./
COPY packages/types ./packages/types
COPY packages/database ./packages/database
COPY packages/common ./packages/common
COPY packages/config ./packages/config
COPY apps/theater-service ./apps/theater-service
RUN npm ci --workspace=apps/theater-service --workspace=packages/types --workspace=packages/database --workspace=packages/common --workspace=packages/config
RUN cd packages/database && npx prisma generate
RUN npm run build --workspace=apps/theater-service
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/theater-service/dist ./dist
COPY --from=builder /app/apps/theater-service/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/database/prisma ./prisma
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nestjs
USER nestjs
EXPOSE 3004
CMD ["node", "dist/main"]
