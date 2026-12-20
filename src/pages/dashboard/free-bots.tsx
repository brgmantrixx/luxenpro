import React, { useEffect, useRef, useState } from 'react';
import './free-bots.scss';

export const FREE_BOTS = [
    { name: 'CMV PRO V2', file: 'cmv-pro-v2.xml', series: 'cmv', symbol: 'R_100', strategy: 'Even / Odd' },
    { name: 'LUXEN STORM 24 Ai', file: 'luxen-storm-24-ai.xml', series: 'storm', symbol: '1HZ100V', strategy: 'Over / Under' },
    { name: 'LUXEN STORM 75 Pro', file: 'luxen-storm-75-pro.xml', series: 'storm', symbol: '1HZ100V', strategy: 'Over / Under' },
    { name: 'LUXEN PRO Nexus Ov 1', file: 'luxen-pro-nexus-ov-1.xml', series: 'nexus', symbol: '1HZ100V', strategy: 'Over / Under' },
    { name: 'LUXEN PRO Nexus U8', file: 'luxen-pro-nexus-u8.xml', series: 'nexus', symbol: '1HZ100V', strategy: 'Over / Under' },
    { name: 'LUXEN PRO Nexus', file: 'luxen-pro-nexus.xml', series: 'nexus', symbol: '1HZ100V', strategy: 'Over / Under' },
] as const;

export type FreeBot = (typeof FREE_BOTS)[number];

const SeriesIcon = ({ series }: { series: FreeBot['series'] }) => (
    <svg viewBox='0 0 180 100' fill='none' aria-hidden='true'>
        <g stroke='currentColor' opacity='.38' strokeWidth='1'>
            <path d='M18 27h33l17 17m-42 30h30l13-13m93-34h-33l-17 17m42 30h-30l-13-13' />
            <circle cx='16' cy='27' r='2' /><circle cx='24' cy='74' r='2' />
            <circle cx='164' cy='27' r='2' /><circle cx='156' cy='74' r='2' />
            <circle cx='90' cy='50' r='40' strokeDasharray='2 5' />
        </g>
        <g stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
            <rect x='62' y='22' width='56' height='56' rx='13' fill='#171e2b' />
            <path d='M74 22v-6m16 6v-6m16 6v-6M74 78v6m16-6v6m16-6v6M62 39h-6m6 22h-6m62-22h6m-6 22h6' />
            {series === 'cmv' && <path d='M72 51h8l5-12 9 22 5-10h9' />}
            {series === 'storm' && <path d='m94 34-15 18h10l-3 14 15-18H91z' />}
            {series === 'nexus' && <><path d='m90 35 13 22H77z' /><circle cx='90' cy='35' r='3' fill='#171e2b' /><circle cx='103' cy='57' r='3' fill='#171e2b' /><circle cx='77' cy='57' r='3' fill='#171e2b' /></>}
        </g>
    </svg>
);

const FreeBots = ({ onOpen }: { onOpen: (bot: FreeBot, signal: AbortSignal) => Promise<void> }) => {
    const [opening, setOpening] = useState<FreeBot | null>(null);
    const [error, setError] = useState('');
    const request = useRef<AbortController | null>(null);

    useEffect(() => () => request.current?.abort(), []);

    const openBot = async (bot: FreeBot) => {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setOpening(bot);
        setError('');
        try {
            await onOpen(bot, controller.signal);
        } catch (error) {
            if (!controller.signal.aborted) {
                setError(error instanceof Error ? error.message : `Could not open ${bot.name}. Please try again.`);
            }
        } finally {
            request.current = null;
            if (!controller.signal.aborted) setOpening(null);
        }
    };

    return (
        <section className='luxen-free-bots luxen-marketplace' aria-labelledby='luxen-free-bots-heading'>
            <div className='luxen-section-heading'>
                <div>
                    <span className='luxen-eyebrow'>BOT MARKETPLACE</span>
                    <h1 id='luxen-free-bots-heading'>Free Bots</h1>
                    <p>Choose a template to replace the current Bot Builder workspace. Opening a bot does not start trading.</p>
                </div>
                <span className='luxen-open-count'>{FREE_BOTS.length} FREE BOTS</span>
            </div>
            <div className='luxen-free-bots__grid'>
                {FREE_BOTS.map((bot, index) => (
                    <button
                        key={bot.file}
                        type='button'
                        className={`luxen-free-card luxen-free-card--${bot.series}`}
                        onClick={() => void openBot(bot)}
                        aria-disabled={Boolean(opening)}
                        aria-label={`Open ${bot.name} in Bot Builder`}
                    >
                        <span className='luxen-free-card__art'>
                            <span className='luxen-free-card__serial' aria-hidden='true'>LX / {String(index + 1).padStart(2, '0')}</span>
                            <SeriesIcon series={bot.series} />
                            <span className='luxen-free-card__symbol'>{bot.symbol}</span>
                        </span>
                        <span className='luxen-free-card__content'>
                            <span className='luxen-free-card__strategy'>Digits · {bot.strategy}</span>
                            <span className='luxen-free-card__name'>{bot.name}</span>
                            <span className='luxen-free-card__action'>
                                {opening === bot ? 'Opening…' : 'Open in Bot Builder'}
                                <span aria-hidden='true'>↗</span>
                            </span>
                        </span>
                    </button>
                ))}
            </div>
            <div className='luxen-free-bots__status' role='status'>{opening && `Opening ${opening.name}…`}</div>
            {error && <p className='luxen-free-bots__error' role='alert'>{error}</p>}
        </section>
    );
};

export default FreeBots;
