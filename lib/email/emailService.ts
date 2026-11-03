import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { getAppUrl } from '@/lib/config/environment';

/**
 * Generate a secure random verification token
 */
export function generateVerificationToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Calculate token expiration time (24 hours from now)
 */
export function getTokenExpirationTime(): Date {
  const expirationTime = new Date();
  expirationTime.setHours(expirationTime.getHours() + 24);
  return expirationTime;
}

/**
 * Send verification email using Resend service
 */
export async function sendVerificationEmail(
  email: string,
  firstName: string,
  verificationToken: string
) {
  const appUrl = getAppUrl();
  const verificationUrl = `${appUrl}/verify-email?token=${verificationToken}`;

  // Check if Resend API key is available
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY not set. Email verification not configured.');
    console.log('Verification URL:', verificationUrl);
    return { success: true, message: 'Email service not configured. Check server logs for verification link.' };
  }

  try {
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: fromEmail, // Use verified email from environment
        to: email,
        subject: 'Verify Your Email Address',
        html: generateVerificationEmailHTML(firstName, verificationUrl),
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Failed to send email: ${error.message}`);
    }

    return { success: true, message: 'Verification email sent successfully' };
  } catch (error) {
    console.error('Error sending verification email:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to send verification email',
    };
  }
}

/**
 * Generate HTML for verification email
 */
function generateVerificationEmailHTML(firstName: string, verificationUrl: string): string {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif;
            background-color: #f4f4f4;
            margin: 0;
            padding: 20px;
          }
          .container {
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
          }
          .header {
            background-color: #0f172a;
            color: #ffffff;
            padding: 40px 20px;
            text-align: center;
          }
          .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
          }
          .content {
            padding: 40px 20px;
          }
          .greeting {
            font-size: 16px;
            color: #333;
            margin-bottom: 20px;
          }
          .message {
            font-size: 14px;
            color: #666;
            margin-bottom: 30px;
            line-height: 1.6;
          }
          .button {
            display: inline-block;
            background-color: #2563eb;
            color: #ffffff;
            padding: 12px 30px;
            text-decoration: none;
            border-radius: 6px;
            font-weight: 600;
            margin: 20px 0;
          }
          .button:hover {
            background-color: #1d4ed8;
          }
          .footer {
            background-color: #f9fafb;
            border-top: 1px solid #e5e7eb;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
          }
          .link-text {
            font-size: 12px;
            color: #999;
            word-break: break-all;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Verify Your Email</h1>
          </div>
          <div class="content">
            <div class="greeting">Hi ${firstName},</div>
            <div class="message">
              Thank you for creating an account! To get started, please verify your email address by clicking the button below:
            </div>
            <a href="${verificationUrl}" class="button">Verify Email Address</a>
            <div class="message">
              If the button doesn't work, please copy and paste this link in your browser:
            </div>
            <div class="link-text">${verificationUrl}</div>
            <div class="message" style="margin-top: 30px; font-size: 12px; color: #999;">
              This link will expire in 24 hours. If you didn't create this account, please ignore this email.
            </div>
          </div>
          <div class="footer">
            <p>© 2026 Barangay Attendance System. All rights reserved.</p>
          </div>
        </div>
      </body>
    </html>
  `;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type SendResult = { success: boolean; delivered: boolean; message: string };

function isSmtpConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

/**
 * Send the 6-digit verification code.
 * Provider order: Resend first when configured, with SMTP as a fallback.
 * `delivered` is true ONLY when the provider accepted the message.
 */
export async function sendVerificationCodeEmail(
  email: string,
  firstName: string,
  code: string,
  ttlMinutes: number
): Promise<SendResult> {
  const subject = `Your BAMMS verification code: ${code}`;
  const html = generateVerificationCodeEmailHTML(firstName, code, ttlMinutes);
  const text =
    `Your BAMMS verification code is ${code}.\n` +
    `It is valid for ${ttlMinutes} minutes. Never share this code with anyone.\n` +
    `If you didn't create a BAMMS account, ignore this email.`;

  return sendWithConfiguredProvider(email, subject, html, text);
}

/** Email a newly approved registrant using the same configured provider as verification codes. */
export async function sendRegistrationApprovalEmail(
  email: string,
  firstName: string
): Promise<SendResult> {
  const name = firstName || 'there';
  const loginUrl = `${getAppUrl()}/login`;
  const subject = 'Your BAMMS account has been approved';
  const text =
    `Hi ${name}, your BAMMS account has been approved by the Super Admin. You can now sign in: ${loginUrl}`;
  const html = `
    <!DOCTYPE html>
    <html>
      <body style="margin:0;padding:24px;background:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
        <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;">
          <div style="background:#1A4480;color:#ffffff;padding:28px 24px;text-align:center;">
            <h1 style="margin:0;font-size:22px;letter-spacing:1px;">BAMMS</h1>
            <p style="margin:6px 0 0;font-size:13px;">Barangay Management &amp; Monitoring System</p>
          </div>
          <div style="padding:32px 28px;color:#333333;">
            <p style="margin:0 0 12px;font-size:16px;">Hi ${escapeHtml(name)},</p>
            <p style="font-size:14px;line-height:1.6;color:#555555;">
              Your BAMMS account has been approved by the Super Admin. You can now sign in and access the staff dashboard.
            </p>
            <p style="text-align:center;margin:28px 0;">
              <a href="${escapeHtml(loginUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;">Sign in to BAMMS</a>
            </p>
            <p style="font-size:12px;line-height:1.6;color:#777777;">
              If you did not register for this account, please contact your barangay administrator.
            </p>
          </div>
          <div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:16px;text-align:center;font-size:12px;color:#999999;">
            © 2026 BAMMS. All rights reserved.
          </div>
        </div>
      </body>
    </html>
  `;

  return sendWithConfiguredProvider(email, subject, html, text);
}

async function sendWithConfiguredProvider(
  email: string,
  subject: string,
  html: string,
  text: string
): Promise<SendResult> {
  if (process.env.RESEND_API_KEY) {
    const resendResult = await sendViaResend(email, subject, html, text);
    if (resendResult.delivered || !isSmtpConfigured()) return resendResult;

    console.warn('Resend delivery failed; trying configured SMTP fallback.');
    return sendViaSmtp(email, subject, html, text);
  }
  if (isSmtpConfigured()) return sendViaSmtp(email, subject, html, text);
  return {
    success: false,
    delivered: false,
    message: 'No email provider configured (set SMTP_* or RESEND_API_KEY).',
  };
}

async function sendViaSmtp(
  to: string,
  subject: string,
  html: string,
  text: string
): Promise<SendResult> {
  try {
    const user = process.env.SMTP_USER as string;
    const port = Number(process.env.SMTP_PORT || 465);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user,
        // Gmail shows app passwords as "abcd efgh ijkl mnop" - spaces are not part of it
        pass: (process.env.SMTP_PASS as string).replace(/\s+/g, ''),
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || `BAMMS <${user}>`,
      to,
      subject,
      text,
      html,
    });

    return { success: true, delivered: true, message: 'Verification code sent' };
  } catch (error) {
    console.error('SMTP send error:', error);
    return {
      success: false,
      delivered: false,
      message: error instanceof Error ? error.message : 'Failed to send via SMTP',
    };
  }
}

