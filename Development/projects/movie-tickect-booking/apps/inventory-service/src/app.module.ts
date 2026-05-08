import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { InventoryModule } from './inventory/inventory.module';
import { PrismaModule } from './prisma/prisma.module';
import { inventoryValidationSchema } from '@movie-ticket/config';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: inventoryValidationSchema }),
    PrismaModule,
    InventoryModule,
  ],
})
export class AppModule {}
