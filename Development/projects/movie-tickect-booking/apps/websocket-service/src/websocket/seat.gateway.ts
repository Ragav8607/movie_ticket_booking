import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, OnModuleInit } from '@nestjs/common';
import { RedisService } from '@movie-ticket/redis';
import { KafkaConsumerService, KAFKA_TOPICS } from '@movie-ticket/kafka';
import { KafkaEventType } from '@movie-ticket/types';

@WebSocketGateway({
  cors: { origin: '*', credentials: true },
  namespace: '/seats',
  transports: ['websocket', 'polling'],
})
export class SeatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleInit
{
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(SeatGateway.name);
  private readonly connectedClients = new Map<string, Set<string>>();

  constructor(
    private readonly redis: RedisService,
    private readonly kafkaConsumer: KafkaConsumerService,
  ) {}

  async onModuleInit() {
    // Subscribe to seat events from Kafka
    await this.kafkaConsumer.subscribe(
      [KAFKA_TOPICS.SEAT_EVENTS, KAFKA_TOPICS.BOOKING_EVENTS],
      async ({ message }) => {
        try {
          const event = JSON.parse(message.value?.toString() || '{}');
          await this.handleKafkaEvent(event);
        } catch (err) {
          this.logger.error('Error processing Kafka event:', err);
        }
      },
    );

    // Subscribe to Redis pub/sub for cross-instance broadcasting
    await this.redis.psubscribe('seats:*', (channel, message) => {
      const showId = channel.replace('seats:', '');
      this.server.to(`show:${showId}`).emit('seat-update', JSON.parse(message));
    });

    await this.redis.psubscribe('booking:*', (channel, message) => {
      const bookingId = channel.replace('booking:', '');
      this.server.to(`booking:${bookingId}`).emit('booking-update', JSON.parse(message));
    });
  }

  afterInit(server: Server) {
    this.logger.log('WebSocket Gateway initialized');
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    client.emit('connected', { clientId: client.id });
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    // Clean up room tracking
    this.connectedClients.forEach((clients, room) => {
      clients.delete(client.id);
      if (clients.size === 0) this.connectedClients.delete(room);
    });
  }

  // Client joins a show room to receive seat updates
  @SubscribeMessage('join-show')
  handleJoinShow(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { showId: string },
  ) {
    const room = `show:${data.showId}`;
    client.join(room);

    if (!this.connectedClients.has(room)) this.connectedClients.set(room, new Set());
    this.connectedClients.get(room)!.add(client.id);

    this.logger.log(`Client ${client.id} joined show room: ${data.showId}`);
    client.emit('joined-show', { showId: data.showId, room });
  }

  @SubscribeMessage('leave-show')
  handleLeaveShow(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { showId: string },
  ) {
    const room = `show:${data.showId}`;
    client.leave(room);
    this.connectedClients.get(room)?.delete(client.id);
    client.emit('left-show', { showId: data.showId });
  }

  // Client joins booking room for status updates
  @SubscribeMessage('join-booking')
  handleJoinBooking(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { bookingId: string },
  ) {
    const room = `booking:${data.bookingId}`;
    client.join(room);
    client.emit('joined-booking', { bookingId: data.bookingId });
  }

  // Ping for countdown timer keepalive
  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: Socket) {
    client.emit('pong', { timestamp: Date.now() });
  }

  // Handle incoming Kafka events and broadcast
  private async handleKafkaEvent(event: any) {
    const { eventType, payload } = event;

    switch (eventType) {
      case KafkaEventType.SEAT_LOCKED:
      case KafkaEventType.SEAT_RELEASED:
      case KafkaEventType.SEAT_BOOKED: {
        const { showId, seatIds, status } = payload;
        // Broadcast to all clients in this show's room
        this.server.to(`show:${showId}`).emit('seat-update', { showId, seatIds, status, timestamp: Date.now() });
        // Also publish to Redis for other WS service instances
        await this.redis.publish(`seats:${showId}`, JSON.stringify({ showId, seatIds, status }));
        break;
      }
      case KafkaEventType.BOOKING_CONFIRMED:
      case KafkaEventType.BOOKING_CANCELLED:
      case KafkaEventType.BOOKING_FAILED: {
        const { bookingId, status } = payload;
        this.server.to(`booking:${bookingId}`).emit('booking-update', { bookingId, status, timestamp: Date.now() });
        break;
      }
      case KafkaEventType.PAYMENT_COMPLETED:
      case KafkaEventType.PAYMENT_FAILED: {
        const { bookingId, status } = payload;
        this.server.to(`booking:${bookingId}`).emit('payment-update', { bookingId, paymentStatus: status, timestamp: Date.now() });
        break;
      }
    }
  }

  // Broadcast seat update from external call (e.g. inventory service)
  broadcastSeatUpdate(showId: string, seatIds: string[], status: string) {
    this.server.to(`show:${showId}`).emit('seat-update', { showId, seatIds, status, timestamp: Date.now() });
  }

  // Get connected clients count for a show
  getShowRoomSize(showId: string): number {
    return this.connectedClients.get(`show:${showId}`)?.size ?? 0;
  }
}
