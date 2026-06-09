FROM node:20-alpine AS builder
WORKDIR /app

RUN npm install -g pnpm

# Copy package configs
COPY package.json pnpm-workspace.yaml ./
COPY market-service/package.json ./market-service/

# Install dependencies
RUN pnpm install --filter market-service

# Copy source code and proto definitions
COPY market-service/ ./market-service/
COPY proto/ ./proto/

# Build NestJS
RUN pnpm --filter market-service build

# Production Runner
FROM node:20-alpine AS runner
WORKDIR /app
RUN npm install -g pnpm

COPY package.json pnpm-workspace.yaml ./
COPY market-service/package.json ./market-service/
COPY proto/ ./proto/

# Install only production dependencies
RUN pnpm install --filter market-service --prod

# Copy build artifacts
COPY --from=builder /app/market-service/dist ./market-service/dist

EXPOSE 50051
CMD ["node", "market-service/dist/main"]
