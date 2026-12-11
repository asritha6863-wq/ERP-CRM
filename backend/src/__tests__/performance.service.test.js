import { describe, it, expect, vi } from 'vitest';

vi.mock('../utils/prisma.js', () => ({ default: {} }));
const pf = await import('../services/performance.service.js');
const iso = (d) => d.toISOString().slice(0, 10);

describe('performance', () => {
  it('cycles follow calendar months and the April–March year', () => {
    expect(pf.cycleRange('MONTHLY', '2026-02-14').map(iso)).toEqual(['2026-02-01', '2026-02-28']);
    expect(pf.cycleRange('QUARTERLY', '2026-05-10').map(iso)).toEqual(['2026-04-01', '2026-06-30']);
    expect(pf.cycleRange('QUARTERLY', '2026-02-10').map(iso)).toEqual(['2026-01-01', '2026-03-31']);
    expect(pf.cycleRange('YEARLY', '2026-02-10').map(iso)).toEqual(['2025-04-01', '2026-03-31']);
  });

  it('a recurring target is measured over the current cycle', () => {
    const t = { targetType: 'RECURRING', cycle: 'MONTHLY', startDate: new Date('2026-01-01T00:00:00Z'), endDate: new Date('2026-01-31T00:00:00Z') };
    expect(pf.periodOf(t, '2026-03-15').map(iso)).toEqual(['2026-03-01', '2026-03-31']);
    expect(pf.periodOf({ ...t, targetType: 'FIXED' }, '2026-03-15').map(iso)).toEqual(['2026-01-01', '2026-01-31']);
  });

  it('formulas allow only v, w, q and arithmetic', () => {
    expect(pf.compileFormula('v*0.01 + w*5')({ v: 10000, w: 2, q: 1 })).toBe(110);
    expect(pf.compileFormula('max(50, q*20)')({ v: 0, w: 0, q: 2 })).toBe(50);
    expect(pf.compileFormula('(v-1000)/100')({ v: 3000, w: 0, q: 0 })).toBe(20);
    expect(() => pf.compileFormula('process.exit()')).toThrow();
    expect(() => pf.compileFormula('v*')).toThrow();
  });

  it('each line takes the first matching rule by priority', () => {
    const rules = [
      { id: 'r2', name: 'Gold 1%', scope: 'CATEGORY', scopeId: 'gold', method: 'PERCENT', rate: '1', priority: 1, isActive: true },
      { id: 'r3', name: 'Off', scope: 'GLOBAL', method: 'PERCENT', rate: '50', priority: 0, isActive: false },
      { id: 'r1', name: 'Default ₹10/g', scope: 'GLOBAL', method: 'PER_GRAM', rate: '10', priority: 5, isActive: true },
    ];
    const sale = { branchId: 'b1', salesmanId: 'u1', lines: [
      { barcode: 'G1', name: 'Ring', categoryId: 'gold', taxable: '50000.00', netWt: '8.000', qty: 1 },
      { barcode: 'S1', name: 'Anklet', categoryId: 'silver', taxable: '3000.00', netWt: '20.500', qty: 1 },
    ] };
    const r = pf.incentiveFor(sale, rules);
    expect(r.details.map((d) => [d.barcode, d.rule, d.amount])).toEqual([['G1', 'Gold 1%', 500], ['S1', 'Default ₹10/g', 205]]);
    expect(r.amount).toBe(70500);
  });
});
