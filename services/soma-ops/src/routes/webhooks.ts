import type { FastifyInstance } from "fastify";
import type { AppServices } from "../app.js";
import { AppError } from "../lib/errors.js";
import type { PaymentProvider } from "../providers/payment.js";

export async function registerWebhookRoutes(
  app: FastifyInstance,
  dependencies: { paymentProvider: PaymentProvider; services: AppServices }
): Promise<void> {
  app.post(
    "/v1/webhooks/wechat/pay",
    { config: { rateLimit: { max: 600, timeWindow: "1 minute" } } },
    async (request, reply) => {
      if (!request.rawBody) throw new AppError(400, "empty_callback", "The callback body is empty.");
      const event = await dependencies.paymentProvider.parseNotification({
        headers: request.headers,
        rawBody: request.rawBody,
        parsedBody: request.body
      });
      const result = await dependencies.services.orderService.handlePaymentEvent(event);
      request.log.info(
        {
          event: "payment_callback_processed",
          providerEventId: event.providerEventId,
          eventType: event.eventType,
          processingStatus: result.status,
          orderId: result.orderId,
          duplicate: result.duplicate
        },
        "payment callback processed"
      );
      return reply.send(dependencies.paymentProvider.acknowledgement());
    }
  );
}
