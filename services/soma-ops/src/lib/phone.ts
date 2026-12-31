import { AppError } from "./errors.js";

export function normalizePhone(input: string): string {
  const compact = input.trim().replace(/[\s()-]/g, "");
  let normalized = compact;

  if (/^1\d{10}$/.test(compact)) {
    normalized = `+86${compact}`;
  } else if (/^86\d{11}$/.test(compact)) {
    normalized = `+${compact}`;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new AppError(400, "invalid_phone", "Phone must be an E.164 number or a mainland China mobile number.");
  }
  return normalized;
}

export function maskPhone(phone: string): string {
  if (phone.length <= 7) return phone;
  return `${phone.slice(0, 4)}***${phone.slice(-4)}`;
}
