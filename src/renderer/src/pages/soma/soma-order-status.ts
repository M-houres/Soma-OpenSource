type Translate = (key: string) => string

export const orderStatusLabel = (status: string, t: Translate): string => {
  switch (status) {
    case 'pending_payment':
      return t('Pending payment')
    case 'payment_created':
      return t('Payment created, awaiting confirmation')
    case 'paid':
      return t('Paid')
    case 'refund_review':
      return t('Refund under review')
    case 'refunded':
      return t('Refunded')
    case 'expired':
      return t('Expired')
    case 'cancelled':
      return t('Cancelled')
    case 'payment_failed':
      return t('Payment failed')
    default:
      return status
  }
}
