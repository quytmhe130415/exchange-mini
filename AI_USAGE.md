# 🤖 AI Agent Usage Report — TCX Mini Portfolio System

This document outlines the collaborative process between the developer and the AI Coding Agent (Antigravity) during the implementation of the Mini Exchange Portfolio System.

---

## 🛠️ TOOLS USED

- **AI Assistant**: Antigravity (Powered by Google Gemini 3.5 & DeepMind)
- **Environment**: Custom Agentic IDE Workspace (Sotatek macOS local development)
- **Primary Tech Stack**: NestJS, ReactJS, gRPC, Apache Kafka, Redis, PostgreSQL (TypeORM), BullMQ, WebSockets.
- **Testing & Quality Assurance**: Jest, ts-jest, NestJS Testing Utilities (`@nestjs/testing`), TypeScript Compiler (`tsc`), Prettier.

---

## 🔑 KEY PROMPTS & DELEGATION

The development process was structured into distinct phases, where specific tasks were delegated to the AI Agent:

1. **Architecture Pivot & Planning**:
   - *Prompt*: "Pivot from the initial Rust plan to a modern NestJS + ReactJS architecture. Include gRPC Gateway, Kafka for Saga orchestration, Redis + BullMQ for Outbox polling, and WebSockets for real-time dashboard updates."
   - *Delegation*: Creating the revised `implementation_plan.md` and detailed checklist.
   
2. **Infrastructure Configuration**:
   - *Prompt*: "Create a docker-compose.yml containing PostgreSQL (port 5433), Redis (port 6380), and Kafka in KRaft mode (port 9094)."
   - *Delegation*: Writing the multi-container configuration.

3. **gRPC Contract Definitions**:
   - *Prompt*: "Define Protobuf files for Market and Portfolio services based on the assignment requirements."
   - *Delegation*: Creating `market.proto` and `portfolio.proto`.

4. **Service Implementations**:
   - *Prompt*: "Build NestJS boilerplate for all services, wiring gRPC microservices, Kafka Event Patterns, BullMQ queues, and WebSockets. Ensure proper PostgreSQL transactions for Outbox & Saga."
   - *Delegation*: Generating boilerplates for gateway, market-service, portfolio-service, and audit-service.

5. **Unit Testing & Bug Hunting**:
   - *Prompt*: "Configure Jest in portfolio-service and write comprehensive unit tests for OrdersService and SagaConsumer. Mock all database operations, transaction query runners, and gRPC clients."
   - *Delegation*: Implementing 24 unit test cases achieving 100% code coverage for `orders.service.ts` and 96% for `saga.consumer.ts`.

6. **Code Refactoring & Input Validation**:
   - *Prompt*: "Extract all inline interfaces and hardcoded strings (sides, statuses, event types) into shared files. Add class-validator DTOs for gRPC controllers and enable NestJS global ValidationPipe."
   - *Delegation*: Creating constants/interfaces files in `src/common` and adding `PlaceOrderDto`, `GetPortfolioDto`, `GetOrderDto` to controller endpoints.

7. **Advanced Redis Tích hợp (Caching, Idempotency & Rate Limiting)**:
   - *Prompt*: "Apply Redis features: Cache gRPC market prices for 3s to reduce internal gRPC load, implement a 2-second Idempotency Lock on orders to prevent double clicks, and add a 5 req/s Rate Limit Guard per user at the API Gateway."
   - *Delegation*: Creating Redis modules/services in both gateway and portfolio-service, implementing `RateLimitGuard`, and adding Redis transaction locks.

8. **Order History Synchronization**:
   - *Prompt*: "Implement GetOrders gRPC query in portfolio-service, expose it as GET /orders/user/:userId on gateway, and update React App.tsx to fetch and render user's order history on page load and profile switch."
   - *Delegation*: Extending protobuf definition, writing query controller methods, exposing endpoint, and wiring state-loading fetch calls in React UI.

9. **pnpm Monorepo Conversion & Dockerization**:
   - *Prompt*: "Convert the separate service folders into a unified pnpm monorepo. Setup workspace configurations, Dockerfiles, and update docker-compose.yml to containerize the entire application infrastructure and code services."
   - *Delegation*: Creating `pnpm-workspace.yaml`, configuring root `package.json` with workspace filtering commands, adding individual Dockerfiles, and mapping network dependencies and environment variables in `docker-compose.yml`.

---

## 🔄 WHAT WAS ACCEPTED VS. MODIFIED

