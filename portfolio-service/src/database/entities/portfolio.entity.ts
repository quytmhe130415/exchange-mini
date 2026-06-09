import { Entity, Column, PrimaryColumn, CreateDateColumn } from 'typeorm';

@Entity('portfolios')
export class PortfolioEntity {
  @PrimaryColumn({ name: 'user_id' })
  userId: string;

  @Column({ name: 'username' })
  username: string;

  @Column('double precision', { name: 'cash', default: 100000.0 })
  cash: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
