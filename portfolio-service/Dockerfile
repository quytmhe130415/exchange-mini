FROM node:20-alpine AS builder
WORKDIR /app

RUN npm install -g pnpm

# Copy package configs
COPY package.json pnpm-workspace.yaml ./
COPY portfolio-service/package.json ./portfolio-service/

# Install dependencies
RUN pnpm install --filter portfolio-service

# Copy source code and proto definitions
COPY portfolio-service/ ./portfolio-service/
COPY proto/ ./proto/

# Build NestJS
RUN pnpm --filter portfolio-service build

# Production Runner
FROM node:20-alpine AS runner
WORKDIR /app
RUN npm install -g pnpm

COPY package.json pnpm-workspace.yaml ./
COPY portfolio-service/package.json ./portfolio-service/
COPY proto/ ./proto/

# Install only production dependencies
RUN pnpm install --filter portfolio-service --prod

# Copy build artifacts
COPY --from=builder /app/portfolio-service/dist ./portfolio-service/dist

EXPOSE 50052
EXPOSE 3002
CMD ["node", "portfolio-service/dist/main"]
