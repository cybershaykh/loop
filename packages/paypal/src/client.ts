/**
 * PayPal API Client (PRD 4.10, S1, S3).
 *
 * Implements typed interactions with PayPal Sandbox:
 * - OAuth2 token exchange with caching
 * - Orders v2 create & capture (real REST)
 * - Disputes API: show, accept-claim, provide-evidence
 * - Webhook signature verification
 *
 * Sandbox is compulsory: without explicit PAYPAL_MOCK=true the client calls
 * the real PayPal REST APIs and fails with a clear error if credentials are
 * missing. Tests/fixtures pass `mock:true` explicitly; the API routes set
 * `PAYPAL_MOCK=true` in tests. For local demos either configure real sandbox
 * keys (see README §5) or explicitly set PAYPAL_MOCK=true.
 */

export interface PayPalConfig {
  readonly clientId?: string;
  readonly clientSecret?: string;
  readonly env?: 'sandbox' | 'live';
  readonly mock?: boolean;
}

export interface DisputeDetails {
  readonly dispute_id: string;
  readonly create_time: string;
  readonly status: string;
  readonly dispute_amount: { readonly currency_code: string; readonly value: string };
  readonly reason: string;
  readonly disputed_transactions?: readonly {
    readonly seller_transaction_id: string;
    readonly buyer_transaction_id?: string;
  }[];
  readonly messages?: readonly {
    readonly posted_by: string;
    readonly time_posted: string;
    readonly content: string;
  }[];
}

export interface AcceptClaimResult {
  readonly success: boolean;
  readonly disputeId: string;
  readonly action: 'accept_claim';
  readonly externalRef?: string;
}

export interface ProvideEvidenceResult {
  readonly success: boolean;
  readonly disputeId: string;
  readonly action: 'provide_evidence';
  readonly externalRef?: string;
}

export interface CreateOrderResult {
  readonly orderId: string;
  readonly status: string;
  readonly paypalOrderId: string;
}

export interface CaptureOrderResult {
  readonly captureId: string;
  readonly status: string;
}

/** Placeholder tokens the demo checkout generates when Fastlane JS SDK isn't integrated. */
export function isPlaceholderPaymentToken(token: string): boolean {
  return token.startsWith('fastlane_') || token.startsWith('fastlane_token') ;
}

function dollars(amountCents: number): string {
  return (amountCents / 100).toFixed(2);
}

export class PayPalClient {
  private readonly baseUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly isMock: boolean;
  private cachedToken: { token: string; expiresAt: number } | null = null;

  constructor(config?: PayPalConfig) {
    this.clientId = config?.clientId ?? process.env['PAYPAL_CLIENT_ID'] ?? '';
    this.clientSecret = config?.clientSecret ?? process.env['PAYPAL_CLIENT_SECRET'] ?? '';
    const env = config?.env ?? (process.env['PAYPAL_ENV'] === 'live' ? 'live' : 'sandbox');
    this.baseUrl = env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
    // Sandbox is compulsory by default. Mock only when explicitly requested.
    this.isMock = config?.mock ?? process.env['PAYPAL_MOCK'] === 'true';
  }

  /** Throws a clear setup error when sandbox mode is on but credentials are missing. */
  private requireCredentials(): void {
    if (!this.clientId || !this.clientSecret) {
      throw new Error(
        'PayPal Sandbox credentials required (compulsory). Set PAYPAL_CLIENT_ID and ' +
          'PAYPAL_CLIENT_SECRET in .env (developer.paypal.com → Apps & Credentials), ' +
          'or set PAYPAL_MOCK=true to run the simulated checkout. See README §5.',
      );
    }
  }

  get isMockMode(): boolean {
    return this.isMock;
  }

  /** 'mock' or 'sandbox' (or 'live') — surfaced on GET /health so the UI can show the mode. */
  get mode(): 'mock' | 'sandbox' | 'live' {
    if (this.isMock) return 'mock';
    return this.baseUrl.includes('live') ? 'live' : 'sandbox';
  }

