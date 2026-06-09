import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class SocketGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(SocketGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  // Cho phép client join room của chính họ để nhận thông báo lệnh cá nhân
  @SubscribeMessage('subscribe-user')
  handleSubscribeUser(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { userId: string },
  ) {
    if (data && data.userId) {
      client.join(`user:${data.userId}`);
      this.logger.log(`Client ${client.id} joined room user:${data.userId}`);
      client.emit('subscribed', { room: `user:${data.userId}` });
    }
  }

  // Cho phép client subscribe để nhận giá
  @SubscribeMessage('subscribe-prices')
  handleSubscribePrices(@ConnectedSocket() client: Socket) {
    client.join('prices');
    this.logger.log(`Client ${client.id} joined room prices`);
    client.emit('subscribed', { room: 'prices' });
  }

  // Push thông báo cập nhật lệnh (EXECUTED, REJECTED)
  emitOrderUpdate(userId: string, orderData: any) {
    this.server.to(`user:${userId}`).emit('order-update', orderData);
    this.logger.log(`Emitted order-update to room user:${userId}: ${JSON.stringify(orderData)}`);
  }

  // Push cập nhật giá real-time
  emitPriceUpdate(prices: any[]) {
    this.server.to('prices').emit('prices-update', prices);
  }
}
