import type { IncomingHttpHeaders } from 'node:http'
import { AppError } from '../lib/errors.js'

export interface CreatePaymentInput {
  orderNo: string
  amountCents: bigint
  expiresAt: Date
  description: string
  userId: string
  kind: 'credit_package' | 'case_product'
  metadata: Record<string, unknown>
}

export interface PaymentCreation {
  providerOrderId: string
  clientPayload: Record<string, unknown>
}

export interface NotificationInput {
  headers: IncomingHttpHeaders
  rawBody: string
  parsedBody: unknown
}

export type ProviderEventKind =
  'payment_succeeded' | 'payment_closed' | 'refund_succeeded' | 'refund_failed' | 'other'

export interface ProviderPaymentEvent {
  providerEventId: string
  kind: ProviderEventKind
  eventType: string
  orderNo: string | null
  amountCents: bigint | null
  refundAmountCents?: bigint | null
  providerTransactionId: string | null
  providerRefundId?: string | null
  providerRefundNo?: string | null
  eventCreatedAt: Date | null
  payload: Record<string, unknown>
}

export type PaymentCloseResult = 'closed' | 'not_found' | 'already_paid'

export interface PaymentProvider {
  readonly name: string
  isConfigured(): boolean
  createPayment(input: CreatePaymentInput): Promise<PaymentCreation>
  parseNotification(input: NotificationInput): Promise<ProviderPaymentEvent>
  queryPayment?(orderNo: string): Promise<ProviderPaymentEvent | null>
  closePayment?(orderNo: string): Promise<PaymentCloseResult>
  acknowledgement(): unknown
}

export class UnconfiguredPaymentProvider implements PaymentProvider {
  readonly name = 'wechat'

  isConfigured(): boolean {
    return false
  }

  async createPayment(input: CreatePaymentInput): Promise<PaymentCreation> {
    void input
    throw new AppError(
      503,
      'payment_not_configured',
      'WeChat Pay merchant credentials are not configured.'
    )
  }

  async parseNotification(input: NotificationInput): Promise<ProviderPaymentEvent> {
    void input
    throw new AppError(
      503,
      'payment_not_configured',
      'WeChat Pay merchant credentials are not configured.'
    )
  }

  acknowledgement(): unknown {
    return { code: 'SUCCESS', message: '成功' }
  }
}

export function assertPaymentProviderConfigured(provider: PaymentProvider): void {
  if (!provider.isConfigured()) {
    throw new AppError(
      503,
      'payment_not_configured',
      'WeChat Pay merchant credentials are not configured.'
    )
  }
}
