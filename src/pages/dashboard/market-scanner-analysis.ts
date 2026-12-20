export const TICK_WINDOWS = [100, 250, 500, 1000] as const;
export const SCAN_SIZE = 1000;

export const SIGNAL_RULES = [
    { name: 'Over 2', side: 'Over', barrier: 2, weak: [0, 1, 2], minimum: 715, strongMin: 4, strongMax: 9, entries: [1, 2] },
    { name: 'Over 3', side: 'Over', barrier: 3, weak: [0, 1, 2, 3], minimum: 615, strongMin: 4, strongMax: 9, entries: [1, 2, 3] },
    { name: 'Under 7', side: 'Under', barrier: 7, weak: [7, 8, 9], minimum: 715, strongMin: 0, strongMax: 5, entries: [7, 8] },
    { name: 'Under 6', side: 'Under', barrier: 6, weak: [6, 7, 8, 9], minimum: 615, strongMin: 0, strongMax: 5, entries: [6, 7, 8] },
] as const;

export const ANALYSIS_OPTIONS = [...SIGNAL_RULES, { name: 'Over 7', side: 'Over', barrier: 7 }] as const;

export type ScannerSettings = {
    symbol: string;
    window: (typeof TICK_WINDOWS)[number];
    contract: (typeof ANALYSIS_OPTIONS)[number]['name'];
};

export const DEFAULT_SCANNER_SETTINGS: ScannerSettings = { symbol: '', window: 1000, contract: 'Over 2' };

export const getLastDigit = (quote: string | number, precision?: number) => {
    if (String(quote).trim() === '' || !Number.isFinite(Number(quote))) return null;
    const text = typeof precision === 'number' && Number.isInteger(precision) && precision >= 0 && precision <= 100
        ? Number(quote).toFixed(precision)
        : String(quote).trim();
    return /^-?\d+(\.\d+)?$/.test(text) ? Number(text.slice(-1)) : null;
};

export const summarizeDigits = (digits: readonly number[]) => {
    const counts = Array<number>(10).fill(0);
    digits.forEach(digit => { counts[digit] += 1; });
    const ordered = counts.map((count, digit) => ({ count, digit })).sort((first, second) => second.count - first.count);
    const uniqueRank = (index: number) => {
        const candidate = ordered[index];
        return counts.filter(count => count === candidate.count).length === 1 ? candidate.digit : null;
    };
    const most = uniqueRank(0);
    const least = uniqueRank(9);
    return {
        counts,
        most,
        second: most === null ? null : uniqueRank(1),
        secondLeast: least === null ? null : uniqueRank(8),
        least,
    };
};

export const matchingCount = (counts: readonly number[], option: { side: 'Over' | 'Under'; barrier: number }) =>
    (option.side === 'Over' ? counts.slice(option.barrier + 1) : counts.slice(0, option.barrier))
        .reduce((sum, count) => sum + count, 0);

export const scanDigits = (digits: readonly number[]) => {
    if (digits.length < SCAN_SIZE) return [];
    const { counts, most, second } = summarizeDigits(digits.slice(-SCAN_SIZE));
    return SIGNAL_RULES.flatMap(rule => {
        const overall = matchingCount(counts, rule);
        const strong = (digit: number | null) => digit !== null && digit >= rule.strongMin && digit <= rule.strongMax;
        if (overall <= rule.minimum || rule.weak.some(digit => counts[digit] >= 99) || !strong(most) || !strong(second)) return [];

        const entry = rule.entries.reduce<number>((least, digit) => counts[digit] < counts[least] ? digit : least, rule.entries[0]);
        return [{ name: rule.name, entry, percent: overall / (SCAN_SIZE / 100) }];
    });
};
