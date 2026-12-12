import { WhatsappService } from './whatsapp.service';

describe('WhatsappService', () => {
  const env = { ...process.env };
  const message = {
    phone: '98765 43210',
    patientName: 'Ravi',
    doctorName: 'Dr. Mehta',
    clinicName: 'MKP Clinic',
    date: new Date('2026-12-08T00:00:00.000Z'),
    timeFrom: '14:05',
  };
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    process.env.WHATSAPP_ENABLED = 'true';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '123';
    process.env.WHATSAPP_ACCESS_TOKEN = 'token';
    process.env.WHATSAPP_TEMPLATE_NAME = 'appointment_confirmation';
    fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ messages: [{ id: 'wamid.1' }] }),
    } as Response);
  });

  afterEach(() => {
    process.env = { ...env };
    jest.restoreAllMocks();
  });

  it('posts the template with the four variables to the patient number', async () => {
    await new WhatsappService().sendAppointmentConfirmation(message);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/123/messages');
    const body = JSON.parse(init.body);
    expect(body.to).toBe('919876543210');
    expect(body.template.name).toBe('appointment_confirmation');
    expect(
      body.template.components[0].parameters.map((p: { text: string }) => p.text),
    ).toEqual(['Ravi', 'Mehta', 'MKP Clinic', '8 Dec 2026 at 2:05 PM']);
  });

  it('does nothing when disabled or the phone is invalid', async () => {
    process.env.WHATSAPP_ENABLED = 'false';
    await new WhatsappService().sendAppointmentConfirmation(message);
    process.env.WHATSAPP_ENABLED = 'true';
    await new WhatsappService().sendAppointmentConfirmation({
      ...message,
      phone: '12345',
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not throw when the API rejects the request', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.resolve({ error: { message: 'bad', code: 100 } }),
    } as Response);

    await expect(
      new WhatsappService().sendAppointmentConfirmation(message),
    ).resolves.toBeUndefined();
  });
});
