import { getLastDigit, scanDigits, summarizeDigits } from './market-scanner-analysis';

const expand = (counts: number[]) => counts.flatMap((count, digit) => Array<number>(count).fill(digit));
const overCounts = [92, 89, 95, 96, 117, 111, 105, 100, 99, 96];
const ruleNames = (counts: number[]) => scanDigits(expand(counts)).map(signal => signal.name);

describe('market scanner analysis', () => {
    it('matches both Over rules and selects the least frequent eligible entry', () => {
        expect(scanDigits(expand(overCounts))).toEqual([
            { name: 'Over 2', entry: 1, percent: 72.4 },
            { name: 'Over 3', entry: 1, percent: 62.8 },
        ]);
    });

    it('matches both Under rules, including Under 6', () => {
        expect(scanDigits(expand([...overCounts].reverse()))).toEqual([
            { name: 'Under 7', entry: 8, percent: 72.4 },
            { name: 'Under 6', entry: 8, percent: 62.8 },
        ]);
    });

    it('does not accept overall percentages exactly at either threshold', () => {
        const atHighThreshold = [95, 94, 96, 96, 117, 111, 96, 100, 99, 96];
        const atLowThreshold = [96, 94, 98, 97, 117, 111, 92, 100, 99, 96];
        expect(ruleNames(atHighThreshold)).not.toContain('Over 2');
        expect(ruleNames([...atHighThreshold].reverse())).not.toContain('Under 7');
        expect(ruleNames(atLowThreshold)).not.toContain('Over 3');
        expect(ruleNames([...atLowThreshold].reverse())).not.toContain('Under 6');
    });

    it('rejects weak digits at exactly 9.9%, ranks outside the allowed range, and incomplete histories', () => {
        expect(ruleNames([99, 89, 95, 96, 117, 111, 98, 100, 99, 96])).not.toContain('Over 2');
        expect(ruleNames([92, 89, 95, 117, 96, 111, 105, 100, 99, 96])).not.toContain('Over 2');
        expect(scanDigits(expand(overCounts).slice(1))).toEqual([]);
        expect(scanDigits([0, ...expand(overCounts)])).toEqual(scanDigits(expand(overCounts)));
    });

    it('leaves tied ranks unmarked and keeps integer and trailing-zero digits', () => {
        expect(summarizeDigits(expand([92, 89, 95, 96, 117, 117, 99, 100, 99, 96]))).toMatchObject({
            most: null, second: null, least: 1, secondLeast: 0,
        });
        expect(getLastDigit(23.4, 2)).toBe(0);
        expect(getLastDigit(23, 0)).toBe(3);
        expect(getLastDigit('23.40')).toBe(0);
        expect(getLastDigit('invalid')).toBeNull();
    });
});
