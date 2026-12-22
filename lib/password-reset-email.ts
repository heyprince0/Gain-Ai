// The password reset email sent through Resend. Plain inline styles and a
// table layout, so it looks right in Gmail, Outlook and phone mail apps.

const BRAND_GREEN = '#16a34a'

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function passwordResetEmail({ resetUrl, email, siteUrl }: { resetUrl: string; email: string; siteUrl: string }) {
  const safeUrl = escapeHtml(resetUrl)
  const safeEmail = escapeHtml(email)
  const logoUrl = escapeHtml(`${siteUrl}/logo-192.png`)

  const subject = 'Reset your GainAI password'

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#16181d;">
<div style="display:none;max-height:0;overflow:hidden;">Use this link to choose a new password for your GainAI account.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;padding:32px 16px;">
  <tr>
    <td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#ffffff;border-radius:16px;padding:32px;">
        <tr>
          <td align="center" style="padding-bottom:24px;">
            <img src="${logoUrl}" width="48" height="48" alt="GainAI" style="display:block;border:0;">
          </td>
        </tr>
        <tr>
          <td style="font-size:22px;font-weight:700;text-align:center;padding-bottom:12px;">Reset your password</td>
        </tr>
        <tr>
          <td style="font-size:15px;line-height:24px;color:#4b5563;text-align:center;padding-bottom:28px;">
            We got a request to reset the password for <strong style="color:#16181d;">${safeEmail}</strong>. Tap the button below to choose a new one.
          </td>
        </tr>
        <tr>
          <td align="center" style="padding-bottom:28px;">
            <a href="${safeUrl}" style="display:inline-block;background-color:${BRAND_GREEN};color:#ffffff;font-size:16px;font-weight:600;text-decoration:none;padding:14px 28px;border-radius:10px;">Reset password</a>
          </td>
        </tr>
        <tr>
          <td style="font-size:13px;line-height:20px;color:#6b7280;text-align:center;padding-bottom:8px;">
            This link expires in 1 hour and works only once.
          </td>
        </tr>
        <tr>
          <td style="font-size:13px;line-height:20px;color:#6b7280;text-align:center;padding-bottom:24px;">
            If you didn't ask for this, you can ignore this email. Your password stays the same.
          </td>
        </tr>
        <tr>
          <td style="font-size:12px;line-height:18px;color:#9ca3af;text-align:center;border-top:1px solid #e5e7eb;padding-top:20px;word-break:break-all;">
            Button not working? Copy this link into your browser:<br>
            <a href="${safeUrl}" style="color:${BRAND_GREEN};">${safeUrl}</a>
          </td>
        </tr>
      </table>
      <p style="font-size:12px;color:#9ca3af;margin:20px 0 0;">GainAI · Personal Fitness</p>
    </td>
  </tr>
</table>
</body>
</html>`

  const text = [
    'Reset your GainAI password',
    '',
    `We got a request to reset the password for ${email}.`,
    'Open this link to choose a new password:',
    '',
    resetUrl,
    '',
    'This link expires in 1 hour and works only once.',
    "If you didn't ask for this, you can ignore this email. Your password stays the same.",
  ].join('\n')

  return { subject, html, text }
}
