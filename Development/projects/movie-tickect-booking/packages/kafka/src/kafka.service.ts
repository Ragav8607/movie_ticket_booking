import {
  Kafka,
  Producer,
  Consumer,
  KafkaConfig,
  ProducerRecord,
  ConsumerConfig,
  EachMessagePayload,
  Partitioners,
} from 'kafkajs';
import { KafkaTopic, KafkaMessage } from '@movie-ticket/types';

function kafkaEnabled(): boolean {
  return process.env.KAFKA_ENABLED === 'true' || process.env.NODE_ENV === 'production';
}

export class KafkaProducerService {
  private readonly kafka: Kafka;
  private readonly producer: Producer;
  private connected = false;

  constructor(config?: Partial<KafkaConfig>) {
    this.kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'movie-ticket-booking',
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
      retry: {
        initialRetryTime: 100,
        retries: 8,
      },
      ...config,
    });

    this.producer = this.kafka.producer({
      createPartitioner: Partitioners.LegacyPartitioner,
      allowAutoTopicCreation: true,
      transactionTimeout: 30000,
    });
  }

  async connect(): Promise<void> {
    if (!kafkaEnabled()) {
      return;
    }
    if (!this.connected) {
      await this.producer.connect();
      this.connected = true;
      console.log('[Kafka] Producer connected');
    }
  }

  async disconnect(): Promise<void> {
    if (this.connected) {
      await this.producer.disconnect();
      this.connected = false;
    }
  }

  async publish<T>(
    topic: KafkaTopic,
    message: KafkaMessage<T>,
    key?: string,
  ): Promise<void> {
    if (!kafkaEnabled()) {
      return;
    }
    if (!this.connected) await this.connect();

    const record: ProducerRecord = {
      topic,
      messages: [
        {
          key: key || message.metadata.traceId,
          value: JSON.stringify(message),
          headers: {
            'event-type': message.eventType,
            'trace-id': message.metadata.traceId,
            'correlation-id': message.metadata.correlationId || '',
            timestamp: message.metadata.timestamp,
          },
        },
      ],
    };

    await this.producer.send(record);
  }

  async publishBatch<T>(
    topic: KafkaTopic,
    messages: Array<{ message: KafkaMessage<T>; key?: string }>,
  ): Promise<void> {
    if (!kafkaEnabled()) {
      return;
    }
    if (!this.connected) await this.connect();

    await this.producer.send({
      topic,
      messages: messages.map(({ message, key }) => ({
        key: key || message.metadata.traceId,
        value: JSON.stringify(message),
        headers: {
          'event-type': message.eventType,
          'trace-id': message.metadata.traceId,
        },
      })),
    });
  }
}

export class KafkaConsumerService {
  private readonly kafka: Kafka;
  private consumer: Consumer;
  private connected = false;
  private handlers: Map<string, (payload: EachMessagePayload) => Promise<void>> = new Map();

  constructor(groupId?: string, config?: Partial<KafkaConfig>) {
    this.kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'movie-ticket-booking',
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
      retry: {
        initialRetryTime: 100,
        retries: 8,
      },
      ...config,
    });

    const consumerConfig: ConsumerConfig = {
      groupId: groupId || process.env.KAFKA_GROUP_ID || 'movie-ticket-group',
      sessionTimeout: 30000,
      heartbeatInterval: 3000,
      maxWaitTimeInMs: 5000,
      retry: {
        initialRetryTime: 100,
        retries: 8,
      },
    };

    this.consumer = this.kafka.consumer(consumerConfig);
  }

  async connect(): Promise<void> {
    if (!kafkaEnabled()) {
      return;
    }
    if (!this.connected) {
      await this.consumer.connect();
      this.connected = true;
      console.log('[Kafka] Consumer connected');
    }
  }

  async disconnect(): Promise<void> {
    if (this.connected) {
      await this.consumer.disconnect();
      this.connected = false;
    }
  }

  async subscribe(
    topics: KafkaTopic[],
    handler: (payload: EachMessagePayload) => Promise<void>,
    fromBeginning = false,
  ): Promise<void> {
    if (!kafkaEnabled()) {
      console.log('[Kafka] Disabled; skipping consumer subscription');
      return;
    }
    if (!this.connected) await this.connect();

    for (const topic of topics) {
      await this.consumer.subscribe({ topic, fromBeginning });
      this.handlers.set(topic, handler);
    }

    await this.consumer.run({
      eachMessage: async (payload) => {
        const topicHandler = this.handlers.get(payload.topic);
        if (topicHandler) {
          try {
            await topicHandler(payload);
          } catch (error) {
            console.error(`[Kafka] Error processing message from ${payload.topic}:`, error);
          }
        }
      },
    });
  }
}

export function buildKafkaMessage<T>(
  eventType: string,
  topic: KafkaTopic,
  payload: T,
  correlationId?: string,
): KafkaMessage<T> {
  return {
    eventType: eventType as any,
    topic,
    payload,
    metadata: {
      traceId: generateTraceId(),
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      correlationId,
    },
  };
}

function generateTraceId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export * from './topics';
