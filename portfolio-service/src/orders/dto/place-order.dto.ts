import { IsNotEmpty, IsString, IsNumber, IsPositive, IsIn } from 'class-validator';

export class PlaceOrderDto {
  @IsNotEmpty()
  @IsString()
  userId: string;

  @IsNotEmpty()
  @IsString()
  symbol: string;

  @IsNotEmpty()
  @IsString()
  @IsIn(['BUY', 'SELL', 'buy', 'sell'])
  side: string;

  @IsNotEmpty()
  @IsNumber()
  @IsPositive()
  quantity: number;
}
