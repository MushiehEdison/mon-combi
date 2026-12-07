export type PaymentMethod = 'mtn_momo' | 'orange_money';
export type PaymentStatus = 'en_attente' | 'paye' | 'echoue' | 'rembourse';

export type PaymentInitiation = {
  paymentId: string;
  amount: number;
  method: PaymentMethod;
  payerPhone: string;
  recipientPhone: string | null;
};

export type ParsedPaymentWebhook = {
  reference: string;
  status: 'paid' | 'failed';
};

export interface PaymentProvider {
  initiate(input: PaymentInitiation): Promise<{ instructions: string; providerReference: string | null }>;
  checkStatus(status: PaymentStatus): Promise<PaymentStatus>;
  verifyWebhook(rawBody: string, signature: string, secret: string): Promise<boolean>;
  parseWebhook(payload: unknown): ParsedPaymentWebhook | null;
}

export class ManualProvider implements PaymentProvider {
  async initiate(input: PaymentInitiation) {
    const recipient = input.recipientPhone
      ? `Envoyez exactement ${input.amount} FCFA au ${input.recipientPhone}.`
      : 'Contactez l’équipe Mon Combi pour obtenir les coordonnées officielles avant tout transfert.';
    return {
      instructions: `Mode manuel : aucun débit automatique. ${recipient} Utilisez ${input.method === 'mtn_momo' ? 'MTN Mobile Money' : 'Orange Money'} et le numéro ${input.payerPhone}. Conservez votre preuve ; l’équipe vérifiera le paiement et le confirmera dans l’application. Référence : ${input.paymentId.slice(0, 8).toUpperCase()}.`,
      providerReference: null,
    };
  }

  async checkStatus(status: PaymentStatus) {
    return status;
  }

  async verifyWebhook() {
    return false;
  }

  parseWebhook() {
    return null;
  }
}

export class CampayProvider implements PaymentProvider {
  async initiate(_input: PaymentInitiation): Promise<{ instructions: string; providerReference: string | null }> {
    throw new Error('CamPay is not configured. TODO: implement authenticated payment initiation.');
  }

  async checkStatus(_status: PaymentStatus): Promise<PaymentStatus> {
    throw new Error('CamPay is not configured. TODO: implement transaction status lookup.');
  }

  async verifyWebhook(rawBody: string, signature: string, secret: string): Promise<boolean> {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)));
    const expected = [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (signature.length !== expected.length) return false;
    let difference = 0;
    for (let index = 0; index < expected.length; index += 1) difference |= signature.charCodeAt(index) ^ expected.charCodeAt(index);
    return difference === 0;
  }

  parseWebhook(payload: unknown): ParsedPaymentWebhook | null {
    if (typeof payload !== 'object' || payload === null) return null;
    const event = payload as { reference?: unknown; status?: unknown };
    if (typeof event.reference !== 'string' || !event.reference.trim()) return null;
    if (event.status === 'SUCCESS' || event.status === 'success' || event.status === 'paid') {
      return { reference: event.reference, status: 'paid' };
    }
    if (event.status === 'FAILED' || event.status === 'failed') {
      return { reference: event.reference, status: 'failed' };
    }
    return null;
  }
}
