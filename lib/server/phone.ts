/** Normalises a phone number to E.164, assuming Nigeria for local formats. */
export function normalisePhone(raw: string): string | null {
  const international = /^\s*(\+|00)/.test(raw);
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (!international && /^0\d{10}$/.test(digits)) digits = `234${digits.slice(1)}`;
  else if (!international && /^[789]\d{9}$/.test(digits)) digits = `234${digits}`;
  if (digits.startsWith("2340")) digits = `234${digits.slice(4)}`;
  if (digits.startsWith("234")) return /^234[789]\d{9}$/.test(digits) ? `+${digits}` : null;
  return international && /^\d{8,15}$/.test(digits) ? `+${digits}` : null;
}

/** The model must not be able to invent a number: it has to appear in something the customer sent. */
export function customerGavePhone(phone: string, customerTexts: string[]): boolean {
  const tail = phone.replace(/\D/g, "").slice(-9);
  return customerTexts.some((text) => text.replace(/\D/g, "").includes(tail));
}
