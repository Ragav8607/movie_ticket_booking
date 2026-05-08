import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PaymentModule } from './payment/payment.module';
import { PrismaModule } from './prisma/prisma.module';
import { paymentValidationSchema } from '@movie-ticket/config';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: paymentValidationSchema }),
    PrismaModule,
    PaymentModule,
  ],
})
export class AppModule {}
