import { describe, expect, it } from 'vitest';
import { PayPalClient } from './client.js';

describe('PayPalClient', () => {
  it('instantiates in mock mode when credentials are not configured', () => {
    const client = new PayPalClient({ mock: true });
    expect(client.isMockMode).toBe(true);
  });

  it('generates a mock access token in mock mode', async () => {
    const client = new PayPalClient({ mock: true });
    const token = await client.getAccessToken();
    expect(token).toContain('mock_sandbox_access_token');
  });

  it('retrieves dispute details in mock mode', async () => {
    const client = new PayPalClient({ mock: true });
    const dispute = await client.getDispute('PP-D-12345');
    expect(dispute.dispute_id).toBe('PP-D-12345');
    expect(dispute.status).toBe('WAITING_FOR_SELLER_RESPONSE');
  });

  it('concedes dispute via acceptDisputeClaim in mock mode', async () => {
    const client = new PayPalClient({ mock: true });
    const result = await client.acceptDisputeClaim('PP-D-12345', 'Lost in transit');
    expect(result.success).toBe(true);
    expect(result.action).toBe('accept_claim');
    expect(result.externalRef).toBeDefined();
  });

  it('contests dispute via provideEvidence in mock mode', async () => {
    const client = new PayPalClient({ mock: true });
    const result = await client.provideEvidence('PP-D-12345', {
      notes: 'Item delivered before dispute opened. Tracking proof attached.',
      trackingNumber: 'LSC123456789',
      carrier: 'Loop Logistics',
    });
    expect(result.success).toBe(true);
    expect(result.action).toBe('provide_evidence');
    expect(result.externalRef).toBeDefined();
  });

  it('verifies webhook signature in mock mode', async () => {
    const client = new PayPalClient({ mock: true });
    const verified = await client.verifyWebhookSignature({
      authAlgo: 'SHA256withRSA',
      certUrl: 'https://api.sandbox.paypal.com/cert.pem',
      transmissionId: 'trans_123',
      transmissionSig: 'sig_123',
      transmissionTime: new Date().toISOString(),
      webhookId: 'WH-123',
      webhookEvent: { event_type: 'CUSTOMER.DISPUTE.CREATED' },
    });
    expect(verified).toBe(true);
  });

  it('creates and captures an order in mock mode', async () => {
    const client = new PayPalClient({ mock: true });
    const result = await client.createAndCaptureOrder({
      amountCents: 8300,
      currency: 'USD',
      description: 'Loop order',
      paymentSourceId: 'fastlane_tok_test',
    });
    expect(result.orderId).toBeDefined();
    expect(result.captureId).toBe(`CAP-${result.paypalOrderId}`);
    expect(result.status).toBe('COMPLETED');
  });

  it('captures an SDK-approved order in mock mode', async () => {
    const client = new PayPalClient({ mock: true });
    const result = await client.captureOrder({ paypalOrderId: 'PP-SDK-APPROVED-123' });
    expect(result.captureId).toBe('CAP-PP-SDK-APPROVED-123');
    expect(result.status).toBe('COMPLETED');
  });

  it('rejects placeholder tokens in sandbox mode with an actionable error', async () => {
    const client = new PayPalClient({
      clientId: 'id',
      clientSecret: 'secret',
      env: 'sandbox',
      mock: false,
    });
    expect(client.isMockMode).toBe(false);
    expect(client.mode).toBe('sandbox');
    await expect(
      client.captureOrder({ paypalOrderId: 'PP-1', paymentSourceId: 'fastlane_single_use_tok_4412' }),
    ).rejects.toThrow(/demo placeholder|vault\/setup token/);
  });

  it('fails clearly when sandbox is compulsory and credentials are missing', async () => {
    const client = new PayPalClient({ clientId: '', clientSecret: '', env: 'sandbox', mock: false });
    expect(client.isMockMode).toBe(false);
    await expect(client.getAccessToken()).rejects.toThrow(/PayPal Sandbox credentials required/);
  });

  it('exposes a real DisputeExecutor that routes to the REST calls', async () => {
    const client = new PayPalClient({ mock: true });
    const executor = client.asExecutor();
    const contested = await executor.contest('PP-D-1', {}, { summary: 'evidence', ledgerRootHash: 'root' });
    expect(contested.action).toBe('CONTESTED');
    const conceded = await executor.concede('PP-D-2', {}, {});
    expect(conceded.action).toBe('CONCEDED');
  });
});