### 1. Accepted Directly:
- **gRPC Protobuf Contracts**: The interfaces in `market.proto` and `portfolio.proto` were generated accurately and required no changes.
- **Docker Compose Setup**: The external ports mapping worked correctly out of the box, avoiding conflicts with local dev servers.
- **Vibrant React Dashboard UI**: The glassmorphic design and CSS blinking animations in `index.css` matched modern visual standards perfectly.
- **Jest Mocking Configurations**: The mocks for TypeORM `DataSource`, transaction `QueryRunner`, and NestJS gRPC client observables were highly accurate and ran instantly.

### 2. Modified / Corrected:
- **TypeORM Composite Key/Unique Constraints**:
   - *AI initial suggestion*: The AI initially created a simple `Holding` entity without specifying the `@Unique` index on `['userId', 'symbol']`.
   - *Modification*: I requested to add `@Unique(['userId', 'symbol'])` and implement an upsert (insert on conflict or transactional check-and-save) to prevent duplicate holding rows per user.
- **Hybrid Microservice Configuration**:
   - *AI initial suggestion*: The AI initially configured services to run only as pure gRPC servers.
   - *Modification*: Adjusted the configuration in `main.ts` for `portfolio-service` and `audit-service` to run as **Hybrid Applications** (handling HTTP REST queries for endpoints like `GET /events` alongside Kafka listeners and gRPC methods).
- **Global Constants and Types Extraction**:
   - *AI initial suggestion*: The AI originally defined all states and interfaces locally inside each service file.
   - *Modification*: I requested to isolate constants and contracts into central directories (`src/common/constants` and `src/common/interfaces`) to prevent circular dependencies.
- **React App.tsx TypeScript Cleanups**:
   - *AI initial suggestion*: The AI initially wrote UI code with minor unused imports and inline style hover attributes (`hover: { ... }`) which caused build errors.
   - *Modification*: Slipped out the unused variables and cleaned up custom inline hover styles to pass the strict `tsc` compiler check.
- **pnpm Workspaces & Dependency Pruning**:
   - *AI initial suggestion*: The AI suggested installing root-level packages directly without utilizing the workspace structure, causing conflicting package-lock files.
   - *Modification*: Set up a workspace-aware root `package.json` with filter scripts, and pruned redundant lockfiles (`package-lock.json`, `yarn.lock`) to avoid package dependency conflicts.
- **Docker Compose Networking & Environment Fallbacks**:
   - *AI initial suggestion*: The AI hardcoded the hostnames for services (e.g. `localhost` or container name) which broke either local dev or dockerized run.
   - *Modification*: Configured backend connection URLs with dynamic environment variables fallback (`process.env.DB_HOST || 'localhost'`), allowing the system to run seamlessly both inside Docker network containers and directly on the host computer.
- **Missing Redis Connection Connect Call**:
   - *AI initial suggestion*: The AI implemented a standard `RedisService` inside the gateway module using `@redis/client` (via `redis` package) but omitted calling the mandatory `await client.connect()` method, leaving the client in a closed state.
   - *Modification*: Added `await this.client.connect()` in the `onModuleInit` hook of `RedisService` in the gateway module to properly open the socket connection to Redis.
- **Hardcoded gRPC Connection Urls**:
   - *AI initial suggestion*: The AI hardcoded the `market-service` gRPC address as `'localhost:50051'` within the `saga.module.ts` and `orders.module.ts` of the `portfolio-service`, causing connection failures when run within the Docker container network.
   - *Modification*: Replaced it with `process.env.MARKET_GRPC_URL || 'localhost:50051'` to resolve the gRPC link inside Docker (where market-service is accessible via the network hostname `market-service`) while preserving local dev compatibility.
- **Outbox Kafka Connection Hardcoding**:
   - *AI initial suggestion*: The AI hardcoded the `brokers: ['localhost:9094']` address inside `outbox.module.ts` of the `portfolio-service`, causing the BullMQ outbox publisher worker to fail publishing transaction events to Kafka.
   - *Modification*: Replaced it with `process.env.KAFKA_BROKERS ? process.env.KAFKA_BROKERS.split(',') : ['localhost:9094']` to ensure it dynamically resolves to the internal Docker network `kafka:9092` while keeping local host compatibility.

---

## 🐛 EXAMPLES OF INCORRECT AI OUTPUT & CORRECTION

### 1. Concurrency / Outbox Publish Timing
During the creation of the **Outbox Publisher**, the AI suggested a simple `setTimeout` or a direct emit to Kafka immediately inside the HTTP controller response.

