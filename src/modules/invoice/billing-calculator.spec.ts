import {
  calculateBill,
  financialYearOf,
  LineInput,
} from './billing-calculator';

describe('billing calculator', () => {
  const consultation: LineInput = {
    kind: 'service',
    quantity: 1,
    rate: 500,
    taxRate: 0,
  };
  const medicine: LineInput = {
    kind: 'goods',
    quantity: 10,
    rate: 12.5,
    taxRate: 5,
  };

  it('keeps exempt services and taxable goods separate', () => {
    const { totals } = calculateBill([consultation, medicine]);

    expect(totals.servicesTaxable).toBe(500);
    expect(totals.servicesTax).toBe(0);
    expect(totals.goodsTaxable).toBe(125);
    expect(totals.goodsTax).toBe(6.25);
    expect(totals.taxBreakup).toEqual([
      { kind: 'goods', taxRate: 5, taxable: 125, cgst: 3.13, sgst: 3.12, tax: 6.25 },
      { kind: 'service', taxRate: 0, taxable: 500, cgst: 0, sgst: 0, tax: 0 },
    ]);
  });

  it('rounds the grand total to the nearest rupee and records the round-off', () => {
    const { totals } = calculateBill([consultation, medicine]);

    expect(totals.grandTotal).toBe(631);
    expect(totals.roundOff).toBe(-0.25);
  });

  it('applies the line discount before tax', () => {
    const { lines, totals } = calculateBill([
      { ...medicine, discountPercent: 20 },
    ]);

    expect(lines[0].discountAmount).toBe(25);
    expect(lines[0].taxableAmount).toBe(100);
    expect(lines[0].taxAmount).toBe(5);
    expect(totals.discountTotal).toBe(25);
    expect(totals.discountPercent).toBe(20);
    expect(totals.grandTotal).toBe(105);
  });

  it('extracts GST from tax-inclusive medicine prices, including discounts', () => {
    const { lines, totals } = calculateBill([
      { ...medicine, rate: 21, quantity: 1, discountPercent: 10, taxInclusive: true },
    ]);

    expect(lines[0].discountAmount).toBe(2.1);
    expect(lines[0].taxableAmount).toBe(18);
    expect(lines[0].taxAmount).toBe(0.9);
    expect(lines[0].lineTotal).toBe(18.9);
    expect(totals.goodsTaxable).toBe(18);
    expect(totals.goodsTax).toBe(0.9);
    expect(totals.grandTotal).toBe(19);
    expect(totals.roundOff).toBe(0.1);
  });

  it('taxes a non-exempt service such as a cosmetic procedure at its own rate', () => {
    const { totals } = calculateBill([
      { kind: 'service', quantity: 1, rate: 1000, taxRate: 18 },
    ]);

    expect(totals.servicesTax).toBe(180);
    expect(totals.grandTotal).toBe(1180);
  });

  it('clamps an out-of-range discount', () => {
    const { lines } = calculateBill([{ ...consultation, discountPercent: 250 }]);

    expect(lines[0].taxableAmount).toBe(0);
  });

  it('derives the Indian financial year', () => {
    expect(financialYearOf(new Date(2026, 2, 31))).toBe('2025-26');
    expect(financialYearOf(new Date(2026, 3, 1))).toBe('2026-27');
  });
});
