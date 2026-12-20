import React, { useEffect, useState } from 'react';
import { api_base } from '@/external/bot-skeleton';
import { CONNECTION_STATUS } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';
import { useApiBase } from '@/hooks/useApiBase';
import {
    ANALYSIS_OPTIONS, DEFAULT_SCANNER_SETTINGS, SCAN_SIZE, TICK_WINDOWS, getLastDigit, matchingCount,
    scanDigits, summarizeDigits, type ScannerSettings,
} from './market-scanner-analysis';
import './luxen-market-scanner.scss';

type SymbolData = {
    symbol?: string; underlying_symbol?: string; display_name?: string; underlying_symbol_name?: string;
    submarket?: string; submarket_display_name?: string; pip_size?: number; pip?: number;
};
type Market = { symbol: string; name: string; group: string; precision?: number };
type HistoryResponse = {
    error?: { message?: string; code?: string };
    history?: { prices?: (number | string)[] };
    subscription?: { id: string };
};
type LiveMessage = { data?: { msg_type?: string; subscription?: { id: string }; tick?: { symbol?: string; quote: string | number; pip_size?: number } } };
type Api = NonNullable<typeof api_base.api>;
type ScanRow = ReturnType<typeof scanDigits>[number] & { market: Market };
type ScanState = { running: boolean; ready: number; total: number; failures: string[]; rows: ScanRow[]; hasRun: boolean };
const emptyScan: ScanState = { running: false, ready: 0, total: 0, failures: [], rows: [], hasRun: false };

const normalizeMarkets = (raw: SymbolData[]) => {
    const markets = new Map<string, Market>();
    const pipSizes: Record<string, number | undefined> = api_base.pip_sizes;
    raw.forEach(item => {
        const symbol = item.symbol ?? item.underlying_symbol ?? '';
        const name = item.display_name ?? item.underlying_symbol_name ?? symbol;
        const classification = `${name} ${item.submarket_display_name ?? item.submarket ?? ''}`;
        const group = /\(1s\)/i.test(name) || /^1HZ\d+V?$/i.test(symbol) ? 'Volatility (1s)'
            : /jump/i.test(classification) || /^JD\d+/i.test(symbol) ? 'Jump'
                : /volatility|random/i.test(classification) || /^R_\d+V?$/i.test(symbol) ? 'Volatility' : '';
        const pip = Number(item.pip_size ?? item.pip);
        const precision = pipSizes[symbol] ?? (pip > 0 ? Math.max(0, -Number(pip.toExponential().split('e')[1])) : undefined);
        if (symbol && group) markets.set(symbol, { symbol, name, group, precision });
    });
    return [...markets.values()].sort((first, second) => first.name.localeCompare(second.name, undefined, { numeric: true }));
};

const readHistory = async (api: Api, market: Market, subscribe = false) => {
    const response = await api.send({ ticks_history: market.symbol, count: SCAN_SIZE, end: 'latest', style: 'ticks', ...(subscribe ? { subscribe: 1 } : {}) }) as unknown as HistoryResponse;
    if (response.error) throw Object.assign(new Error(response.error.message ?? 'Tick history unavailable.'), { code: response.error.code });
    const digits = (response.history?.prices ?? []).map(price => getLastDigit(price, market.precision))
        .filter((digit): digit is number => digit !== null).slice(-SCAN_SIZE);
    return { digits, subscription: response.subscription?.id };
};

const percentage = (count: number, total: number) => total ? `${(count / total * 100).toFixed(1)}%` : '—';

