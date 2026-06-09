import { Entity, Column, PrimaryColumn, CreateDateColumn } from 'typeorm';

@Entity('orders')
export class OrderEntity {
  @PrimaryColumn({ name: 'order_id' })
  orderId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'symbol' })
  symbol: string;

  @Column({ name: 'side' }) // BUY or SELL
  side: string;

  @Column('double precision', { name: 'quantity' })
  quantity: number;

  @Column('double precision', { name: 'price', nullable: true })
  price: number;

  @Column('double precision', { name: 'total_value', nullable: true })
  totalValue: number;

  @Column({ name: 'status', default: 'PENDING' }) // PENDING, FILLED, REJECTED
  status: string;

  @Column({ name: 'reject_reason', nullable: true })
  rejectReason: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
