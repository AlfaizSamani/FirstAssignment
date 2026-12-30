// Money helpers. Amounts are integer paise everywhere; floats are never used for money.

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatPaise(paise: number): string {
  // Division is for display only.
  return inr.format(paise / 100);
}

/**
 * Parses a rupee amount typed by a person ("1,299", "1299.5", "₹ 1299.50") into integer
 * paise using string arithmetic. Returns null when the text is not a valid amount.
 */
export function rupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const rupees = Number.parseInt(match[1] ?? "", 10);
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const paise = rupees * 100 + (fraction ? Number.parseInt(fraction, 10) : 0);
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Integer paise → plain rupee text for form fields ("1299.50", "1299"). */
export function paiseToRupeeInput(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, "0")}`;
}
