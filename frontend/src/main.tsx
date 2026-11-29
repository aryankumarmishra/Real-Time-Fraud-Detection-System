import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { Activity, BarChart3, ChevronLeft, ChevronRight, CircleHelp, Database, Fingerprint, FlaskConical, Github, Layers3, LayoutDashboard, Menu, ScanLine, SlidersHorizontal, Terminal, X } from 'lucide-react';
import '@fontsource-variable/geist';
import '@fontsource/jetbrains-mono/400.css';
import './styles/index.css';
import { useHealth } from './hooks/api';
import { ShieldLogo } from './components/ui';
import Overview from './pages/Overview';
import Transactions from './pages/Transactions';
import Analyzer from './pages/Analyzer';
import Models from './pages/Models';
import Anomaly from './pages/Anomaly';
import Threshold from './pages/Threshold';
import Experiments from './pages/Experiments';
import Data from './pages/Data';
import { About, ApiDocs, REPO } from './pages/Reference';

const navigation = [
  {group:'Monitor', pages:[
    {path:'/', label:'Overview', icon:LayoutDashboard, page:Overview},
    {path:'/transactions', label:'Live Transactions', icon:Activity, page:Transactions},
    {path:'/analyze', label:'Transaction Analyzer', icon:ScanLine, page:Analyzer},
  ]},
  {group:'Model lab', pages:[
    {path:'/models', label:'Model Comparison', icon:BarChart3, page:Models},
    {path:'/anomalies', label:'Anomaly Detection', icon:Fingerprint, page:Anomaly},
    {path:'/threshold', label:'Threshold Simulator', icon:SlidersHorizontal, page:Threshold},
    {path:'/experiments', label:'MLflow Experiments', icon:FlaskConical, page:Experiments},
    {path:'/data', label:'Data Insights', icon:Database, page:Data},
  ]},
  {group:'Resources', pages:[
    {path:'/api-docs', label:'API Documentation', icon:Terminal, page:ApiDocs},
    {path:'/about', label:'About', icon:CircleHelp, page:About},
  ]},
];
const allPages = navigation.flatMap(group => group.pages);
const queryClient = new QueryClient({defaultOptions:{queries:{retry:1, staleTime:15000, refetchOnWindowFocus:true, refetchIntervalInBackground:false}}});

function App() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const location = useLocation();
  const health = useHealth();
  const current = allPages.find(p => p.path === location.pathname);
  useEffect(() => {
    document.title = `${current?.label ?? 'Page unavailable'} · FraudLens`;
    window.scrollTo(0,0);
  }, [location.pathname, current?.label]);
  return <div className={`shell ${collapsed ? 'collapsed' : ''} ${mobile ? 'mobile-open' : ''}`}>
    <a className="skip-link" href="#main">Skip to content</a>
    {mobile && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <aside className="sidebar" aria-label="Application navigation">
      <div className="brand-row"><Link to="/" className="brand" onClick={() => setMobile(false)} aria-label="FraudLens overview"><ShieldLogo/><span>fraudlens<span>.</span></span></Link>
        <button className="icon-button collapse-toggle" title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(value => !value)}>
          {collapsed ? <ChevronRight size={18}/> : <ChevronLeft size={18}/>}</button>
        <button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setMobile(false)}><X size={18}/></button>
      </div>
      <nav>{navigation.map(({group, pages}) => <div className="nav-group" key={group}>
        <div className="nav-heading">{group}</div>
        {pages.map(({path, label, icon:Icon}) => <NavLink key={path} to={path} end={path === '/'} title={label} className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`} onClick={() => setMobile(false)}><Icon size={17} aria-hidden/><span>{label}</span></NavLink>)}
      </div>)}</nav>
      <div className="sidebar-foot"><div className="side-status"><span className={`status-dot ${health.data ? 'ok' : ''}`}/><div><b>{health.data ? 'System operational' : health.error ? 'System unavailable' : 'Checking status'}</b><span>Educational prototype</span></div></div></div>
    </aside>
    <div className="stage">
      <header className="topbar">
        <div className="breadcrumbs"><button className="icon-button mobile-toggle" aria-label="Open navigation" aria-expanded={mobile} onClick={() => setMobile(true)}><Menu size={21}/></button>
          <Layers3 size={16} className="workspace-icon" /><span>Workspace</span><ChevronRight size={13}/><strong>{current?.label ?? 'Page unavailable'}</strong>
        </div>
        <div className="top-actions"><span className="environment"><span/> Historical sandbox</span><a href={REPO} target="_blank" rel="noreferrer" className="icon-button" title="Source repository" aria-label="Source repository"><Github size={18}/></a></div>
      </header>
      <Routes>{allPages.map(({path, page:View}) => <Route key={path} path={path} element={<View/>}/>)}
        <Route path="*" element={<main className="content" id="main"><h1>Page unavailable</h1><Link to="/">Return to overview</Link></main>}/>
      </Routes>
    </div>
  </div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queryClient}><MotionConfig reducedMotion="user"><BrowserRouter><App/></BrowserRouter></MotionConfig></QueryClientProvider></StrictMode>);
