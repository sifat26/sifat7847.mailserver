export const EMAIL_TEMPLATES = {
  welcome: { title: 'A warm welcome', description: 'A clear introduction to something new.', heading: 'Welcome aboard.', body: 'Your next chapter starts here. Your workspace is ready, and we are glad to have you with us.', action: 'Explore your workspace' },
  newsletter: { title: 'The weekly edit', description: 'Thoughtful updates, without the noise.', heading: 'A few things worth sharing.', body: 'Here is what is new this week. Add your latest articles, project updates, and the ideas your readers will want to keep.', action: 'Read the latest' },
  invoice: { title: 'Payment confirmation', description: 'A simple, professional receipt.', heading: 'Thank you for your payment.', body: 'Your payment has been received. Add your invoice number, amount, and billing details here for your records.', action: 'View your invoice' },
  verification: { title: 'Account verification', description: 'Help your reader take the next step.', heading: 'One more step.', body: 'Confirm your email address to finish setting up your account. If you did not request this, you can ignore this message.', action: 'Verify email address' },
};

export function emailTemplate(key: keyof typeof EMAIL_TEMPLATES): string {
  const template = EMAIL_TEMPLATES[key];
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${template.title}</title></head><body style="margin:0;padding:40px 16px;background:#f6f5f1;font-family:Arial,sans-serif;color:#18181b"><table role="presentation" style="max-width:560px;width:100%;margin:auto;background:#ffffff;border:1px solid #e6e4dd;border-radius:16px"><tr><td style="padding:40px"><p style="font-size:13px;font-weight:700;letter-spacing:2px;color:#059669">YOUR STUDIO</p><h1 style="font-size:30px;line-height:1.2;margin:32px 0 20px">${template.heading}</h1><p style="font-size:16px;line-height:1.8;color:#52525b">${template.body}</p><p style="margin:32px 0"><a href="https://example.com" style="display:inline-block;padding:14px 24px;border-radius:8px;background:#059669;color:#ffffff;text-decoration:none;font-weight:600">${template.action}</a></p><hr style="border:0;border-top:1px solid #e6e4dd;margin:36px 0 20px"><p style="font-size:12px;color:#71717a">Your organization<br>Replace with your address and contact details.</p></td></tr></table></body></html>`;
}

export const EMAIL_SNIPPETS = {
  Button: '<p style="text-align:center;margin:24px 0"><a href="https://example.com" style="display:inline-block;padding:14px 24px;background:#059669;color:#ffffff;border-radius:8px;text-decoration:none">Call to action</a></p>',
  Columns: '<table role="presentation" style="width:100%"><tr><td style="width:50%;padding:16px;vertical-align:top">First column</td><td style="width:50%;padding:16px;vertical-align:top">Second column</td></tr></table>',
  Divider: '<hr style="border:0;border-top:1px solid #e6e4dd;margin:24px 0">',
  Footer: '<footer style="text-align:center;padding:24px;font-size:12px;color:#71717a"><p>Your organization</p><a href="https://example.com">Website</a> &middot; <a href="https://example.com/unsubscribe">Unsubscribe</a></footer>',
};

export const DEFAULT_EMAIL = emailTemplate('welcome');
