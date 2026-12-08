import { describe, it, expect } from 'vitest';
import { allocateIssuedMilestones, type PmcRoutingLine } from '../src/domain/pmc-client-payments.js';
const lines: PmcRoutingLine[] = [{ orderLineId: 'a', sourceLineItemKey: 'source-a', itemName: 'A', route: 'client_to_vendor', netPaise: 101, gstPaise: 0, totalPaise: 101 }, { orderLineId: 'b', sourceLineItemKey: 'source-b', itemName: 'B', route: 'lisno_finance', netPaise: 202, gstPaise: 0, totalPaise: 202 }];
describe('immutable PMC milestone allocation', () => {
    it('conserves unequal mixed line and milestone totals, stable under line order', () => {
        const milestones = [{ id: 'advance', name: 'Advance', amountPaise: 61, basisPoints: 2000, reviewerSlots: ['finance'] }, { id: 'final', name: 'Final', amountPaise: 242, basisPoints: 8000 }];
        const result = allocateIssuedMilestones(lines, milestones);
        expect(allocateIssuedMilestones([...lines].reverse(), milestones)).toEqual(result);
        for (const m of result.milestones)
            expect(m.pmcAmountPaise + m.financeAmountPaise).toBe(m.amountPaise);
        for (const l of lines)
            expect(result.milestones.flatMap(m => m.allocations).filter(a => a.orderLineId === l.orderLineId).reduce((s, a) => s + a.amountPaise, 0)).toBe(l.totalPaise);
        expect(result.milestones[0]).not.toHaveProperty('reviewerSlots');
    });
    it('rejects invalid and nonconserving evidence', () => {
        expect(() => allocateIssuedMilestones(lines, [{ id: 'advance', name: 'Advance', amountPaise: 304, basisPoints: 10000 }])).toThrow();
        expect(() => allocateIssuedMilestones([{ ...lines[0]!, gstPaise: 1 }], [{ id: 'advance', name: 'Advance', amountPaise: 101, basisPoints: 10000 }])).toThrow();
    });
});
