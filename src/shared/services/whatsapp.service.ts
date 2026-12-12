import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

export type AppointmentMessage = {
  phone: string;
  patientName: string;
  doctorName: string;
  clinicName: string;
  date: Date;
  timeFrom: string;
};

/**
 * Sends the appointment confirmation through the WhatsApp Cloud API using a
 * pre-approved template whose body has four variables, in this order:
 *   {{1}} patient, {{2}} doctor, {{3}} clinic, {{4}} date and time
 * e.g. "Hello {{1}}, your appointment with Dr. {{2}} at {{3}} has been
 * successfully confirmed for {{4}}. Please arrive 10 minutes early and carry
 * any previous medical reports. Thank you."
 */
@Injectable()
export class WhatsappService implements OnModuleInit {
  private readonly logger = new Logger(WhatsappService.name);

  private get enabled() {
    return process.env.WHATSAPP_ENABLED === 'true';
  }

  onModuleInit() {
    this.logger.log(
      this.enabled
        ? 'WhatsApp notifications are ENABLED'
        : 'WhatsApp notifications are DISABLED (set WHATSAPP_ENABLED=true and restart)',
    );
  }

  static normalizePhone(phone: string, countryCode: string): string | null {
    const digits = String(phone ?? '').replace(/\D/g, '');
    if (digits.length === 10) return `${countryCode}${digits}`;
    if (digits.length === 11 && digits.startsWith('0')) {
      return `${countryCode}${digits.slice(1)}`;
    }
    if (digits.length === 12 && digits.startsWith(countryCode)) return digits;
    return null;
  }

  static formatDate(date: Date): string {
    // Appointment dates are stored as UTC midnight of the chosen calendar day.
    return new Date(date).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  static formatTime(time: string): string {
    const [hours, minutes] = time.split(':').map(Number);
    const suffix = hours >= 12 ? 'PM' : 'AM';
    return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
  }

  async sendAppointmentConfirmation(message: AppointmentMessage) {
    if (!this.enabled) {
      this.logger.warn('Skipping WhatsApp message: WHATSAPP_ENABLED is not true');
      return;
    }

    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
    if (!phoneNumberId || !accessToken || !templateName) {
      this.logger.error(
        'WhatsApp is enabled but WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN or WHATSAPP_TEMPLATE_NAME is missing',
      );
      return;
    }

    const to = WhatsappService.normalizePhone(
      message.phone,
      process.env.WHATSAPP_DEFAULT_COUNTRY_CODE ?? '91',
    );
    if (!to) {
      this.logger.warn('Skipping WhatsApp message: invalid patient phone');
      return;
    }

    const doctor = message.doctorName.replace(/^dr\.?\s*/i, '').trim();
    const parameters = [
      message.patientName,
      doctor,
      message.clinicName,
      `${WhatsappService.formatDate(message.date)} at ${WhatsappService.formatTime(message.timeFrom)}`,
    ].map((text) => ({ type: 'text', text: text || '-' }));
    // Meta's built-in "hello_world" template has no variables; set
    // WHATSAPP_TEMPLATE_HAS_VARIABLES=false to test delivery with it.
    const hasVariables = process.env.WHATSAPP_TEMPLATE_HAS_VARIABLES !== 'false';

    const version = process.env.WHATSAPP_API_VERSION ?? 'v21.0';
    const response = await fetch(
      `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: templateName,
            language: {
              code: process.env.WHATSAPP_TEMPLATE_LANGUAGE ?? 'en',
            },
            components: hasVariables ? [{ type: 'body', parameters }] : [],
          },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );

    const body = (await response.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };

    if (!response.ok) {
      this.logger.error(
        `WhatsApp send failed (${response.status}, code ${body.error?.code}): ${body.error?.message}`,
      );
      return;
    }
    this.logger.log(`WhatsApp message queued — id: ${body.messages?.[0]?.id}`);
  }
}
