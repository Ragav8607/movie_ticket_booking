export declare enum UserRole {
    USER = "USER",
    ADMIN = "ADMIN",
    THEATER_OWNER = "THEATER_OWNER"
}
export declare enum BookingStatus {
    INITIATED = "INITIATED",
    LOCKED = "LOCKED",
    PAYMENT_PENDING = "PAYMENT_PENDING",
    CONFIRMED = "CONFIRMED",
    FAILED = "FAILED",
    CANCELLED = "CANCELLED",
    REFUNDED = "REFUNDED"
}
export declare enum PaymentStatus {
    PENDING = "PENDING",
    PROCESSING = "PROCESSING",
    COMPLETED = "COMPLETED",
    FAILED = "FAILED",
    REFUNDED = "REFUNDED",
    PARTIALLY_REFUNDED = "PARTIALLY_REFUNDED"
}
export declare enum PaymentProvider {
    RAZORPAY = "RAZORPAY",
    STRIPE = "STRIPE"
}
export declare enum SeatType {
    STANDARD = "STANDARD",
    PREMIUM = "PREMIUM",
    RECLINER = "RECLINER",
    VIP = "VIP"
}
export declare enum SeatStatus {
    AVAILABLE = "AVAILABLE",
    LOCKED = "LOCKED",
    BOOKED = "BOOKED",
    UNAVAILABLE = "UNAVAILABLE"
}
export declare enum ShowStatus {
    SCHEDULED = "SCHEDULED",
    ONGOING = "ONGOING",
    COMPLETED = "COMPLETED",
    CANCELLED = "CANCELLED"
}
export declare enum NotificationChannel {
    EMAIL = "EMAIL",
    SMS = "SMS",
    PUSH = "PUSH"
}
export declare enum NotificationStatus {
    PENDING = "PENDING",
    SENT = "SENT",
    FAILED = "FAILED"
}
export declare enum KafkaTopic {
    BOOKING_EVENTS = "booking-events",
    PAYMENT_EVENTS = "payment-events",
    NOTIFICATION_EVENTS = "notification-events",
    ANALYTICS_EVENTS = "analytics-events",
    SEAT_EVENTS = "seat-events"
}
export declare enum KafkaEventType {
    BOOKING_CREATED = "booking.created",
    BOOKING_CONFIRMED = "booking.confirmed",
    BOOKING_CANCELLED = "booking.cancelled",
    BOOKING_FAILED = "booking.failed",
    PAYMENT_INITIATED = "payment.initiated",
    PAYMENT_COMPLETED = "payment.completed",
    PAYMENT_FAILED = "payment.failed",
    PAYMENT_REFUNDED = "payment.refunded",
    NOTIFICATION_SEND = "notification.send",
    SEAT_LOCKED = "seat.locked",
    SEAT_RELEASED = "seat.released",
    SEAT_BOOKED = "seat.booked",
    SHOW_CANCELLED = "show.cancelled"
}
export interface KafkaMessage<T = unknown> {
    eventType: KafkaEventType;
    topic: KafkaTopic;
    payload: T;
    metadata: {
        traceId: string;
        timestamp: string;
        version: string;
        correlationId?: string;
    };
}
export interface BookingEventPayload {
    bookingId: string;
    userId: string;
    showId: string;
    seatIds: string[];
    totalAmount: number;
    status: BookingStatus;
    idempotencyKey: string;
}
export interface PaymentEventPayload {
    paymentId: string;
    bookingId: string;
    userId: string;
    amount: number;
    currency: string;
    provider: PaymentProvider;
    status: PaymentStatus;
    providerPaymentId?: string;
    providerOrderId?: string;
    errorMessage?: string;
}
export interface NotificationEventPayload {
    userId: string;
    channel: NotificationChannel;
    template: string;
    data: Record<string, unknown>;
    email?: string;
    phone?: string;
    deviceToken?: string;
}
export interface AnalyticsEventPayload {
    eventType: string;
    userId?: string;
    showId?: string;
    bookingId?: string;
    revenue?: number;
    seats?: number;
    timestamp: string;
    metadata?: Record<string, unknown>;
}
export interface SeatEventPayload {
    showId: string;
    seatIds: string[];
    status: SeatStatus;
    userId?: string;
    lockToken?: string;
}
export interface ApiResponse<T = unknown> {
    success: boolean;
    data?: T;
    error?: string;
    message?: string;
    statusCode: number;
    timestamp: string;
    traceId?: string;
}
export interface PaginatedResponse<T = unknown> {
    data: T[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
}
export interface PaginationQuery {
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
}
export interface JwtPayload {
    sub: string;
    email: string;
    role: UserRole;
    iat?: number;
    exp?: number;
}
export interface AuthTokens {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
}
export interface SeatLockInfo {
    seatId: string;
    showId: string;
    userId: string;
    lockToken: string;
    expiresAt: Date;
    ttl: number;
}
export interface SeatAvailability {
    seatId: string;
    row: string;
    column: number;
    seatType: SeatType;
    price: number;
    status: SeatStatus;
    lockExpiresAt?: Date;
}
//# sourceMappingURL=index.d.ts.map