# 🚀 TCX Mini — Portfolio & Trading System

Dự án này là phiên bản thu nhỏ của sàn giao dịch, xây dựng bằng **NestJS (Microservices)** và **ReactJS**, tích hợp các mẫu kiến trúc nâng cao (Advanced Architectural Patterns) phục vụ hệ thống chịu tải cao và đảm bảo an toàn dữ liệu.

> **Thư mục dự án**: `/Users/tranminhquy/Documents/Sotatek/TCX-MINI/`

---

## 🏗️ KIẾN TRÚC HỆ THỐNG & CÁC PATTERN ÁP DỤNG

### 1. API Gateway Pattern (gRPC & WebSocket Client)
- `gateway` (:3000) đóng vai trò là điểm đón duy nhất cho mọi REST HTTP request từ Client.
- Chuyển tiếp request tới các service nội bộ (`market-service`, `portfolio-service`) qua **gRPC (Google Protocol Buffers)**. gRPC giúp giao tiếp nhanh gấp 5-10x so với REST thông thường nhờ định dạng nhị phân trên giao thức HTTP/2.
- Gateway đồng thời chạy **WebSocket Gateway (Socket.io)** sử dụng **Redis IO Adapter** giúp hệ thống có khả năng scale ngang (horizontal scaling) dễ dàng. Nó nhận cập nhật từ Kafka và push real-time trạng thái lệnh/giá tới Client.

### 2. Transactional Outbox Pattern + BullMQ
- Để tránh rủi ro mất mát event khi Kafka down (Inconsistency between Database and Message Broker), Portfolio Service áp dụng **Outbox Pattern**.
- Khi một lệnh được đặt, thông tin order (`PENDING`) và thông tin event (`ORDER_CREATED`) được ghi nhận vào bảng `orders` và `outbox_events` trong **cùng một database transaction**.
- Một Cron Scheduler định kỳ quét bảng `outbox_events` tìm những sự kiện chưa publish, đẩy chúng vào hàng đợi **BullMQ (backed by Redis)**. BullMQ Worker sẽ chịu trách nhiệm publish sang Kafka Broker. Nếu Kafka down, BullMQ tự động retry và giữ lại job, đảm bảo nguyên tắc *At-least-once Delivery*.

### 3. Saga Pattern (Choreography-based)
- Quá trình xử lý lệnh giao dịch phân tán (Distributed Transaction) được quản lý qua Saga.
- Khi **Saga Consumer** của Portfolio Service lắng nghe sự kiện `ORDER_CREATED` từ Kafka topic `order-events`:
  1. Gọi **Market Service** qua gRPC để lấy giá hiện tại (real-time price).
  2. Thực hiện kiểm tra số dư (BUY: cash, SELL: holding coin) trong database.
  3. Tiến hành khấu trừ số dư, cộng holdings tương ứng và cập nhật trạng thái Order thành `FILLED` (hoặc `REJECTED` nếu không đủ số dư) kèm theo việc ghi nhận Outbox event tiếp theo (`ORDER_EXECUTED` hoặc `ORDER_REJECTED`) trong **một transaction duy nhất**.

### 4. Audit Trail Service
- `audit-service` (:3003) lắng nghe mọi sự kiện trên Kafka topic `order-events` và ghi nhận toàn bộ lịch sử biến động vào bảng `audit_logs` phục vụ việc truy vết và phân tích.

---

## 📁 CẤU TRÚC DỰ ÁN

```
TCX-MINI/
├── docker-compose.yml             ← Hạ tầng: Postgres (5433), Redis (6380), Kafka (9094)
├── proto/                         ← gRPC Protobuf Contracts
│   ├── market.proto
│   └── portfolio.proto
│
├── gateway/                       ← API Gateway (:3000)
├── market-service/                ← Market Service (gRPC: 50051)
├── portfolio-service/             ← Portfolio Service (gRPC: 50052, HTTP: 3002)
├── audit-service/                 ← Audit Service (HTTP: 3003, Kafka Consumer)
└── trading-view/                  ← React Web Client (:5173)
```

---

## 🚀 HƯỚNG DẪN KHỞI CHẠY HỆ THỐNG

