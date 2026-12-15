import nodemailer from 'nodemailer';
import { prisma } from './prisma.js';

// The one place that decides how the app sends email.
//
// Settings come from the EmailConfig row in the admin panel. GMAIL_USER and
// GMAIL_PASS env vars are used only if that row is missing or incomplete.
//
// Safety switches for testing:
//   EMAIL_TRANSPORT=json    build every message but never send it (logged instead)
//   EMAIL_REDIRECT_TO=addr  deliver every message to this one address only
// Outside NODE_ENV=production a real send needs one of the two, so local runs
// can never email members.

const isStubbed = () => process.env.EMAIL_TRANSPORT === 'json';

if (process.env.EMAIL_REDIRECT_TO) {
  console.warn(`[mail] EMAIL_REDIRECT_TO is set: every outgoing email goes ONLY to ${process.env.EMAIL_REDIRECT_TO}.`);
}
if (process.env.EMAIL_TRANSPORT === 'json') {
  console.warn('[mail] EMAIL_TRANSPORT=json: emails are built but never sent.');
}

function resolveSettings(config) {
  if (config && config.emailAddress && config.appPassword) {
    const port = Number(config.smtpPort) || 465;
    return {
      from: config.emailAddress,
      transport: {
        host: config.smtpHost || 'smtp.gmail.com',
        port,
        secure: port === 465,
        auth: { user: config.emailAddress, pass: config.appPassword },
      },
    };
  }
  if (process.env.GMAIL_USER && process.env.GMAIL_PASS) {
    return {
      from: process.env.GMAIL_USER,
      transport: {
        service: 'gmail',
        auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_PASS },
      },
    };
  }
  return null;
}

/**
 * Returns { from, send(message) }, or null when email is not configured.
 * Pass `configOverride` to test specific settings (the "Send Test Email" action).
 */
export async function getMailer(configOverride) {
  const config = configOverride || (await prisma.emailConfig.findFirst());
  const settings = resolveSettings(config);
  if (!settings) return null;

  const transporter = nodemailer.createTransport(
    isStubbed() ? { jsonTransport: true } : settings.transport
  );

  return {
    from: settings.from,
    async send(message) {
      let msg = message;
      const redirectTo = process.env.EMAIL_REDIRECT_TO;
      if (!isStubbed() && !redirectTo && process.env.NODE_ENV !== 'production') {
        throw new Error('Refusing to send real email outside production without EMAIL_REDIRECT_TO (or use EMAIL_TRANSPORT=json).');
      }
      if (redirectTo) {
        // Testing guard: nothing may reach anyone except this one address.
        msg = {
          ...message,
          to: redirectTo,
          cc: undefined,
          bcc: undefined,
          envelope: { from: settingsFrom(message), to: [redirectTo] },
          subject: `[TEST, was to: ${[].concat(message.to || []).join(', ')}] ${message.subject}`,
        };
      }
      const info = await transporter.sendMail(msg);
      if (isStubbed()) {
        const rcpt = (info.envelope && info.envelope.to) || [];
        console.log(`[mail:stub] NOT sent. envelope-to=${rcpt.join(', ')} subject="${msg.subject}"`);
      }
      return info;
    },
  };
}

const settingsFrom = (message) => (typeof message.from === 'object' ? message.from.address : undefined);

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
