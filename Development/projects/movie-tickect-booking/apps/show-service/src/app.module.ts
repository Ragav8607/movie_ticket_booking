import { Module } from '@nestjs/common'; import { ConfigModule } from '@nestjs/config'; import { ShowsModule } from './shows/shows.module'; import { PrismaModule } from './prisma/prisma.module'; import { baseValidationSchema } from '@movie-ticket/config';
@Module({ imports: [ConfigModule.forRoot({ isGlobal: true, validationSchema: baseValidationSchema }), PrismaModule, ShowsModule] })
export class AppModule {}
