"use strict";
// ============================================================
// SHARED TYPES & ENUMS
// ============================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.KafkaEventType = exports.KafkaTopic = exports.NotificationStatus = exports.NotificationChannel = exports.ShowStatus = exports.SeatStatus = exports.SeatType = exports.PaymentProvider = exports.PaymentStatus = exports.BookingStatus = exports.UserRole = void 0;
var UserRole;
(function (UserRole) {
    UserRole["USER"] = "USER";
    UserRole["ADMIN"] = "ADMIN";
    UserRole["THEATER_OWNER"] = "THEATER_OWNER";
})(UserRole || (exports.UserRole = UserRole = {}));
var BookingStatus;
(function (BookingStatus) {
    BookingStatus["INITIATED"] = "INITIATED";
    BookingStatus["LOCKED"] = "LOCKED";
    BookingStatus["PAYMENT_PENDING"] = "PAYMENT_PENDING";
    BookingStatus["CONFIRMED"] = "CONFIRMED";
    BookingStatus["FAILED"] = "FAILED";
    BookingStatus["CANCELLED"] = "CANCELLED";
    BookingStatus["REFUNDED"] = "REFUNDED";
})(BookingStatus || (exports.BookingStatus = BookingStatus = {}));
var PaymentStatus;
(function (PaymentStatus) {
    PaymentStatus["PENDING"] = "PENDING";
    PaymentStatus["PROCESSING"] = "PROCESSING";
    PaymentStatus["COMPLETED"] = "COMPLETED";
    PaymentStatus["FAILED"] = "FAILED";
    PaymentStatus["REFUNDED"] = "REFUNDED";
    PaymentStatus["PARTIALLY_REFUNDED"] = "PARTIALLY_REFUNDED";
})(PaymentStatus || (exports.PaymentStatus = PaymentStatus = {}));
var PaymentProvider;
(function (PaymentProvider) {
    PaymentProvider["RAZORPAY"] = "RAZORPAY";
    PaymentProvider["STRIPE"] = "STRIPE";
})(PaymentProvider || (exports.PaymentProvider = PaymentProvider = {}));
var SeatType;
(function (SeatType) {
    SeatType["STANDARD"] = "STANDARD";
    SeatType["PREMIUM"] = "PREMIUM";
    SeatType["RECLINER"] = "RECLINER";
    SeatType["VIP"] = "VIP";
})(SeatType || (exports.SeatType = SeatType = {}));
var SeatStatus;
(function (SeatStatus) {
    SeatStatus["AVAILABLE"] = "AVAILABLE";
    SeatStatus["LOCKED"] = "LOCKED";
    SeatStatus["BOOKED"] = "BOOKED";
    SeatStatus["UNAVAILABLE"] = "UNAVAILABLE";
})(SeatStatus || (exports.SeatStatus = SeatStatus = {}));
var ShowStatus;
(function (ShowStatus) {
    ShowStatus["SCHEDULED"] = "SCHEDULED";
    ShowStatus["ONGOING"] = "ONGOING";
    ShowStatus["COMPLETED"] = "COMPLETED";
    ShowStatus["CANCELLED"] = "CANCELLED";
})(ShowStatus || (exports.ShowStatus = ShowStatus = {}));
var NotificationChannel;
(function (NotificationChannel) {
    NotificationChannel["EMAIL"] = "EMAIL";
    NotificationChannel["SMS"] = "SMS";
    NotificationChannel["PUSH"] = "PUSH";
})(NotificationChannel || (exports.NotificationChannel = NotificationChannel = {}));
var NotificationStatus;
(function (NotificationStatus) {
    NotificationStatus["PENDING"] = "PENDING";
    NotificationStatus["SENT"] = "SENT";
    NotificationStatus["FAILED"] = "FAILED";
})(NotificationStatus || (exports.NotificationStatus = NotificationStatus = {}));
var KafkaTopic;
(function (KafkaTopic) {
    KafkaTopic["BOOKING_EVENTS"] = "booking-events";
    KafkaTopic["PAYMENT_EVENTS"] = "payment-events";
    KafkaTopic["NOTIFICATION_EVENTS"] = "notification-events";
    KafkaTopic["ANALYTICS_EVENTS"] = "analytics-events";
    KafkaTopic["SEAT_EVENTS"] = "seat-events";
})(KafkaTopic || (exports.KafkaTopic = KafkaTopic = {}));
var KafkaEventType;
(function (KafkaEventType) {
    // Booking events
    KafkaEventType["BOOKING_CREATED"] = "booking.created";
    KafkaEventType["BOOKING_CONFIRMED"] = "booking.confirmed";
    KafkaEventType["BOOKING_CANCELLED"] = "booking.cancelled";
    KafkaEventType["BOOKING_FAILED"] = "booking.failed";
    // Payment events
    KafkaEventType["PAYMENT_INITIATED"] = "payment.initiated";
    KafkaEventType["PAYMENT_COMPLETED"] = "payment.completed";
    KafkaEventType["PAYMENT_FAILED"] = "payment.failed";
    KafkaEventType["PAYMENT_REFUNDED"] = "payment.refunded";
    // Notification events
    KafkaEventType["NOTIFICATION_SEND"] = "notification.send";
    // Seat events
    KafkaEventType["SEAT_LOCKED"] = "seat.locked";
    KafkaEventType["SEAT_RELEASED"] = "seat.released";
    KafkaEventType["SEAT_BOOKED"] = "seat.booked";
    // Show events
    KafkaEventType["SHOW_CANCELLED"] = "show.cancelled";
})(KafkaEventType || (exports.KafkaEventType = KafkaEventType = {}));
//# sourceMappingURL=index.js.map