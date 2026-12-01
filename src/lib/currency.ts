export const DEFAULT_PROVIDER_LOGO_URL =
  "https://lh3.googleusercontent.com/d/1n1ZeKIMw-hAv5Fp_PhqPFt4begFn3kTH";

/**
 * Formats a numeric amount into South African Rand (ZAR), e.g. R150.00.
 */
export function formatZar(
  amount: number | string | null | undefined,
  decimals = 2
): string {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  const absFormatted = Math.abs(safe).toFixed(decimals);
  return safe < 0 ? `-R${absFormatted}` : `R${absFormatted}`;
}