async function sendViaResend(to: string, subject: string, html: string, text?: string): Promise<SendResult> {
  try {
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({ from: fromEmail, to, subject, html, ...(text ? { text } : {}) }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error?.message || `Resend responded with status ${response.status}`);
    }

    return { success: true, delivered: true, message: 'Verification code sent' };
  } catch (error) {
    console.error('Resend send error:', error);
    return {
      success: false,
      delivered: false,
      message: error instanceof Error ? error.message : 'Failed to send via Resend',
    };
  }
}

function generateVerificationCodeEmailHTML(
  firstName: string,
  code: string,
  ttlMinutes: number
): string {
  const name = escapeHtml(firstName || 'there');
  return `
    <!DOCTYPE html>
    <html>
      <body style="margin:0;padding:24px;background:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
        <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 6px rgba(0,0,0,0.08);">
          <div style="background:#1A4480;color:#ffffff;padding:28px 24px;text-align:center;">
            <h1 style="margin:0;font-size:22px;letter-spacing:1px;">BAMMS</h1>
            <p style="margin:6px 0 0;font-size:13px;opacity:0.85;">Barangay Management &amp; Monitoring System</p>
          </div>
          <div style="padding:32px 28px;color:#333333;">
            <p style="margin:0 0 12px;font-size:16px;">Hi ${name},</p>
            <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#555555;">
              Use this one-time code to verify your email address:
            </p>
            <div style="text-align:center;margin:24px 0;">
              <span style="display:inline-block;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:10px;padding:16px 28px;font-size:34px;font-weight:700;letter-spacing:10px;color:#0f172a;">${code}</span>
            </div>
            <p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#555555;">
              This code is valid for <strong>${ttlMinutes} minutes</strong>. Enter it on the verification screen to finish creating your account.
            </p>
            <p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#999999;">
              Never share this code with anyone. If you didn't create a BAMMS account, you can safely ignore this email.
            </p>
          </div>
          <div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:16px;text-align:center;font-size:12px;color:#999999;">
            © 2026 BAMMS. All rights reserved.
          </div>
        </div>
      </body>
    </html>
  `;
}