Dự án hiện tại đã được cấu trúc lại thành **pnpm monorepo** và dockerize toàn bộ hệ thống. Bạn có thể khởi chạy theo 2 cách dưới đây.

### Yêu cầu hệ thống
- **Docker & Docker Compose**
- **NodeJS** (v18+) & **pnpm** (`npm install -g pnpm`)

---

### CÁCH 1: Khởi chạy toàn bộ hệ thống bằng Docker Compose (Khuyên dùng)
Cách này sẽ build và chạy tất cả 8 services (Postgres, Redis, Kafka, 4 microservices backend và React frontend) trong container.

1. **Khởi chạy hệ thống**:
   Tại thư mục gốc của dự án, chạy lệnh sau:
   ```bash
   docker compose up --build -d
   ```

2. **Các cổng truy cập dịch vụ (Ports Mapping)**:
   - **Frontend (Trading View)**: [http://localhost:8080](http://localhost:8080)
   - **API Gateway**: [http://localhost:3000](http://localhost:3000)
   - **Market Service (gRPC)**: `50051`
   - **Portfolio Service**: gRPC: `50052` | HTTP: `3002`
   - **Audit Service**: HTTP: `3003`
   - **Postgres Database**: `localhost:5433` (User: `postgres`, Password: `password`, DB: `tcx_mini`)
   - **Redis**: `localhost:6380`
   - **Kafka External**: `localhost:9094`

3. **Dừng hệ thống**:
   ```bash
   docker compose down -v
   ```

---

### CÁCH 2: Khởi chạy ở chế độ phát triển (Local Development)
Dành cho trường hợp bạn muốn chỉnh sửa code và tận dụng tính năng Hot Reload (`start:dev` cho NestJS và `dev` cho React Vite).

#### Bước 1: Khởi động Hạ tầng (Postgres, Redis, Kafka)
Chỉ khởi chạy 3 service hạ tầng bằng Docker Compose:
```bash
docker compose up -d postgres redis kafka
```

#### Bước 2: Cài đặt Dependencies ở thư mục gốc
Sử dụng `pnpm` để cài đặt dependencies cho toàn bộ workspace:
```bash
pnpm install
```

#### Bước 3: Khởi chạy các Services
Bạn có thể khởi chạy toàn bộ 5 services cùng lúc ở máy host:
```bash
pnpm dev:all
```

Hoặc chạy lẻ từng service theo nhu cầu:
- **API Gateway**: `pnpm dev:gateway`
- **Market Service**: `pnpm dev:market`
- **Portfolio Service**: `pnpm dev:portfolio`
- **Audit Service**: `pnpm dev:audit`
- **Trading View (React)**: `pnpm dev:ui`

#### Các cổng truy cập khi chạy local:
- **Frontend (Trading View)**: [http://localhost:5173](http://localhost:5173)
- **API Gateway**: [http://localhost:3000](http://localhost:3000)
- **Database / Redis / Kafka**: Giống với Cách 1.

---

## 🧪 KỊCH BẢN XÁC MINH (VERIFICATION SCENARIOS)

1. **Mua thành công (BUY FILLED)**:
   - Chọn user `Alice` (Khởi đầu có `$100,000.00`).
   - Đặt lệnh mua `0.5 BTC`.
   - Quan sát Lịch sử giao dịch: Lệnh nhảy ngay lập tức trạng thái `PENDING` -> `FILLED` nhờ WebSockets.
   - Số dư tiền mặt giảm và Holdings xuất hiện `0.5 BTC`.
   - Event `ORDER_CREATED` và `ORDER_EXECUTED` xuất hiện trên bảng Event Log của Audit Service ở cuối trang.

2. **Mua thất bại do thiếu số dư (BUY REJECTED)**:
   - Đặt lệnh mua `10 BTC` (trị giá khoảng `$650,000.00`, vượt quá số dư Alice).
   - Lệnh ngay lập tức bị chuyển sang `REJECTED` với lý do `Insufficient balance`.
   - Log sự kiện ghi nhận `ORDER_REJECTED`.

3. **Bán thành công & thất bại (SELL FLOW)**:
   - Tiến hành bán thử số coin đang có (FILLED).
   - Bán vượt quá số coin đang có -> Lệnh bị `REJECTED` với lý do `Insufficient assets`.
