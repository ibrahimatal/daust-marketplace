const nodemailer = require("nodemailer");
const config = require("./config");

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!config.smtpConfigured) return null;
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
  });
  return transporter;
}

async function sendVerificationEmail({ to, fullName, token }) {
  const verifyUrl = `${config.appUrl}/#/verify?token=${encodeURIComponent(token)}`;
  const subject = "Verify your DAUST Marketplace account";
  const text =
`Hello ${fullName},

Welcome to DAUST Marketplace.

Please verify your email address by opening this link:
${verifyUrl}

This link expires in 24 hours.

If you did not create this account, you can ignore this message.
`;
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1B2A3A;max-width:560px">
      <h2 style="margin-bottom:8px;color:#0E2A47;">DAUST Marketplace</h2>
      <p>Hello ${escapeHtml(fullName)},</p>
      <p>Welcome to DAUST Marketplace. Please verify your email address to activate your account.</p>
      <p style="margin:24px 0">
        <a href="${verifyUrl}" style="background:#103A5E;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block;font-weight:600">Verify my email</a>
      </p>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break:break-all"><a href="${verifyUrl}">${verifyUrl}</a></p>
      <p style="color:#6B7A8C;font-size:13px">This link expires in 24 hours. If you did not create this account, you can ignore this message.</p>
    </div>`;

  const tx = getTransporter();
  if (!tx) {
    console.log("============================================================");
    console.log("[MAIL] SMTP not configured. Verification link for:", to);
    console.log(verifyUrl);
    console.log("============================================================");
    return { sent: false, logged: true, verifyUrl };
  }

  await tx.sendMail({
    from: config.smtp.from,
    to,
    subject,
    text,
    html,
  });
  return { sent: true, logged: false, verifyUrl };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

module.exports = { sendVerificationEmail };