*Incorrect Code Sample (Conceptual):*
```typescript
async placeOrder(userId, symbol, side, quantity) {
  const order = await this.orderRepository.save({ userId, symbol, side, quantity, status: 'PENDING' });
  
  // INCORRECT APPROACH: Publishing immediately after save, outside transactional safety
  this.kafkaClient.emit('order-events', { orderId: order.id, ... }); 
  
  return order;
}
```
**Why it was wrong**: If the database write succeeded but the network call to Kafka failed or the application crashed right after saving, the event would be lost forever, causing data inconsistency (Database has the PENDING order, but Saga matching engine never processes it).

**The Fix**: The developer guided the AI to write a strict **Transactional Outbox** mechanism:
```typescript
// Ghi cả order và outbox event vào database trong cùng 1 Transaction
await this.dataSource.transaction(async (manager) => {
  await manager.save(order);
  await manager.save(outboxEvent); // eventType = 'ORDER_CREATED', published = false
});

// Outbox scheduler (outbox.scheduler.ts) quét DB mỗi 2 giây và đẩy vào BullMQ để publish lên Kafka
```

---

### 2. General Exception Catching Bug in OrdersService
During symbol verification in `OrdersService`, the AI wrapped the gRPC validation block inside a try-catch, but accidentally caught its own custom thrown errors, converting a correct `NOT_FOUND` error into a false `UNAVAILABLE` message.

*Incorrect Code Sample (Implemented initially):*
```typescript
try {
  const symbolsResp = await firstValueFrom(this.marketGrpcService.getSymbols({}));
  const symbolExists = symbolsResp.symbols.some(s => s.symbol === upperSymbol);
  if (!symbolExists) {
    throw new RpcException({
      code: grpc.status.NOT_FOUND,
      message: `Symbol ${upperSymbol} is not supported`,
    });
  }
} catch (err) {
  // BUG: The RpcException thrown above gets caught here and masked as UNAVAILABLE!
  throw new RpcException({
    code: grpc.status.UNAVAILABLE,
    message: 'Market Service is unavailable',
  });
}
```

**Why it was wrong**: The test case checking for "invalid unsupported symbols" failed because the API incorrectly reported "Market Service is unavailable" instead of "Symbol is not supported".

**The Fix**: The developer instructed the AI to extract the check logic outside of the network-bound try-catch block:
```typescript
let symbolExists = false;
try {
  const symbolsResp = await firstValueFrom(this.marketGrpcService.getSymbols({}));
  symbolExists = symbolsResp.symbols.some(s => s.symbol === upperSymbol);
} catch (err) {
  throw new RpcException({
    code: grpc.status.UNAVAILABLE,
    message: 'Market Service is unavailable',
  });
}

if (!symbolExists) {
  throw new RpcException({
    code: grpc.status.NOT_FOUND,
    message: `Symbol ${upperSymbol} is not supported by Market Service`,
  });
}
```

---

### 3. Jest Test Case Double-Call Mock Consumption
When writing the unit test for the Redis Idempotency Lock feature, the AI called the target function twice within a single test case to assert two different conditions, forgetting that a `mockResolvedValueOnce(false)` only applies to the first invocation.

*Incorrect Code Sample (Implemented initially):*
```typescript
it('should throw RpcException if idempotency lock fails', async () => {
  mockRedisService.setLock.mockResolvedValueOnce(false);

  // First call consumes the mock value (returns false -> throws 'Duplicate order')
  await expect(service.placeOrder('user-1', 'BTC', 'BUY', 10)).rejects.toThrow(RpcException);
  
  // Second call uses the fallback mock value (returns true -> continues to findOne portfolio -> throws 'Portfolio not found')
  await expect(service.placeOrder('user-1', 'BTC', 'BUY', 10)).rejects.toThrow('Duplicate order detected. Please wait a moment.');
});
```

**Why it was wrong**: The second assertion crashed because the mock was already consumed on the first assertion, triggering subsequent business logic that lacked mock data.

**The Fix**: Combined both assertions into a single call:
```typescript
it('should throw RpcException if idempotency lock fails (duplicate order)', async () => {
  mockRedisService.setLock.mockResolvedValueOnce(false);

  // Asserting both RpcException class and message payload in one go
  await expect(service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, 10))
    .rejects.toThrow('Duplicate order detected. Please wait a moment.');
  expect(redisService.setLock).toHaveBeenCalledWith('idempotency:order:user-1:BTC:BUY:10', 2000);
});
```

---

### 4. Non-Standard React Inline Styles
When styling the Kafka Event Bus log viewer in the React frontend, the AI attempted to define a hover state within an inline React `style` object.

