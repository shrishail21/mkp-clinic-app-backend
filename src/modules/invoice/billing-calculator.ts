export type LineKind = 'service' | 'goods';

export interface LineInput {
  kind: LineKind;
  quantity: number;
  /** Unit price; medicine prices may include tax. */
  rate: number;
  discountPercent?: number;
  /** GST rate in percent taken from the item master (0 = exempt). */
  taxRate: number;
  taxInclusive?: boolean;
}

export interface CalculatedLine extends LineInput {
  discountPercent: number;
  gross: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  lineTotal: number;
}

export interface TaxBreakupRow {
  kind: LineKind;
  taxRate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  tax: number;
}

export interface BillTotals {
  subtotal: number;
  discountTotal: number;
  servicesTaxable: number;
  servicesTax: number;
  goodsTaxable: number;
  goodsTax: number;
  taxTotal: number;
  taxBreakup: TaxBreakupRow[];
  roundOff: number;
  grandTotal: number;
  discountPercent: number;
}

export const round2 = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/** Prices every line, then rolls up services and goods separately. */
export function calculateBill(lines: LineInput[]): {
  lines: CalculatedLine[];
  totals: BillTotals;
} {
  const calculated = lines.map((line): CalculatedLine => {
    const discountPercent = Math.min(Math.max(line.discountPercent ?? 0, 0), 100);
    const gross = round2(line.quantity * line.rate);
    const discountAmount = round2((gross * discountPercent) / 100);
    const discountedGross = round2(gross - discountAmount);
    const taxableAmount = line.taxInclusive
      ? round2(discountedGross / (1 + line.taxRate / 100))
      : discountedGross;
    const taxAmount = line.taxInclusive
      ? round2(discountedGross - taxableAmount)
      : round2((taxableAmount * line.taxRate) / 100);
    const cgst = round2(taxAmount / 2);
    return {
      ...line,
      discountPercent,
      gross,
      discountAmount,
      taxableAmount,
      taxAmount,
      cgst,
      sgst: round2(taxAmount - cgst),
      lineTotal: line.taxInclusive
        ? discountedGross
        : round2(taxableAmount + taxAmount),
    };
  });

  const sum = (pick: (line: CalculatedLine) => number, kind?: LineKind) =>
    round2(
      calculated
        .filter((line) => !kind || line.kind === kind)
        .reduce((total, line) => total + pick(line), 0),
    );

  const breakup = new Map<string, TaxBreakupRow>();
  for (const line of calculated) {
    const key = `${line.kind}:${line.taxRate}`;
    const row = breakup.get(key) ?? {
      kind: line.kind,
      taxRate: line.taxRate,
      taxable: 0,
      cgst: 0,
      sgst: 0,
      tax: 0,
    };
    row.taxable = round2(row.taxable + line.taxableAmount);
    row.cgst = round2(row.cgst + line.cgst);
    row.sgst = round2(row.sgst + line.sgst);
    row.tax = round2(row.tax + line.taxAmount);
    breakup.set(key, row);
  }

  const subtotal = sum((line) => line.gross);
  const discountTotal = sum((line) => line.discountAmount);
  const taxableTotal = sum((line) => line.taxableAmount);
  const taxTotal = sum((line) => line.taxAmount);
  const unrounded = round2(taxableTotal + taxTotal);
  const grandTotal = Math.round(unrounded);

  return {
    lines: calculated,
    totals: {
      subtotal,
      discountTotal,
      servicesTaxable: sum((line) => line.taxableAmount, 'service'),
      servicesTax: sum((line) => line.taxAmount, 'service'),
      goodsTaxable: sum((line) => line.taxableAmount, 'goods'),
      goodsTax: sum((line) => line.taxAmount, 'goods'),
      taxTotal,
      taxBreakup: [...breakup.values()].sort(
        (a, b) => a.kind.localeCompare(b.kind) || a.taxRate - b.taxRate,
      ),
      roundOff: round2(grandTotal - unrounded),
      grandTotal,
      discountPercent: subtotal > 0 ? round2((discountTotal / subtotal) * 100) : 0,
    },
  };
}

/** Indian financial year (April–March), e.g. 2026-27. */
export function financialYearOf(date: Date): string {
  const year = date.getFullYear();
  const startYear = date.getMonth() >= 3 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}
