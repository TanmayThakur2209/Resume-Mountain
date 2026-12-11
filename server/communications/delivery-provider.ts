export type DeliveryRequest = { recipientEmail: string; subject: string; body: string; idempotencyKey: string };
export type DeliveryResult =
  | { kind: "sent"; senderEmail: string; providerMessageId: string; sentAt: Date }
  | { kind: "simulated" };

export interface EmailDeliveryProvider {
  readonly name: "gmail" | "local_test" | "unconfigured";
  send(request: DeliveryRequest): Promise<DeliveryResult>;
}

export class EmailDeliveryError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; this.name = "EmailDeliveryError"; }
}

/** Local development behavior is visibly simulated and never claims delivery. */
export class LocalTestEmailDeliveryProvider implements EmailDeliveryProvider {
  readonly name = "local_test";
  async send(_request: DeliveryRequest): Promise<DeliveryResult> { return { kind: "simulated" }; }
}

/** Used where no real mail provider has been configured, including production. */
export class UnavailableEmailDeliveryProvider implements EmailDeliveryProvider {
  readonly name = "unconfigured";
  async send(_request: DeliveryRequest): Promise<DeliveryResult> {
    throw new EmailDeliveryError("email_provider_unavailable", "No email delivery provider is configured. The message was not sent.");
  }
}
