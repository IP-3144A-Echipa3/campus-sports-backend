const nodemailer = require('nodemailer');

const DEFAULT_CANCEL_URL = process.env.FRONTEND_URL
  ? `${process.env.FRONTEND_URL.replace(/\/$/, '')}/rezervari`
  : 'http://localhost:5173/rezervari';

let cachedTransporter = null;

function isSmtpConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!isSmtpConfigured()) {
    return null;
  }
  if (!cachedTransporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return cachedTransporter;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmailHtml({
  badgeText,
  badgeColor,
  title,
  greetingName,
  intro,
  facilityName,
  date,
  startTime,
  endTime,
  actionLabel,
  actionUrl,
  footerNote,
}) {
  const safeName = escapeHtml(greetingName || 'Utilizator');
  const safeFacility = escapeHtml(facilityName);
  const safeDate = escapeHtml(date);
  const safeInterval = `${escapeHtml(startTime)} – ${escapeHtml(endTime)}`;
  const safeUrl = escapeHtml(actionUrl || DEFAULT_CANCEL_URL);

  return `
    <div style="font-family: Inter, Arial, sans-serif; background: #f4f6f9; padding: 28px 16px; color: #0f172a;">
      <div style="max-width: 540px; margin: 0 auto; background: #ffffff; border: 1px solid #e6eaf0; border-radius: 14px; padding: 28px;">
        <div style="display: inline-block; padding: 4px 12px; border-radius: 999px; background: ${badgeColor.bg}; color: ${badgeColor.fg}; font-size: 12px; font-weight: 600; margin-bottom: 14px;">
          ${escapeHtml(badgeText)}
        </div>
        <h1 style="margin: 0 0 12px; font-size: 20px; font-weight: 600; color: #0f172a;">
          ${escapeHtml(title)}
        </h1>
        <p style="margin: 0 0 18px; font-size: 14px; line-height: 21px; color: #334155;">
          Salut, <strong>${safeName}</strong>!<br/>
          ${escapeHtml(intro)}
        </p>

        <table style="width: 100%; border-collapse: collapse; margin: 18px 0; background: #f8fafc; border-radius: 10px; overflow: hidden;">
          <tr>
            <td style="padding: 10px 14px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Teren sportiv</td>
            <td style="padding: 10px 14px; font-size: 13px; font-weight: 600; color: #0f172a; text-align: right; border-bottom: 1px solid #e2e8f0;">${safeFacility}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Data rezervării</td>
            <td style="padding: 10px 14px; font-size: 13px; font-weight: 600; color: #0f172a; text-align: right; border-bottom: 1px solid #e2e8f0;">${safeDate}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; font-size: 13px; color: #64748b;">Interval orar</td>
            <td style="padding: 10px 14px; font-size: 13px; font-weight: 600; color: #0f172a; text-align: right;">${safeInterval}</td>
          </tr>
        </table>

        <div style="margin: 22px 0 14px; text-align: center;">
          <a href="${safeUrl}" style="display: inline-block; padding: 11px 22px; background: #2563eb; color: #ffffff; text-decoration: none; border-radius: 10px; font-size: 14px; font-weight: 600;">
            ${escapeHtml(actionLabel)}
          </a>
        </div>

        <p style="margin: 16px 0 0; font-size: 12px; line-height: 18px; color: #64748b; text-align: center;">
          ${escapeHtml(footerNote)}<br/>
          <a href="${safeUrl}" style="color: #2563eb; word-break: break-all;">${safeUrl}</a>
        </p>
      </div>
    </div>
  `;
}

async function dispatchEmail({ to, subject, html }) {
  if (!to) {
    return { skipped: true, reason: 'missing_recipient' };
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'Campus Sports Booking <noreply@campussports.local>';
  const transporter = getTransporter();

  if (!transporter) {
    console.log('[Email Preview - SMTP neconfigurat]', {
      from,
      to,
      subject,
      previewLength: html.length,
    });
    return { mocked: true, to, subject };
  }

  try {
    const info = await transporter.sendMail({
      from,
      to,
      subject,
      html,
    });
    return { sent: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending email via SMTP:', error.message);
    return { sent: false, error: error.message };
  }
}

async function sendBookingConfirmationEmail({
  to,
  userName,
  facilityName,
  date,
  startTime,
  endTime,
  cancelUrl = DEFAULT_CANCEL_URL,
}) {
  const subject = `Confirmare rezervare — ${facilityName} (${date}, ${startTime}–${endTime})`;
  const html = buildEmailHtml({
    badgeText: 'Rezervare confirmată',
    badgeColor: { bg: '#e7f8ef', fg: '#15803d' },
    title: 'Rezervarea ta a fost confirmată',
    greetingName: userName,
    intro: 'Intervalul orar solicitat a fost rezervat cu succes în Campus Sports Booking.',
    facilityName,
    date,
    startTime,
    endTime,
    actionLabel: 'Gestionează sau anulează rezervarea',
    actionUrl: cancelUrl,
    footerNote: 'Poți vizualiza sau anula oricând rezervarea accesând:',
  });
  return dispatchEmail({ to, subject, html });
}

async function sendBookingCancellationEmail({
  to,
  userName,
  facilityName,
  date,
  startTime,
  endTime,
  cancelUrl = DEFAULT_CANCEL_URL,
}) {
  const subject = `Rezervare anulată — ${facilityName} (${date}, ${startTime}–${endTime})`;
  const html = buildEmailHtml({
    badgeText: 'Rezervare anulată',
    badgeColor: { bg: '#feecec', fg: '#b91c1c' },
    title: 'Rezervarea ta a fost anulată',
    greetingName: userName,
    intro: 'Îți confirmăm că rezervarea de mai jos a fost anulată în sistem.',
    facilityName,
    date,
    startTime,
    endTime,
    actionLabel: 'Vezi rezervările tale',
    actionUrl: cancelUrl,
    footerNote: 'Poți face o nouă rezervare sau verifica istoricul la:',
  });
  return dispatchEmail({ to, subject, html });
}

async function sendWaitlistPromotionEmail({
  to,
  userName,
  facilityName,
  date,
  startTime,
  endTime,
  cancelUrl = DEFAULT_CANCEL_URL,
}) {
  const subject = `Loc eliberat! Rezervare confirmată — ${facilityName} (${date}, ${startTime}–${endTime})`;
  const html = buildEmailHtml({
    badgeText: 'Promovat din lista de așteptare',
    badgeColor: { bg: '#fef3c7', fg: '#b45309' },
    title: 'Ai fost promovat automat din lista de așteptare!',
    greetingName: userName,
    intro: 'S-a eliberat un loc pentru intervalul solicitat, iar rezervarea ta a fost confirmată automat.',
    facilityName,
    date,
    startTime,
    endTime,
    actionLabel: 'Gestionează sau anulează rezervarea',
    actionUrl: cancelUrl,
    footerNote: 'Dacă nu mai poți ajunge, te rugăm să anulezi rezervarea aici:',
  });
  return dispatchEmail({ to, subject, html });
}

module.exports = {
  sendBookingConfirmationEmail,
  sendBookingCancellationEmail,
  sendWaitlistPromotionEmail,
};