*Incorrect Code Sample (Implemented initially):*
```tsx
<tr key={log.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)', hover: { backgroundColor: 'rgba(255,255,255,0.01)' } }}>
  {/* cells */}
</tr>
```

**Why it was wrong**: React inline styles do not support pseudo-selectors or nested custom keys like `hover`. The TypeScript compiler (`tsc`) threw an error indicating that `hover` does not exist on CSS properties types, blocking the entire production build pipeline.

**The Fix**: Removed the invalid `hover` key from the React inline style object and kept it as a standard CSS rule or clean inline layout:
```tsx
<tr key={log.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
  {/* cells */}
</tr>
```

---

### 5. Docker Compose `depends_on` Invalid Property (`isActive`)
When configuring the dependencies order in the `docker-compose.yml` file, the AI attempted to use a non-existent configuration attribute `isActive` under the service dependency node.

*Incorrect Code Sample (Implemented initially):*
```yaml
portfolio-service:
  build:
    context: .
    dockerfile: portfolio-service/Dockerfile
  depends_on:
    postgres:
      condition: service_healthy
    redis:
      condition: service_healthy
    kafka:
      isActive: true # BUG: Non-existent property in docker-compose schema
```

**Why it was wrong**: The `isActive` property is not part of the Docker Compose schema. When starting the orchestration system via `docker compose up`, Docker threw a YAML schema validation error and aborted the execution immediately.

**The Fix**: Replaced the non-standard `isActive` key with the correct, standard `condition: service_started` parameter to ensure Kafka container is spawned before starting the dependent backend services:
```yaml
portfolio-service:
  build:
    context: .
    dockerfile: portfolio-service/Dockerfile
  depends_on:
    postgres:
      condition: service_healthy
    redis:
      condition: service_healthy
    kafka:
      condition: service_started # Standard property syntax
```

---

### 6. Hardcoded localhost gRPC Connection in Containerized Environments
When creating the gRPC microservices client configuration, the AI hardcoded the gRPC server connection URL directly as `localhost:50051` inside `portfolio-service`.

*Incorrect Code Sample (Implemented initially):*
```typescript
// portfolio-service/src/saga/saga.module.ts & orders.module.ts
ClientsModule.register([
  {
    name: 'MARKET_PACKAGE',
    transport: Transport.GRPC,
    options: {
      url: 'localhost:50051', // BUG: Hardcoded localhost
      package: 'market',
      protoPath: join(__dirname, '../../../proto/market.proto'),
      // ...
    },
  },
])
```

**Why it was wrong**: Under Docker Compose orchestration, each service runs in its own isolated container. The hostname `localhost` inside the `portfolio-service` container points to the container itself, not the `market-service` container. This caused the gRPC connection to fail with `Error: 14 UNAVAILABLE: No connection established` and blocked the portfolio/saga processing from communicating with the market service.

**The Fix**: Refactored the gRPC URL configuration to fetch from environment variables with a localhost fallback, and defined the variable in `docker-compose.yml`:
```typescript
// portfolio-service/src/saga/saga.module.ts & orders.module.ts
url: process.env.MARKET_GRPC_URL || 'localhost:50051',
```

```yaml
# docker-compose.yml
portfolio-service:
  # ...
  environment:
    # ...
    MARKET_GRPC_URL: market-service:50051
```

---

### 7. Hardcoded Kafka Brokers in Sub-Module ClientsModule
When setting up Kafka client inside the `portfolio-service`'s `OutboxModule`, the AI hardcoded the connection port and host instead of reading the configuration from environment variables.

*Incorrect Code Sample (Implemented initially):*
```typescript
// portfolio-service/src/outbox/outbox.module.ts
ClientsModule.register([
  {
    name: 'KAFKA_CLIENT',
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: 'portfolio-outbox-client',
        brokers: ['localhost:9094'], // BUG: Hardcoded broker address
      },
      // ...
    },
  },
])
```

**Why it was wrong**: Under Docker Compose orchestration, the Kafka broker is not accessible on `localhost:9094` inside the isolated `portfolio-service` container (since it lives on the internal Docker network `kafka:9092`). This caused the outbox events (e.g. `ORDER_CREATED`) to get stuck in the `outbox_events` table forever with `published = false`, preventing the Saga Matching Engine from ever processing the orders (leaving them stuck in `PENDING` showing `Estimating...` on UI).

**The Fix**: Utilized the `KAFKA_BROKERS` environment variable to connect to the broker dynamically:
```typescript
// portfolio-service/src/outbox/outbox.module.ts
brokers: process.env.KAFKA_BROKERS ? process.env.KAFKA_BROKERS.split(',') : ['localhost:9094'],
```


