import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

@Entity('outbox_events')
export class OutboxEventEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'event_type' })
  eventType: string; // ORDER_CREATED, ORDER_EXECUTED, ORDER_REJECTED

  @Column('jsonb', { name: 'payload' })
  payload: any;

  @Column({ name: 'published', default: false })
  published: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
