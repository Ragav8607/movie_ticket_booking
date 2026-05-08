import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BookingModule } from './booking/booking.module';
import { PrismaModule } from './prisma/prisma.module';
import { baseValidationSchema } from '@movie-ticket/config';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: baseValidationSchema }),
    PrismaModule,
    BookingModule,
  ],
})
export class AppModule {}
