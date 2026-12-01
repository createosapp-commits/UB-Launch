/**
 * client-side input validation, sanitization, and security proxies.
 * Aligns with OWASP guidelines to prevent XSS, Injection, and input spoofing.
 */

// Escape HTML characters to eliminate script tag executions (XSS defense)
export function sanitizeClientString(str: string): string {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;")
    .replace(/\//g, "&#x2F;");
}

// Strict email format checker with maximum safe size evaluation to mitigate ReDoS
export function validateClientEmail(email: string): boolean {
  if (!email || email.length > 128) return false;
  const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return regex.test(email);
}

// Phone validator enforcing basic dialing format rules and blocking excessive size
export function validateClientPhone(phone: string): boolean {
  if (!phone || phone.length < 7 || phone.length > 20) return false;
  const regex = /^\+?[0-9\s.\-()]{7,20}$/;
  return regex.test(phone);
}

// Hourly wage range schema validator
export function validateClientPrice(price: string): number | null {
  const val = parseFloat(price);
  if (isNaN(val) || val <= 0 || val > 2000) {
    return null;
  }
  return val;
}

// Reports a frontend security event or client exception to the audit logger
export async function reportSecurityEvent(module: string, errorText: string): Promise<void> {
  try {
    await fetch("/api/security/log-exception", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ module, errorText })
    });
  } catch (err) {
    // Fail silently in client, but do not crash user experience
    console.warn("Could not submit audit report to server log channels:", err);
  }
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// Hash password client-side with a random salt before persisting to localStorage
export async function hashPasswordClient(password: string): Promise<string> {
  const randomBytes = new Uint8Array(12);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < randomBytes.length; i++) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const salt = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const hash = await sha256Hex(`${salt}:${password}`);
  return `sha256$${salt}$${hash}`;
}

// Verify password against hashed or legacy stored format
export async function verifyPasswordClient(password: string, stored?: string | null): Promise<boolean> {
  if (!stored || !password) return false;
  if (stored.startsWith("sha256$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHash] = parts;
    const actualHash = await sha256Hex(`${salt}:${password}`);
    return actualHash === expectedHash;
  }
  return stored === password;
}

// Luhn check for card numbers (13-19 digits)
export function isValidLuhnCard(rawCardNumber: string): boolean {
  const digits = rawCardNumber.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = parseInt(digits[i], 10);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

// Validate MM/YY expiry date and ensure card has not expired
export function isValidCardExpiry(expiry: string): boolean {
  const match = expiry.trim().match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!match) return false;
  const month = parseInt(match[1], 10);
  const year = 2000 + parseInt(match[2], 10);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

// Validate 3-4 digit CVC/CVV code
export function isValidCardCvc(cvc: string): boolean {
  return /^\d{3,4}$/.test(cvc.trim());
}