const LuxenMarketScanner = ({ settings: savedSettings, onSettingsChange }: {
    settings?: ScannerSettings;
    onSettingsChange?: (next: ScannerSettings) => void;
}) => {
    const { connectionStatus } = useApiBase();
    const connected = connectionStatus === CONNECTION_STATUS.OPENED;
    const api = connected ? api_base.api : null;
    const [localSettings, setLocalSettings] = useState(DEFAULT_SCANNER_SETTINGS);
    const settings = savedSettings ?? localSettings;
    const updateSettings = (patch: Partial<ScannerSettings>) => (onSettingsChange ?? setLocalSettings)({ ...settings, ...patch });
    const [markets, setMarkets] = useState<Market[]>([]);
    const [marketError, setMarketError] = useState('');
    const [feed, setFeed] = useState<{ symbol: string; digits: number[]; error?: string } | null>(null);
    const [scan, setScan] = useState(emptyScan);
    const market = markets.find(item => item.symbol === settings.symbol) ?? markets[0];

    useEffect(() => {
        if (!api) return;
        let active = true;
        setMarketError('');
        const discover = async () => {
            const response = await api.send({ active_symbols: 'full' }) as unknown as {
                error?: { message?: string }; active_symbols?: SymbolData[]; data?: { active_symbols?: SymbolData[] };
            };
            if (response.error) throw new Error(response.error.message ?? 'Market discovery failed.');
            const available = normalizeMarkets(response.active_symbols ?? response.data?.active_symbols ?? []);
            if (!available.length) throw new Error('No supported Volatility or Jump markets are available.');
            if (active) setMarkets(available);
        };
        void discover().catch(error => { if (active) setMarketError(error instanceof Error ? error.message : 'Market discovery failed.'); });
        return () => { active = false; };
    }, [api]);

    useEffect(() => {
        setFeed(null);
        if (!api || !market) return;
        let active = true;
        let subscription: string | undefined;
        let sharedFeed = false;
        const forget = (id: string) => void Promise.resolve(api.send({ forget: id })).catch(() => {});
        const stream = api.onMessage().subscribe(message => {
            const { data } = message as LiveMessage;
            if (!active || data?.msg_type !== 'tick' || !data.tick) return;
            if (subscription ? data.subscription?.id !== subscription : !sharedFeed || data.tick.symbol !== market.symbol) return;
            const digit = getLastDigit(data.tick.quote, market.precision ?? data.tick.pip_size);
            if (digit !== null) setFeed(previous => ({ symbol: market.symbol, digits: [...(previous?.digits ?? []), digit].slice(-SCAN_SIZE) }));
        });
        void readHistory(api, market, true).catch(async error => {
            if (error?.code !== 'AlreadySubscribed' && error?.error?.code !== 'AlreadySubscribed') throw error;
            const history = await readHistory(api, market);
            sharedFeed = true;
            return history;
        }).then(history => {
            subscription = history.subscription;
            if (!active && subscription) forget(subscription);
            if (active) setFeed({ symbol: market.symbol, digits: history.digits });
        }).catch(error => {
            if (active) setFeed({ symbol: market.symbol, digits: [], error: error instanceof Error ? error.message : 'Tick feed unavailable.' });
        });
        return () => { active = false; stream.unsubscribe(); if (subscription) forget(subscription); };
    }, [api, market]);

    const scanMarkets = async () => {
        if (!api || !markets.length || scan.running) return;
        setScan({ ...emptyScan, running: true, total: markets.length });
        const results = await Promise.allSettled(markets.map(async item => ({ item, ...await readHistory(api, item) })));
        const next: ScanState = { ...emptyScan, failures: [], rows: [], total: markets.length, hasRun: true };
        results.forEach((result, index) => {
            if (result.status === 'fulfilled' && result.value.digits.length === SCAN_SIZE) {
                next.ready += 1;
                next.rows.push(...scanDigits(result.value.digits).map(signal => ({ ...signal, market: result.value.item })));
            } else {
                next.failures.push(markets[index].name);
            }
        });
        next.rows.sort((first, second) => second.percent - first.percent || first.market.name.localeCompare(second.market.name));
        setScan(next);
    };

    const digits = feed && feed.symbol === market?.symbol && connected ? feed.digits.slice(-settings.window) : [];
    const { counts, most, second, secondLeast, least } = summarizeDigits(digits);
    const current = digits[digits.length - 1];
    const option = ANALYSIS_OPTIONS.find(item => item.name === settings.contract) ?? ANALYSIS_OPTIONS[0];
    const ranks = [
        { digit: most, name: 'Most frequent', color: 'green' }, { digit: second, name: 'Second most', color: 'blue' },
        { digit: secondLeast, name: 'Second least', color: 'yellow' }, { digit: least, name: 'Least frequent', color: 'red' },
    ];
    const status = connected ? 'Connected' : 'Not connected';

    return (
        <section className='luxen-market-scanner' aria-labelledby='luxen-market-scanner-title'>
            <header className='lms-page-title'><span>ANALYSIS TOOL</span><h1 id='luxen-market-scanner-title'>Luxen Market Scanner</h1></header>
            <div className='lms-panels'>
                <section className='lms-panel' aria-labelledby='lms-intelligence'>
                    <header><span>01 / MARKET VIEW</span><h2 id='lms-intelligence'>Digit Intelligence Panel</h2></header>
                    <div className='lms-fields'>
                        <label>Choose market<select value={market?.symbol ?? ''} onChange={event => updateSettings({ symbol: event.target.value })} disabled={!markets.length}>
                            {!markets.length && <option value=''>No markets loaded</option>}
                            {['Volatility', 'Volatility (1s)', 'Jump'].map(group => {
                                const grouped = markets.filter(item => item.group === group);
                                return grouped.length > 0 && <optgroup key={group} label={group}>{grouped.map(item => <option value={item.symbol} key={item.symbol}>{item.name}</option>)}</optgroup>;
                            })}
                        </select></label>
                        <label>Over / Under<select value={settings.contract} onChange={event => updateSettings({ contract: event.target.value as ScannerSettings['contract'] })}>
                            {ANALYSIS_OPTIONS.map(item => <option key={item.name}>{item.name}</option>)}
                        </select></label>
                    </div>
                    <dl className='lms-metrics'>
                        <div><dt>Connection status</dt><dd className={connected ? 'lms-live' : ''}>{status}</dd></div>
                        <div><dt>Market type</dt><dd>{market?.group ?? '—'}</dd></div>
                        <div><dt>Ticks in window</dt><dd>{digits.length.toLocaleString()} / {settings.window.toLocaleString()}</dd></div>
                        <div><dt>{option.name} observed</dt><dd>{percentage(matchingCount(counts, option), digits.length)}</dd></div>
                        <div><dt>Current last digit</dt><dd>{current ?? '—'}</dd></div>
                        <div><dt>Last-digit estimate</dt><dd>{most ?? '—'}</dd></div>
                    </dl>
                    <p className='lms-note'>The estimate shows the most frequent digit in the sample, not a forecast of the next tick.</p>
                    {(marketError || feed?.error) && <p className='lms-error' role='alert'>{marketError || feed?.error}</p>}
                </section>
                <section className='lms-panel' aria-labelledby='lms-distribution'>
                    <header><span>02 / FREQUENCY</span><h2 id='lms-distribution'>Digit Distribution · D-Circles</h2></header>
                    <fieldset className='lms-window'><legend>Tick window</legend>{TICK_WINDOWS.map(size => (
                        <button key={size} type='button' aria-pressed={settings.window === size} onClick={() => updateSettings({ window: size })}>{size.toLocaleString()}</button>
                    ))}</fieldset>
                    <ul className='lms-circles' aria-label='Digit frequencies'>
                        {counts.map((count, digit) => {
                            const rank = ranks.find(item => item.digit === digit);
                            return <li key={digit} aria-label={`Digit ${digit}: ${percentage(count, digits.length)}${rank ? `, ${rank.name}` : ''}${current === digit ? ', current digit' : ''}`}>
                                <b className={`lms-circle ${rank ? `lms-rank--${rank.color}` : ''} ${current === digit ? 'lms-circle--current' : ''}`}>{digit}</b>
                                <span>{percentage(count, digits.length)}</span>
                            </li>;
                        })}
                    </ul>
                    <ul className='lms-legend'>{ranks.map(rank => <li key={rank.color}><i className={`lms-rank--${rank.color}`} />{rank.name}</li>)}<li><i className='lms-circle--current' />Current digit</li></ul>
                    <p className='lms-note'>Tied ranks are left unmarked.</p>
                </section>
                <section className='lms-panel lms-panel--wide' aria-labelledby='lms-recent'>
                    <header><span>03 / TICK TRAIL</span><h2 id='lms-recent'>Last 30 Digits</h2><p>From the selected {settings.window.toLocaleString()}-tick window · oldest to newest</p></header>
                    {digits.length ? <ol className='lms-trail'>{digits.slice(-30).map((digit, index, recent) => (
                        <li key={index} className={index === recent.length - 1 ? 'lms-circle--current' : ''}>{digit}</li>
                    ))}</ol> : <p className='lms-note'>No ticks received for this market yet.</p>}
                </section>
                <section className='lms-panel lms-panel--wide' aria-labelledby='lms-market-scan'>
                    <header className='lms-scan-header'>
                        <div><span>04 / MULTI-MARKET SCAN</span><h2 id='lms-market-scan'>Market Scanner</h2><p>Last 1,000 ticks · Highest overall % first</p></div>
                        <button className='lms-scan-button' type='button' disabled={!api || !markets.length || scan.running} onClick={() => void scanMarkets()}>{scan.running ? 'Scanning…' : 'Scan Market'}</button>
                    </header>
                    <p className={`lms-scan-status ${connected ? 'lms-live' : ''}`} role='status'>{status} · {scan.ready}/{scan.total || markets.length} markets ready</p>
                    {scan.rows.length > 0 && <div className='lms-table-wrap'><table>
                        <thead><tr><th scope='col'>Market</th><th scope='col'>Signal</th><th scope='col'>Overall %</th><th scope='col'>Entry digit</th></tr></thead>
                        <tbody>{scan.rows.map(row => <tr key={`${row.market.symbol}-${row.name}`}>
                            <td>{row.market.name}</td><td>{row.name}</td><td>{row.percent.toFixed(1)}%</td><td>{row.entry}</td>
                        </tr>)}</tbody>
                    </table></div>}
                    {!scan.rows.length && <p className='lms-note'>{scan.running ? 'Requesting tick history for each supported market.' : scan.hasRun ? (scan.ready ? 'No markets met all signal conditions in this scan.' : 'No markets returned a complete sample.') : 'Run a scan to check Over 2, Over 3, Under 7, and Under 6.'}</p>}
                    {scan.failures.length > 0 && <details className='lms-error'><summary>{scan.failures.length} markets did not return a complete sample</summary><p>{scan.failures.join(', ')}</p></details>}
                    <p className='lms-note'>Signals are rule matches on historical ticks. The scanner does not place trades.</p>
                </section>
            </div>
        </section>
    );
};

export default LuxenMarketScanner;
