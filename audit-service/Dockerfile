FROM node:20-alpine AS builder
WORKDIR /app

RUN npm install -g pnpm

# Copy package configs
COPY package.json pnpm-workspace.yaml ./
COPY audit-service/package.json ./audit-service/

# Install dependencies
RUN pnpm install --filter audit-service

# Copy source code
COPY audit-service/ ./audit-service/

# Build NestJS
RUN pnpm --filter audit-service build

# Production Runner
FROM node:20-alpine AS runner
WORKDIR /app
RUN npm install -g pnpm

COPY package.json pnpm-workspace.yaml ./
COPY audit-service/package.json ./audit-service/

# Install only production dependencies
RUN pnpm install --filter audit-service --prod

# Copy build artifacts
COPY --from=builder /app/audit-service/dist ./audit-service/dist

EXPOSE 3003
CMD ["node", "audit-service/dist/main"]
