import { IsNotEmpty, IsString } from 'class-validator';

export class GetPortfolioDto {
  @IsNotEmpty()
  @IsString()
  userId: string;
}