  async getAccessToken(): Promise<string> {
    if (this.isMock) {
      return 'mock_sandbox_access_token_' + Date.now();
    }
    this.requireCredentials();

    if (this.cachedToken && Date.now() < this.cachedToken.expiresAt - 60_000) {
      return this.cachedToken.token;
    }

    const auth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const res = await fetch(`${this.baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`PayPal OAuth failed (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.cachedToken = {
      token: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    return data.access_token;
  }

  /**
   * Real Orders v2 create (intent: CAPTURE). In mock mode returns a simulated id.
   * When `paymentToken` is a real vault setup token it can be captured with captureOrder.
   */
  async createOrder(input: {
    readonly amountCents: number;
    readonly currency?: string;
    readonly description?: string;
    readonly customId?: string;
  }): Promise<CreateOrderResult> {
    const orderId = `PP-ORDER-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
    if (this.isMock) {
      return { orderId, paypalOrderId: orderId, status: 'CREATED' };
    }
    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            amount: {
              currency_code: input.currency ?? 'USD',
              value: dollars(input.amountCents),
            },
            description: input.description ?? 'Loop storefront order (sandbox)',
            custom_id: input.customId,
          },
        ],
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`PayPal Orders v2 create-order failed (${res.status}): ${err}`);
    }
    const data = (await res.json()) as { id: string; status: string };
    return { orderId: data.id, paypalOrderId: data.id, status: data.status };
  }

  /**
   * Real Orders v2 capture. When the order was approved via the PayPal JS SDK
   * popup (the standard sandbox flow), call with just `paypalOrderId` — the
   * buyer has already approved and no `payment_source` is needed.
   *
   * If `paymentSourceId` is a placeholder demo token (`fastlane_*`), the call
   * is rejected with an actionable error in real mode. In mock mode capture
   * always succeeds.
   */
  async captureOrder(input: {
    readonly paypalOrderId: string;
    readonly paymentSourceId?: string;
  }): Promise<CaptureOrderResult> {
    if (this.isMock) {
      return { captureId: `CAP-${input.paypalOrderId}`, status: 'COMPLETED' };
    }
    if (input.paymentSourceId && isPlaceholderPaymentToken(input.paymentSourceId)) {
      throw new Error(
        `Payment token "${input.paymentSourceId.slice(0, 24)}..." is a demo placeholder. ` +
          'In sandbox mode, pass a real vault/setup token from the PayPal JS SDK Fastlane flow ' +
          '(see README §5) or set PAYPAL_MOCK=true to use the simulated checkout.',
      );
    }
    const token = await this.getAccessToken();

    // When the order was approved via the JS SDK popup there is no
    // payment_source to send — just POST to the capture endpoint.
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    let body: string | undefined;
    if (input.paymentSourceId) {
      body = JSON.stringify({ payment_source: { token: { id: input.paymentSourceId, type: 'SETUP_TOKEN' } } });
    }

    const res = await fetch(
      `${this.baseUrl}/v2/checkout/orders/${encodeURIComponent(input.paypalOrderId)}/capture`,
      {
        method: 'POST',
        headers,
        ...(body !== undefined ? { body } : {}),
      },
    );
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`PayPal Orders v2 capture failed (${res.status}): ${err}`);
    }
    const data = (await res.json()) as {
      purchase_units?: Array<{ payments?: { captures?: Array<{ id: string }> } }>;
      id?: string;
      status?: string;
    };
    const captureId = data.purchase_units?.[0]?.payments?.captures?.[0]?.id ?? data.id ?? input.paypalOrderId;
    return { captureId, status: data.status ?? 'COMPLETED' };
  }

  /** Convenience: create + capture in one call. */
  async createAndCaptureOrder(input: {
    readonly amountCents: number;
    readonly currency?: string;
    readonly description?: string;
    readonly customId?: string;
    readonly paymentSourceId?: string;
  }): Promise<CreateOrderResult & CaptureOrderResult> {
    const created = await this.createOrder({
      amountCents: input.amountCents,
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.customId !== undefined ? { customId: input.customId } : {}),
    });
    const captured = await this.captureOrder({
      paypalOrderId: created.paypalOrderId,
      ...(input.paymentSourceId !== undefined ? { paymentSourceId: input.paymentSourceId } : {}),
    });
    return { ...created, ...captured };
  }

  async getDispute(disputeId: string): Promise<DisputeDetails> {
    if (this.isMock) {
      return {
        dispute_id: disputeId,
        create_time: new Date().toISOString(),
        status: 'WAITING_FOR_SELLER_RESPONSE',
        dispute_amount: { currency_code: 'USD', value: '138.00' },
        reason: 'MERCHANDISE_OR_SERVICE_NOT_RECEIVED',
        disputed_transactions: [{ seller_transaction_id: `CAP_${disputeId}` }],
      };
    }

    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/v1/customer/disputes/${encodeURIComponent(disputeId)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });

    if (!res.ok) {
      throw new Error(`Failed to get dispute ${disputeId}: ${res.statusText}`);
    }

    return (await res.json()) as DisputeDetails;
  }

  /**
   * Concedes the dispute via accept_dispute_claim (PRD 4.9 & 4.10).
   * Used when goods were lost in transit or returned.
   */
  async acceptDisputeClaim(disputeId: string, note = 'Conceded by Loop Defense Agent'): Promise<AcceptClaimResult> {
    if (this.isMock) {
      return {
        success: true,
        disputeId,
        action: 'accept_claim',
        externalRef: `pp_mock_concede_${Date.now()}`,
      };
    }

    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/v1/customer/disputes/${encodeURIComponent(disputeId)}/accept-claim`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        note,
        accept_claim_reason: 'DID_NOT_SHIP_ITEM',
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`accept_dispute_claim failed for ${disputeId}: ${err}`);
    }

    return {
      success: true,
      disputeId,
      action: 'accept_claim',
      externalRef: `pp_concede_${Date.now()}`,
    };
  }

  /**
   * Contests the dispute via provide-evidence (PRD 4.9 & 4.10).
   * Submits the compiled Evidence Packet and carrier tracking.
   */
  async provideEvidence(
    disputeId: string,
    evidence: {
      readonly notes: string;
      readonly trackingNumber?: string;
      readonly carrier?: string;
      readonly evidenceType?: string;
    },
  ): Promise<ProvideEvidenceResult> {
    if (this.isMock) {
      return {
        success: true,
        disputeId,
        action: 'provide_evidence',
        externalRef: `pp_mock_contest_${Date.now()}`,
      };
    }

    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/v1/customer/disputes/${encodeURIComponent(disputeId)}/provide-evidence`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        note: evidence.notes,
        evidence_type: evidence.evidenceType ?? 'PROOF_OF_DELIVERY',
        evidence_info: {
          tracking_info: evidence.trackingNumber
            ? [{ carrier_name: evidence.carrier ?? 'OTHER', tracking_number: evidence.trackingNumber }]
            : undefined,
        },
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`provide-evidence failed for ${disputeId}: ${err}`);
    }

    return {
      success: true,
      disputeId,
      action: 'provide_evidence',
      externalRef: `pp_contest_${Date.now()}`,
    };
  }

  /**
   * Verifies PayPal Webhook Signature (PRD M1, 4.12).
   */
  async verifyWebhookSignature(input: {
    readonly authAlgo: string;
    readonly certUrl: string;
    readonly transmissionId: string;
    readonly transmissionSig: string;
    readonly transmissionTime: string;
    readonly webhookId: string;
    readonly webhookEvent: Record<string, unknown>;
  }): Promise<boolean> {
    if (this.isMock) {
      return true;
    }

    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        auth_algo: input.authAlgo,
        cert_url: input.certUrl,
        transmission_id: input.transmissionId,
        transmission_sig: input.transmissionSig,
        transmission_time: input.transmissionTime,
        webhook_id: input.webhookId,
        webhook_event: input.webhookEvent,
      }),
    });

    if (!res.ok) return false;
    const data = (await res.json()) as { verification_status: string };
    return data.verification_status === 'SUCCESS';
  }

  /**
   * Real executor that satisfies the domain's DisputeExecutor shape.
   * Only reachable through the policy gate in `autonomy=on` mode — the
   * gate is the sole caller, exactly as in mock mode.
   */
  asExecutor(): {
    contest(disputeId: string, _decision: unknown, packet: unknown): Promise<{ ok: boolean; action: 'CONTESTED' | 'CONCEDED' | 'SKIPPED'; externalRef: string | null; detail: string }>;
    concede(disputeId: string, _decision: unknown, _packet: unknown): Promise<{ ok: boolean; action: 'CONTESTED' | 'CONCEDED' | 'SKIPPED'; externalRef: string | null; detail: string }>;
  } {
    return {
      contest: async (disputeId, _decision, packet) => {
        const p = packet as { summary?: string; ledgerRootHash?: string };
        const result = await this.provideEvidence(disputeId, {
          notes: p.summary ?? 'Loop defense agent evidence packet (sandbox)',
          evidenceType: 'PROOF_OF_DELIVERY',
        });
        return {
          ok: result.success,
          action: 'CONTESTED',
          externalRef: result.externalRef ?? null,
          detail: `Evidence submitted to PayPal (root hash ${p.ledgerRootHash ?? 'n/a'}).`,
        };
      },
      concede: async (disputeId, _decision) => {
        const result = await this.acceptDisputeClaim(disputeId, 'Conceded by Loop Defense Agent');
        return {
          ok: result.success,
          action: 'CONCEDED',
          externalRef: result.externalRef ?? null,
          detail: 'Dispute claim accepted via PayPal.',
        };
      },
    };
  }
}

