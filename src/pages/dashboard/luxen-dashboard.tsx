import React, { useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '../../hooks/useStore';
import { DBOT_TABS } from '../../constants/bot-contents';
import DerivDashboardFeatures from './dashboard';
import DCircles from './d-circles';
import FreeBots, { FREE_BOTS, type FreeBot } from './free-bots';
import LuxenMarketScanner from './luxen-market-scanner';
import type { ScannerSettings } from './market-scanner-analysis';
import './luxen-dashboard.scss';

type Section = 'Dashboard' | 'Premium Bots' | 'Free Bots' | 'D-Circles' | 'Luxen Market Scanner' | 'Speed Lab' | 'Pro Hedge' | 'Risk Calculator' | 'Charts' | 'Manual Trading';
const Dashboard = observer(({ section = 'Dashboard', handleTabChange, onNavigate, onLoadFreeBot, scannerSettings, onScannerSettingsChange }: {
    section?: Section;
    handleTabChange: (tab: number) => void;
    onNavigate?: (module: string) => void;
    onLoadFreeBot: (bot: FreeBot, signal: AbortSignal) => Promise<void>;
    scannerSettings: ScannerSettings;
    onScannerSettingsChange: (settings: ScannerSettings) => void;
}) => {
    const { dashboard } = useStore();
    const { setActiveTab } = dashboard;
    const [balance, setBalance] = useState('100');
    const [risk, setRisk] = useState('2');
    const [stopLoss, setStopLoss] = useState('30');
    const [pipValue, setPipValue] = useState('1');
    const riskAmount = useMemo(() => Math.max(0, Number(balance) * Number(risk) / 100 || 0), [balance, risk]);
    const lot = useMemo(() => Number(stopLoss) > 0 && Number(pipValue) > 0 ? riskAmount / (Number(stopLoss) * Number(pipValue)) : 0, [riskAmount, stopLoss, pipValue]);
    const builder = () => {
        if (onNavigate) onNavigate('Bot Builder');
        else setActiveTab(DBOT_TABS.BOT_BUILDER);
    };
    return <div className='luxen-dashboard'>
        {section === 'Free Bots' && <FreeBots onOpen={onLoadFreeBot} />}
        {section === 'Dashboard' && <section className='luxen-module-page'><span className='luxen-eyebrow'>ACCOUNT OVERVIEW</span><h1>Dashboard</h1><p className='luxen-module-lead'>Your Deriv trading workspace at a glance.</p><div className='luxen-stat-grid'><div className='luxen-stat-card'><small>CONNECTION</small><strong>Deriv API</strong><span>Existing Deriv connection and account tools</span></div><div className='luxen-stat-card'><small>BOT WORKSPACE</small><strong>Ready</strong><span>Build, import or open a saved strategy below</span></div><div className='luxen-stat-card'><small>FREE BOT LIBRARY</small><strong>{FREE_BOTS.length}</strong><span>Strategy templates available in Free Bots</span></div></div><button className='luxen-primary-action' onClick={builder}>Open Bot Builder →</button><div className='luxen-deriv-dashboard'><DerivDashboardFeatures handleTabChange={handleTabChange} /></div></section>}
        {section === 'Premium Bots' && <section className='luxen-module-page'><span className='luxen-eyebrow'>MEMBERS AREA</span><h1>Premium Bots</h1><p className='luxen-module-lead'>Premium strategies will appear here when your membership and licensing service is connected.</p><div className='luxen-empty-state'><span>♛</span><h2>Premium strategy library</h2><p>No premium bots have been connected yet.</p></div></section>}
        {section === 'D-Circles' && <DCircles />}
        {(section === 'Luxen Market Scanner' || section === 'Speed Lab') && <LuxenMarketScanner settings={scannerSettings} onSettingsChange={onScannerSettingsChange} />}
        {section === 'Pro Hedge' && <section className='luxen-module-page'><span className='luxen-eyebrow'>ADVANCED STRATEGIES</span><h1>Pro Hedge</h1><p className='luxen-module-lead'>A dedicated workspace for configuring hedge and recovery strategies.</p><div className='luxen-empty-state'><span>⇄</span><h2>Hedge workspace</h2><p>Strategy execution is not enabled in this module yet.</p></div></section>}
        {section === 'Risk Calculator' && <section className='luxen-module-page'><span className='luxen-eyebrow'>POSITION SIZING</span><h1>Risk Management Calculator</h1><p className='luxen-module-lead'>Estimate account risk and position size before placing a trade.</p><div className='luxen-calculator'><div className='luxen-calc-fields'>
            <label>Account balance (USD)<input type='number' min='0' value={balance} onChange={e=>setBalance(e.target.value)}/></label><label>Risk per trade (%)<input type='number' min='0' max='100' step='0.1' value={risk} onChange={e=>setRisk(e.target.value)}/></label><label>Stop loss (pips)<input type='number' min='0' step='0.1' value={stopLoss} onChange={e=>setStopLoss(e.target.value)}/></label><label>Value per pip per 1.00 lot (USD)<input type='number' min='0' step='0.01' value={pipValue} onChange={e=>setPipValue(e.target.value)}/></label>
        </div><div className='luxen-calc-result'><small>ESTIMATED RISK AMOUNT</small><strong>${riskAmount.toFixed(2)}</strong><span>Suggested lot size</span><b>{lot.toFixed(3)} lots</b><p>Estimate only. Confirm the contract's actual pip value, minimum lot and volume step before trading.</p></div></div></section>}
    </div>;
});
export default Dashboard;
