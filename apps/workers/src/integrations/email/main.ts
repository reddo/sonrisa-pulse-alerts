import type { NotificationChannel } from '@sonrisa/shared';

/**
 * Independent Email Integration Consumer Entrypoint Stub (Implemented in Step 5)
 * Note: Strictly decoupled from @sonrisa/db; communicates only via API_BASE_URL + SERVICE_API_KEY.
 */
export type EmailConsumerContractCheck = NotificationChannel;
console.log('[@sonrisa/workers:email-consumer] scaffold ready');
