import {
  Controller, Post, Body, Param, UseGuards,
  HttpCode, HttpStatus, RawBodyRequest, Req, Headers, Get,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PaymentService } from './payment.service';
import { CreatePaymentDto, VerifyRazorpayDto, RefundDto } from './dto/payment.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { CurrentUser, Public } from '@movie-ticket/common';
import { Request } from 'express';

@ApiTags('payments')
@Controller('payments')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @UseGuards(JwtAuthGuard)
  @Post('razorpay/create-order')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create Razorpay order for booking' })
  async createRazorpayOrder(@Body() dto: CreatePaymentDto, @CurrentUser('id') userId: string) {
    return this.paymentService.createRazorpayOrder(dto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('razorpay/verify')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Razorpay payment signature (server-side)' })
  async verifyRazorpay(@Body() dto: VerifyRazorpayDto, @CurrentUser('id') userId: string) {
    return this.paymentService.verifyRazorpayPayment(dto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('stripe/create-intent')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create Stripe PaymentIntent' })
  async createStripeIntent(@Body() dto: CreatePaymentDto, @CurrentUser('id') userId: string) {
    return this.paymentService.createStripePaymentIntent(dto, userId);
  }

  @Public()
  @Post('stripe/webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stripe webhook handler — signature verified server-side' })
  async stripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    await this.paymentService.handleStripeWebhook(req.rawBody!, signature);
    return { received: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post('refund')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Initiate refund for a booking' })
  async refund(@Body() dto: RefundDto, @CurrentUser('id') userId: string) {
    return this.paymentService.initiateRefund(dto.bookingId, userId, dto.amount);
  }

  @Public()
  @Get('health')
  health() { return { status: 'ok', service: 'payment-service' }; }
}
