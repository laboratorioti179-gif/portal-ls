import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip,  } from 'recharts';
import {
  AlertCircle, ArrowRight, BadgeDollarSign, Banknote, Bell, BriefcaseBusiness,
  Building2, Check, CheckCircle2, ChevronDown, ChevronUp, ChevronRight, CircleDollarSign,
  Clock3, CreditCard, FileText, FolderKanban, Gauge, History, LayoutDashboard,
  LogOut, Menu, MessageSquareText, Plus, Receipt, RefreshCw, Search, Settings,
  ShieldCheck, Sparkles, Ticket, UserPlus, Users, WalletCards, X, Camera, UploadCloud, Trash2, Pencil, Save
} from 'lucide-react';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY na Vercel.');
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

// Só renderiza gráficos quando o contêiner possui dimensões reais e positivas.
// Evita o aviso width(-1)/height(-1) do Recharts em layouts responsivos.
function MeasuredChart({ children }) {
  const containerRef = useRef(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const measure = () => {
      const rect = element.getBoundingClientRect();
      const width = Math.floor(rect.width);
      const height = Math.floor(rect.height);
      setDimensions(previous =>
        previous.width === width && previous.height === height
          ? previous : { width, height }
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="w-full h-full min-w-0 min-h-0">
      {dimensions.width > 0 && dimensions.height > 0
        ? React.cloneElement(children, { width: dimensions.width, height: dimensions.height })
        : null}
    </div>
  );
}

const AppContext = createContext(null);

const PROJECT_STAGES = [
  ['planning', 'Planejamento'],
  ['waiting_client', 'Aguardando cliente'],
  ['development', 'Em desenvolvimento'],
  ['testing', 'Testes'],
  ['adjustments', 'Ajustes'],
  ['delivery', 'Entrega'],
  ['completed', 'Concluído'],
];

const STAGE_LABEL = Object.fromEntries(PROJECT_STAGES);

const money = (value) => Number(value || 0).toLocaleString('pt-BR', {
  style: 'currency', currency: 'BRL'
});

const dateBR = (value) => {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
};

// Datas de movimento são locais; datas ISO com horário são convertidas ao fuso do navegador.
const localDate = (value = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const localMonth = () => localDate().slice(0, 7);
const isInPeriod = (value, period = null) => {
  if (!value) return false;
  if (!period) return true;
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str.slice(0, 7) === period;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) && localDate(d).slice(0, 7) === period;
};

// As receitas NÃO são alteradas por saídas; o saldo mostrado é o valor bruto menos as saídas.
// Reutiliza as mesmas fontes financeiras já usadas no painel: parcelas, desenvolvimentos e vendas avulsas.
const calculateGrossReceived = ({ financials = [], projects = [], companies = [], oneTimeSales = [] }, period = null) => {
  const paidInPeriod = date => !period || isInPeriod(date, period);
  const installments = financials
    .filter(f => f.status === 'paid' && paidInPeriod(f.paidAt))
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);
  const projectPayments = projects.filter(p =>
    Number(p.developmentPaidAmount || 0) > 0 && paidInPeriod(p.developmentPaidDate)
  );
  const projectsWithPayment = new Set(projectPayments.map(p => p.companyId).filter(Boolean));
  const developmentProjects = projectPayments.reduce((sum, p) => sum + Number(p.developmentPaidAmount || 0), 0);
  const developmentCompanies = companies
    .filter(c => !projectsWithPayment.has(c.id) && Number(c.developmentPaidAmount || 0) > 0 && paidInPeriod(c.developmentPaidDate))
    .reduce((sum, c) => sum + Number(c.developmentPaidAmount || 0), 0);
  const sales = oneTimeSales
    .filter(s => Number(s.paidAmount || 0) > 0 && paidInPeriod(s.paidAt))
    .reduce((sum, s) => sum + Number(s.paidAmount || 0), 0);
  return installments + developmentProjects + developmentCompanies + sales;
};
const summarizeCashOutflows = (outflows = [], period = null) => {
  const current = outflows.filter(item => isInPeriod(item.occurred_on, period));
  const expenses = current.filter(x => x.kind === 'gasto').reduce((sum, x) => sum + Number(x.amount || 0), 0);
  const investments = current.filter(x => x.kind === 'investimento').reduce((sum, x) => sum + Number(x.amount || 0), 0);
  return { expenses, investments, total: expenses + investments };
};

const fetchSupabase = async (path, options = {}) => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return { data: null, error: { message: 'Sessão expirada.' } };
    const res = await fetch(`${supabaseUrl}${path}`, {
      ...options,
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(options.headers || {}),
      },
    });
    const raw = await res.text();
    const data = raw ? JSON.parse(raw) : null;
    return { data: res.ok ? data : null, error: res.ok ? null : data };
  } catch (error) {
    return { data: null, error };
  }
};

const LS_FAVICON = '/ls-home-icon.png';

function applyLSBranding() {
  if (typeof document === 'undefined') return;
  document.title = 'Portal LS';

  const ensureLink = (rel, href, extra = {}) => {
    let link = document.querySelector(`link[rel="${rel}"]`);
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', rel);
      document.head.appendChild(link);
    }
    link.setAttribute('href', href);
    Object.entries(extra).forEach(([key, value]) => link.setAttribute(key, value));
    return link;
  };

  ensureLink('icon', LS_FAVICON, { type: 'image/png' });
  ensureLink('apple-touch-icon', LS_FAVICON, { sizes: '180x180' });
  ensureLink('manifest', '/manifest.webmanifest');

  let theme = document.querySelector('meta[name="theme-color"]');
  if (!theme) {
    theme = document.createElement('meta');
    theme.setAttribute('name', 'theme-color');
    document.head.appendChild(theme);
  }
  theme.setAttribute('content', '#155EEF');
}

function LSBrandMark({ size = 44, premium = false, className = '' }) {
  const radius = premium ? 18 : 16;
  return (
    <div
      className={`overflow-hidden shrink-0 ${className}`.trim()}
      style={{
        width: size,
        height: size,
        borderRadius: premium ? 18 : 16,
        boxShadow: premium
          ? '0 14px 34px rgba(15, 23, 42, 0.28), 0 6px 14px rgba(37, 99, 235, 0.22)'
          : '0 10px 24px rgba(37, 99, 235, 0.18)',
      }}
    >
      <svg viewBox="0 0 64 64" width="100%" height="100%" role="img" aria-label="LS Tecnologia">
        <defs>
          <linearGradient id={`ls-bg-${size}-${premium ? 'p' : 'n'}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={premium ? '#070f1f' : '#102a56'} />
            <stop offset="52%" stopColor={premium ? '#123b7a' : '#1d4ed8'} />
            <stop offset="100%" stopColor={premium ? '#4f46e5' : '#2563eb'} />
          </linearGradient>
          <linearGradient id={`ls-glow-${size}-${premium ? 'p' : 'n'}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`ls-gold-${size}-${premium ? 'p' : 'n'}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef3c7" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx={radius} fill={`url(#ls-bg-${size}-${premium ? 'p' : 'n'})`} />
        <rect x="2" y="2" width="60" height="60" rx={radius} fill={`url(#ls-glow-${size}-${premium ? 'p' : 'n'})`} />
        <rect x="2.5" y="2.5" width="59" height="59" rx={radius - 0.5} fill="none" stroke={premium ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.18)'} />
        <path d="M18 14v34h19" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M46 21c-2.4-2.7-6-4.4-10.2-4.4-6.7 0-11.3 3.8-11.3 8.9 0 12.8 20.4 7 20.4 17 0 4.8-4.3 8.7-10.8 8.7-4.7 0-8.9-1.7-11.8-4.8" fill="none" stroke="#ffffff" strokeWidth="4.3" strokeLinecap="round" strokeLinejoin="round" />
        {premium && (
          <>
            <path d="M48 10.5l1.7 4L53.8 16l-4.1 1.4L48 21.5l-1.7-4.1L42.2 16l4.1-1.5L48 10.5z" fill={`url(#ls-gold-${size}-${premium ? 'p' : 'n'})`} />
            <circle cx="50.5" cy="12.5" r="0.7" fill="#ffffff" fillOpacity="0.9" />
          </>
        )}
      </svg>
    </div>
  );
}

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [history, setHistory] = useState([]);
  const [financials, setFinancials] = useState([]);
  const [financialSettings, setFinancialSettings] = useState(null);
  const [approvals, setApprovals] = useState([]);
  const [oneTimeSales, setOneTimeSales] = useState([]);
  const [cashOutflows, setCashOutflows] = useState([]);
  const [cashOutflowsError, setCashOutflowsError] = useState('');

  const clearData = () => {
    setCompanies([]); setUsers([]); setProjects([]); setTickets([]);
    setHistory([]); setFinancials([]); setFinancialSettings(null); setApprovals([]); setOneTimeSales([]);
    setCashOutflows([]); setCashOutflowsError('');
  };

  const loadData = async (role = currentUser?.role) => {
    const endpoints = [
      ['companies', setCompanies], ['profiles', setUsers], ['projects', setProjects],
      ['tickets', setTickets], ['history', setHistory], ['financials', setFinancials],
      ['approvals', setApprovals], ['one_time_sales', setOneTimeSales],
    ];
    const results = await Promise.all(endpoints.map(async ([table, setter]) => {
      const result = await fetchSupabase(`/rest/v1/${table}?select=*`);
      if (!result.error) setter(result.data || []);
      else console.error(`Erro ao carregar ${table}:`, result.error);
      return result;
    }));

    const settingsRes = role === 'admin'
      ? await fetchSupabase('/rest/v1/rpc/ls_admin_read_financial_settings', { method:'POST', body:JSON.stringify({}) })
      : await fetchSupabase('/rest/v1/ls_financial_settings?id=eq.default&select=*');
    if (!settingsRes.error) setFinancialSettings(role === 'admin' ? (settingsRes.data || null) : (settingsRes.data?.[0] || null));
    else {
      setFinancialSettings(null);
      console.error('Erro ao carregar configurações financeiras:', settingsRes.error);
    }

    // Lançamentos internos: disponíveis exclusivamente aos administradores.
    let cashResult = { error: null };
    if (role === 'admin') {
      cashResult = await fetchSupabase('/rest/v1/ls_cash_outflows?select=*&order=occurred_on.desc,created_at.desc');
      if (cashResult.error) {
        setCashOutflowsError(cashResult.error.message || 'Falha ao carregar gastos e investimentos. Execute a migração SQL e confira as permissões.');
        setCashOutflows([]);
      } else {
        setCashOutflows(cashResult.data || []);
        setCashOutflowsError('');
      }
    } else {
      setCashOutflows([]);
      setCashOutflowsError('');
    }

    return results.every(r => !r.error) && !settingsRes.error && !cashResult.error;
  };

  const loadProfile = async (authUser) => {
    if (!authUser?.id) return null;
    const { data, error } = await supabase.from('profiles').select('*').eq('id', authUser.id).single();
    if (error) return null;
    setCurrentUser(data);
    return data;
  };

  useEffect(() => {
    applyLSBranding();
  }, []);

  useEffect(() => {
    let mounted = true;
    const boot = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!mounted) return;
      if (session?.user) {
        const profile = await loadProfile(session.user);
        if (profile) await loadData(profile.role);
      }
      setAuthLoading(false);
    };
    boot();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
        setAuthLoading(false);
        return;
      }
      if (event === 'SIGNED_OUT' || !session?.user) {
        setCurrentUser(null); clearData(); return;
      }
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        const profile = await loadProfile(session.user);
        if (profile) await loadData(profile.role);
      }
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  const login = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data?.user) return false;
    const profile = await loadProfile(data.user);
    if (!profile) { await supabase.auth.signOut(); return false; }
    await loadData(profile.role);
    return true;
  };

  const logout = async () => { await supabase.auth.signOut(); setCurrentUser(null); clearData(); };

  // Cadastro protegido pelo Supabase. O navegador nunca recebe a chave de serviço.
  const createManagedUser = async ({ name, email, password, role, companyId = null }) => {
    const { data: authData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !authData?.session?.access_token) {
      throw new Error('Sua sessão expirou. Entre novamente no Portal LS e tente outra vez.');
    }

    const { data, error } = await supabase.functions.invoke('admin-create-user', {
      body: { name: name.trim(), email: email.trim().toLowerCase(), password, role, companyId }
    });

    if (error) {
      const status = error.context?.status;
      let serverMessage = '';
      try {
        // FunctionsHttpError traz a Response em context; preserve o erro real do servidor.
        const payload = await error.context?.clone?.().json();
        serverMessage = String(payload?.error || payload?.message || '').trim();
      } catch (_) { /* sem JSON no corpo da resposta */ }
      console.error('admin-create-user:', { type: error.name, status, detail: serverMessage });

      if (error.name === 'FunctionsFetchError') {
        throw new Error('Não foi possível conectar à função admin-create-user. Confira se ela está publicada no projeto correto do Supabase e se responde ao OPTIONS (CORS). Consulte o Console do navegador e Edge Functions > Logs.');
      }
      if (status === 404) throw new Error('A função admin-create-user não foi encontrada neste projeto Supabase. É necessário publicá-la antes de criar administradores.');
      if (status === 401) throw new Error(serverMessage || 'Sessão inválida ou expirada. Faça login novamente.');
      if (status === 403) throw new Error(serverMessage || 'Somente um administrador autorizado pode criar outro administrador.');
      if (status === 409) throw new Error(serverMessage || 'Já existe uma conta cadastrada com este e-mail.');
      throw new Error(serverMessage || `Não foi possível criar o administrador${status ? ` (HTTP ${status})` : ''}. Verifique os registros da Edge Function.`);
    }
    if (data?.error) throw new Error(data.error);
    if (!data?.profile?.id) throw new Error('A função respondeu sem confirmar o cadastro do perfil. Verifique os registros no Supabase antes de tentar novamente.');
    return data;
  };

  const generateId = prefix => `${prefix}-${crypto.randomUUID().split('-')[0].toUpperCase()}`;

  const ctx = {
    currentUser, companies, setCompanies, users, setUsers, projects, setProjects,
    tickets, setTickets, history, setHistory, financials, setFinancials,
    financialSettings, setFinancialSettings, approvals, setApprovals, oneTimeSales, setOneTimeSales,
    cashOutflows, setCashOutflows, cashOutflowsError, fetchSupabase, createManagedUser, generateId,
    refreshData: loadData, logout, supabase,
  };

  if (authLoading) return <FullLoading />;
  if (passwordRecovery) return <ResetPasswordScreen onDone={async () => {
    setPasswordRecovery(false); await supabase.auth.signOut();
  }} />;

  return (
    <AppContext.Provider value={ctx}>
      {!currentUser ? <LoginScreen onLogin={login} /> : currentUser.role === 'admin' ? <AdminPortal /> : <ClientPortal />}
    </AppContext.Provider>
  );
}

function FullLoading() {
  return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white"><RefreshCw className="animate-spin mr-3"/> Carregando Portal LS...</div>;
}

function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async e => {
    e.preventDefault(); setLoading(true); setError(''); setMessage('');
    const ok = await onLogin(email.trim().toLowerCase(), password);
    if (!ok) setError('Não foi possível entrar. Confira e-mail e senha.');
    setLoading(false);
  };

  const recover = async () => {
    setError(''); setMessage('');
    if (!email.trim()) return setError('Digite seu e-mail primeiro.');
    setLoading(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: window.location.origin,
    });
    if (resetError) setError(resetError.message);
    else setMessage('Enviamos o link para redefinir sua senha.');
    setLoading(false);
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-950">
      <div className="relative hidden lg:flex overflow-hidden p-14 items-end">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,_#2563eb_0,_#0f172a_42%,_#020617_75%)]"/>
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-500/20 blur-3xl rounded-full"/>
        <div className="relative z-10 max-w-xl text-white">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-blue-400/30 bg-blue-400/10 text-blue-200 text-xs font-normal mb-6"><LSBrandMark size={16} className="rounded-lg"/> LS Tecnologia</div>
          <h1 className="text-5xl font-normal leading-tight tracking-tight">Tecnologia, execução e transparência em um só lugar.</h1>
          <p className="mt-6 text-slate-300 text-lg">Acompanhe projetos, aprovações, suporte e financeiro pelo Portal LS.</p>
        </div>
      </div>
      <div className="bg-slate-50 flex items-center justify-center p-5 sm:p-10">
        <form onSubmit={submit} className="w-full max-w-md bg-white border border-slate-200 rounded-[28px] shadow-2xl shadow-slate-900/10 p-7 sm:p-10">
          <LSBrandMark size={52} premium className="mb-7" />
          <h2 className="text-3xl font-normal text-slate-950">Portal LS</h2>
          <p className="text-slate-500 mt-2 mb-8">Área restrita para clientes e administradores.</p>
          {error && <Notice type="error">{error}</Notice>}
          {message && <Notice type="success">{message}</Notice>}
          <Field label="E-mail"><input className="input" type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></Field>
          <Field label="Senha"><input className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)} required /></Field>
          <button disabled={loading} className="btn-primary w-full mt-2">{loading ? 'Acessando...' : 'Entrar no Portal'}</button>
          <button type="button" onClick={recover} disabled={loading} className="w-full mt-4 text-sm font-normal text-blue-700 hover:text-blue-900">Esqueci minha senha</button>
        </form>
      </div>
      <GlobalStyles />
    </div>
  );
}

function ResetPasswordScreen({ onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async e => {
    e.preventDefault(); setError('');
    if (password.length < 8) return setError('Use pelo menos 8 caracteres.');
    if (password !== confirm) return setError('As senhas não coincidem.');
    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) { setError(updateError.message); setLoading(false); return; }
    await onDone();
  };

  return <div className="min-h-screen bg-slate-950 flex items-center justify-center p-5"><form onSubmit={submit} className="w-full max-w-md bg-white p-8 rounded-3xl">
    <h1 className="text-2xl font-normal">Criar nova senha</h1><p className="text-slate-500 mt-2 mb-6">Defina sua nova senha do Portal LS.</p>
    {error && <Notice type="error">{error}</Notice>}
    <Field label="Nova senha"><input className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)} /></Field>
    <Field label="Confirmar senha"><input className="input" type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} /></Field>
    <button disabled={loading} className="btn-primary w-full">{loading ? 'Salvando...' : 'Salvar nova senha'}</button>
    <GlobalStyles />
  </form></div>;
}

function PortalShell({ menu, currentView, setView, children, title }) {
  const { currentUser, logout } = useContext(AppContext);
  const [mobileOpen, setMobileOpen] = useState(false);
  const go = id => { setView(id); setMobileOpen(false); };
  return (
    <div className="portal-ui min-h-screen bg-[#f5f7fb] text-slate-900">
      <aside className={`fixed inset-y-0 left-0 z-40 w-72 bg-slate-950 text-white transform transition-transform duration-300 lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-20 px-6 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3"><LSBrandMark size={40} premium /><div><div className="font-normal tracking-tight">Portal LS</div><div className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Tecnologia</div></div></div>
          <button onClick={()=>setMobileOpen(false)} className="lg:hidden text-slate-400"><X/></button>
        </div>
        <nav className="p-4 space-y-1 overflow-y-auto h-[calc(100vh-160px)]">
          {menu.map(item => <button key={item.id} onClick={()=>go(item.id)} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-normal transition ${currentView===item.id?'bg-white text-slate-950 shadow-lg':'text-slate-400 hover:bg-white/5 hover:text-white'}`}><item.icon size={18}/>{item.label}{currentView===item.id&&<ChevronRight size={16} className="ml-auto"/>}</button>)}
        </nav>
        <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-white/10">
          <div className="px-3 pb-3 text-xs text-slate-500 truncate">{currentUser?.name}</div>
          <button onClick={logout} className="w-full flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 rounded-xl py-3 text-sm font-normal text-slate-300"><LogOut size={17}/> Sair</button>
        </div>
      </aside>
      {mobileOpen && <button aria-label="Fechar menu" className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden" onClick={()=>setMobileOpen(false)}/>} 
      <main className="lg:pl-72 min-h-screen">
        <header className="h-14 sm:h-20 sticky top-0 z-20 bg-white/85 backdrop-blur-xl border-b border-slate-200 flex items-center px-3 sm:px-6 lg:px-10">
          <button onClick={()=>setMobileOpen(true)} className="lg:hidden mr-3 w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center"><Menu size={20}/></button>
          <div><p className="text-[11px] uppercase tracking-[0.18em] font-normal text-blue-600">LS Tecnologia</p><h1 className="font-normal text-slate-950">{title}</h1></div>
        </header>
        <div className="p-3 sm:p-6 lg:p-10 max-w-[1600px] mx-auto">{children}</div>
      </main>
      <GlobalStyles />
    </div>
  );
}

function AdminPortal() {
  const [view, setView] = useState('dashboard');
  const menu = [
    {id:'dashboard',label:'Visão geral',icon:LayoutDashboard}, {id:'clients',label:'Clientes',icon:Users},
    {id:'projects',label:'Desenvolvimentos',icon:FolderKanban}, {id:'work-projects',label:'Projetos',icon:BriefcaseBusiness}, {id:'autoprime',label:'AutoPrime',icon:Gauge}, {id:'sales',label:'Vendas avulsas',icon:BadgeDollarSign}, {id:'financial',label:'Financeiro',icon:WalletCards},
    {id:'cash-outflows',label:'Gastos e investimentos',icon:Receipt},
    {id:'financial-settings',label:'Config. financeiro',icon:Settings},
    {id:'register-company',label:'Cadastrar cliente',icon:Building2},
    {id:'register-admin',label:'Cadastrar admin',icon:ShieldCheck},
  ];
  const titles = Object.fromEntries(menu.map(x=>[x.id,x.label]));
  const content = {
    dashboard:<AdminDashboard/>, clients:<AdminClients/>, projects:<AdminProjects/>, 'work-projects':<AdminWorkProjects/>, autoprime:<AdminAutoPrime/>, sales:<AdminOneTimeSales/>, financial:<AdminFinancial/>,
    'cash-outflows':<AdminCashOutflows/>,
    'financial-settings':<AdminFinancialSettings/>, 'register-company':<AdminRegisterCompany onDone={()=>setView('clients')}/>,
    'register-admin':<AdminRegisterAdmin/>,
  }[view];
  return <PortalShell menu={menu} currentView={view} setView={setView} title={titles[view]}>{content}</PortalShell>;
}

function AdminAutoPrime() {
  const { fetchSupabase } = useContext(AppContext);
  const [oficinas, setOficinas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('todos');
  const [lastLoad, setLastLoad] = useState(null);

  const loadMetrics = async () => {
    setLoading(true);
    setError('');
    const { data, error: loadError } = await fetchSupabase('/rest/v1/autoprime_metrics?select=*&order=workshop_name.asc');
    if (loadError) setError(loadError.message || 'Não foi possível carregar as métricas do AutoPrime.');
    else { setOficinas(data || []); setLastLoad(new Date()); }
    setLoading(false);
  };

  useEffect(() => { loadMetrics(); }, []);

  const getStatus = (o) => {
    if (o.pagamento_confirmado === true) return { key:'pago', label:'Pagamento confirmado', color:'bg-emerald-50 text-emerald-700' };
    const expires = o.subscription_expires_at ? new Date(o.subscription_expires_at).getTime() : null;
    if (o.subscription_status === 'Inativa' || (expires !== null && Number.isFinite(expires) && expires <= Date.now()))
      return { key:'expirado', label:'Inativo / expirado', color:'bg-red-50 text-red-700' };
    if (o.subscription_status === 'Trial') return { key:'teste', label:'Em teste', color:'bg-amber-50 text-amber-700' };
    if (o.subscription_status === 'Ativa') return { key:'verificar', label:'Ativa sem pagamento confirmado', color:'bg-sky-50 text-sky-700' };
    return { key:'verificar', label:'Verificar situação', color:'bg-slate-100 text-slate-700' };
  };

  const totais = useMemo(() => ({
    cadastros: oficinas.length,
    pagos: oficinas.filter(o => o.pagamento_confirmado === true).length,
    emTeste: oficinas.filter(o => getStatus(o).key === 'teste').length,
    naoUsaram: oficinas.filter(o => Number(o.total_orcamentos || 0) === 0).length,
    semUsoEmTeste: oficinas.filter(o => getStatus(o).key === 'teste' && Number(o.total_orcamentos || 0) === 0).length,
    orcamentos: oficinas.reduce((s,o)=>s+Number(o.total_orcamentos || 0),0),
  }), [oficinas]);

  const statusColors = { pago:'#10b981', teste:'#f59e0b', expirado:'#ef4444', verificar:'#64748b' };
  const statusNames = { pago:'Pagamento confirmado', teste:'Em teste', expirado:'Inativa / expirada', verificar:'Verificar' };
  const statusChart = Object.keys(statusNames).map(key => ({
    name: statusNames[key], value: oficinas.filter(o => getStatus(o).key === key).length, color: statusColors[key]
  })).filter(x => x.value > 0);
  const budgetsChart = [...oficinas]
    .filter(o => Number(o.total_orcamentos || 0) > 0)
    .sort((a,b) => Number(b.total_orcamentos || 0) - Number(a.total_orcamentos || 0))
    .slice(0, 7)
    .map(o => ({ name: (o.workshop_name || 'Sem nome').trim().slice(0,20), orcamentos:Number(o.total_orcamentos || 0) }));

  const filtered = oficinas.filter(o => {
    const query = search.trim().toLocaleLowerCase('pt-BR');
    const found = !query || [o.workshop_name, o.email, o.phone, o.tenant_id].some(v => String(v || '').toLocaleLowerCase('pt-BR').includes(query));
    const status = getStatus(o).key;
    return found && (filter === 'todos' || (filter === 'sem_orcamento' ? Number(o.total_orcamentos || 0) === 0 : status === filter));
  });

  return <div className="space-y-5">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div><h2 className="page-title">AutoPrime</h2><p className="page-subtitle">Cadastros, pagamentos e primeiro orçamento das oficinas.</p></div>
      <button type="button" onClick={loadMetrics} disabled={loading} className="mini-btn mini-btn-primary flex items-center gap-2 self-start"><RefreshCw size={15} className={loading?'animate-spin':''}/> Atualizar dados</button>
    </div>
    {error && <Notice type="error">{error}</Notice>}
    <div className="grid grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-4">
      <Metric icon={Users} label="Oficinas cadastradas" value={totais.cadastros}/>
      <Metric icon={CheckCircle2} label="Pagamento confirmado" value={totais.pagos}/>
      <Metric icon={Clock3} label="Em teste vigente" value={totais.emTeste}/>
      <Metric icon={AlertCircle} label="Em teste sem orçamento" value={totais.semUsoEmTeste}/>
      <Metric icon={FileText} label="Sem orçamento (total)" value={totais.naoUsaram}/>
      <Metric icon={Receipt} label="Orçamentos criados" value={totais.orcamentos}/>
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 sm:gap-5">
      <div className="card p-4 sm:p-6">
        <h3 className="text-base font-medium text-slate-900">Situação das oficinas</h3>
        <p className="text-xs text-slate-500 mt-1">Distribuição dos cadastros por situação</p>
        {statusChart.length === 0 ? <p className="py-12 text-center text-sm text-slate-400">Sem dados para exibir.</p> : <>
          <div className="h-56 sm:h-64"><MeasuredChart>
            <PieChart><Pie data={statusChart} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius="52%" outerRadius="77%" paddingAngle={3}>
              {statusChart.map(d => <Cell key={d.name} fill={d.color}/>)}
            </Pie><RechartsTooltip formatter={(value, name) => [value, name]}/></PieChart>
          </MeasuredChart></div>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-slate-600">{statusChart.map(d => <span key={d.name} className="inline-flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{backgroundColor:d.color}}/>{d.name}: {d.value}</span>)}</div>
        </>}
      </div>
      <div className="card p-4 sm:p-6">
        <h3 className="text-base font-medium text-slate-900">Orçamentos por oficina</h3>
        <p className="text-xs text-slate-500 mt-1">Até 7 oficinas com maior volume de orçamentos</p>
        {budgetsChart.length === 0 ? <p className="py-12 text-center text-sm text-slate-400">Nenhum orçamento registrado.</p> :
          <div className="h-64 sm:h-72 mt-3"><MeasuredChart>
            <BarChart data={budgetsChart} layout="vertical" margin={{ top: 5, right: 20, left: 8, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0"/>
              <XAxis type="number" allowDecimals={false} tick={{fontSize:11}}/>
              <YAxis type="category" dataKey="name" width={115} tick={{fontSize:10}}/>
              <RechartsTooltip formatter={v => [v, 'Orçamentos']}/>
              <Bar dataKey="orcamentos" fill="#2563eb" radius={[0,6,6,0]} maxBarSize={25}/>
            </BarChart>
          </MeasuredChart></div>}
      </div>
    </div>
    <div className="card p-4 sm:p-6 space-y-3">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
        <h3 className="font-medium text-slate-900">Oficinas e ativação</h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <input className="input compact-input" aria-label="Buscar oficinas" placeholder="Buscar oficina, e-mail ou telefone" value={search} onChange={e=>setSearch(e.target.value)}/>
          <select className="input compact-input" aria-label="Filtrar oficinas" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="todos">Todas</option><option value="teste">Em teste</option><option value="pago">Pagamento confirmado</option><option value="sem_orcamento">Sem orçamento</option><option value="expirado">Inativas / expiradas</option><option value="verificar">Verificar situação</option>
          </select>
        </div>
      </div>
      <p className="text-xs text-slate-500">Atualização automática do n8n: a cada hora. Última consulta: {lastLoad ? lastLoad.toLocaleString('pt-BR') : '—'}. Confirmação de pagamento não equivale necessariamente a assinatura recorrente vigente.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-3 pr-4">Oficina</th><th className="py-3 pr-4">Situação</th><th className="py-3 pr-4">Orçamentos</th><th className="py-3 pr-4">Primeiro orçamento</th><th className="py-3">Fim do acesso</th></tr></thead>
          <tbody>{filtered.map(o => {
            const status = getStatus(o);
            return <tr key={o.tenant_id} className="border-b border-slate-100 last:border-0 align-top">
              <td className="py-3 pr-4"><div className="font-medium text-slate-900">{o.workshop_name || 'Oficina sem nome'}</div><div className="text-slate-500 text-xs break-all">{o.email || o.phone || 'Sem contato'}</div></td>
              <td className="py-3 pr-4"><span className={`inline-flex rounded-full px-2 py-1 text-xs ${status.color}`}>{status.label}</span></td>
              <td className="py-3 pr-4">{Number(o.total_orcamentos || 0)}</td>
              <td className="py-3 pr-4">{dateBR(o.primeiro_orcamento)}</td>
              <td className="py-3">{dateBR(o.subscription_expires_at)}</td>
            </tr>;
          })}</tbody>
        </table>
        {!loading && filtered.length === 0 && <div className="py-6 text-center text-sm text-slate-500">Nenhuma oficina encontrada.</div>}
        {loading && <div className="py-6 text-center text-sm text-slate-500">Carregando métricas...</div>}
      </div>
    </div>
    <p className="text-xs text-slate-500">A identificação de quem concluiu os 3 dias grátis sem usar o sistema depende de cadastro e vencimento consistentes. Não iniciamos mensagens automáticas pela Manuella neste painel.</p>
  </div>;
}

function AdminDashboard() {
  const { companies, projects, financials, oneTimeSales, cashOutflows, cashOutflowsError } = useContext(AppContext);
  const pending = financials.filter(f => f.status === 'pending');
  const inReview = financials.filter(f => f.status === 'in_review');
  const openFinancials = financials.filter(f => f.status === 'pending' || f.status === 'in_review');
  const overdue = pending.filter(f => f.dueDate && new Date(`${f.dueDate}T23:59:59`) < new Date());
  const avulsoReceivedMonth = oneTimeSales
    .filter(s => Number(s.paidAmount || 0) > 0 && isInPeriod(s.paidAt, localMonth()))
    .reduce((total, sale) => total + Number(sale.paidAmount || 0), 0);
  const receivedMonth = calculateGrossReceived({ financials, projects, companies, oneTimeSales }, localMonth());
  const monthOutflows = summarizeCashOutflows(cashOutflows, localMonth());
  const netReceivedMonth = receivedMonth - monthOutflows.total;
  const salesReceivable = oneTimeSales.reduce((total, sale) =>
    total + Math.max(0, Number(sale.amount || 0) - Number(sale.paidAmount || 0)), 0);
  const toReceive = openFinancials.reduce((s, f) => s + Number(f.amount || 0), 0) + salesReceivable;
  const waitingClient = projects.filter(p => p.stage === 'waiting_client').length;
  const activeProjects = projects.filter(p => p.status !== 'closed');
  const averageProgress = Math.round(projects.length ? projects.reduce((s,p) => s + Number(p.progress || 0), 0) / projects.length : 0);

  const COLORS = ['#2563eb', '#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b'];
  const companiesData = companies.map((c, i) => ({ name: c.name, value: 1, color: COLORS[i % COLORS.length] }));
  const projectsData = companies.map((c, i) => ({
    name: c.name,
    value: projects.filter(p => p.companyId === c.id).length,
    color: COLORS[i % COLORS.length],
  })).filter(x => x.value > 0);
  const progressData = projects.length ? [
    { name: 'Concluído', value: averageProgress, color: COLORS[0] },
    { name: 'Restante', value: Math.max(0, 100 - averageProgress), color: COLORS[7] },
  ] : [];

  const ChartCard = ({ title, total, data, empty }) => (
    <div className="card dashboard-chart-card p-3 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div>
          <p className="text-sm text-slate-500">{title}</p>
          <p className="text-2xl text-slate-950 mt-1">{total}</p>
        </div>
      </div>
      <div className="h-32 sm:h-52">
        {data.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-400">{empty}</div>
        ) : (
          <MeasuredChart>
            <PieChart>
              <Pie data={data} cx="50%" cy="50%" innerRadius="43%" outerRadius="69%" paddingAngle={3} dataKey="value" nameKey="name">
                {data.map((entry, index) => <Cell key={`${entry.name}-${index}`} fill={entry.color} />)}
              </Pie>
              <RechartsTooltip formatter={(value, name) => [value, name]} />
            </PieChart>
          </MeasuredChart>
        )}
      </div>
    </div>
  );

  return <div className="dashboard-root space-y-4 sm:space-y-8">
    <section className="dashboard-heading">
      <h2 className="text-3xl tracking-tight text-slate-950">Operação LS</h2>
      <p className="text-slate-500 mt-1">Clientes, desenvolvimentos e financeiro em uma única visão.</p>
    </section>

    <div className="dashboard-metrics grid grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-5">
      <Metric icon={Building2} label="Clientes" value={companies.length}/>
      <Metric icon={FolderKanban} label="Projetos ativos" value={activeProjects.length}/>
      <Metric icon={Clock3} label="Aguardando cliente" value={waitingClient}/>
      <Metric icon={CircleDollarSign} label="A receber" value={money(toReceive)}/>
       <Metric icon={Banknote} label="Recebido bruto no mês" value={money(receivedMonth)}/>
       <Metric icon={Receipt} label="Gastos do mês" value={cashOutflowsError ? '—' : money(monthOutflows.expenses)}/>
       <Metric icon={WalletCards} label="Investimentos do mês" value={cashOutflowsError ? '—' : money(monthOutflows.investments)}/>
       <Metric icon={CircleDollarSign} label="Saldo líquido do mês" value={cashOutflowsError ? '—' : money(netReceivedMonth)}/>
       <Metric icon={BadgeDollarSign} label="Vendas avulsas recebidas" value={money(avulsoReceivedMonth)}/>
      <Metric icon={AlertCircle} label="Vencidos" value={overdue.length}/>
      <Metric icon={Receipt} label="Em análise" value={inReview.length}/>
      <Metric icon={Gauge} label="Progresso médio" value={`${averageProgress}%`}/>
    </div>

    {cashOutflowsError && <Notice type="error">Não foi possível calcular o saldo líquido: {cashOutflowsError}</Notice>}
    <p className="text-[11px] text-slate-500">Saldo líquido do mês = valores recebidos no mês − gastos − investimentos lançados no mês. Não representa o saldo bancário inicial.</p>

    <div className="dashboard-charts grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-5">
      <ChartCard title="Empresas atendidas" total={companies.length} data={companiesData} empty="Nenhum cliente cadastrado." />
      <ChartCard title="Projetos por cliente" total={projects.length} data={projectsData} empty="Nenhum projeto cadastrado." />
      <ChartCard title="Progresso médio" total={`${averageProgress}%`} data={progressData} empty="Nenhum projeto cadastrado." />
    </div>

    <div className="dashboard-panels grid xl:grid-cols-2 gap-4 sm:gap-6">
      <Panel title="Desenvolvimentos em andamento" icon={FolderKanban}>
        {activeProjects.length === 0 ? <p className="text-sm text-slate-400">Nenhum desenvolvimento ativo.</p> :
          <div className="space-y-4">{activeProjects.slice(0,6).map(p => <ProjectCompact key={p.id} p={p} company={companies.find(c => c.id === p.companyId)}/>)}</div>}
      </Panel>
      <Panel title="Financeiro prioritário" icon={Receipt}>
        {openFinancials.length === 0 ? <p className="text-sm text-slate-400">Nenhuma cobrança em aberto.</p> :
          <div className="space-y-3">{[...openFinancials].sort((a,b) => {
            if (a.status === 'in_review' && b.status !== 'in_review') return -1;
            if (a.status !== 'in_review' && b.status === 'in_review') return 1;
            return new Date(a.dueDate) - new Date(b.dueDate);
          }).slice(0,6).map(f =>
            <div key={f.id} className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50">
              <div><div className="text-slate-800">{companies.find(c => c.id === f.companyId)?.name || 'Cliente'}</div><div className="text-xs text-slate-500 mt-1">{f.description} • {dateBR(f.dueDate)}</div></div>
              <div className="flex items-center gap-3"><PaymentStatus status={f.status}/><div className="text-slate-950 whitespace-nowrap">{money(f.amount)}</div></div>
            </div>)}
          </div>}
      </Panel>
    </div>
  </div>;
}

function AdminClients() {
  const { companies, projects, financials, fetchSupabase, setCompanies } = useContext(AppContext);
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState('oldest');
  const [expandedId, setExpandedId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [companyForm, setCompanyForm] = useState({
    name:'',
    cnpj:'',
    clientName:'',
    phone:'',
    responsible:'',
    email:'',
    product:'',
    paymentPlan:''
  });
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [message, setMessage] = useState('');

  const indexedCompanies = companies.map((company, index) => ({
    company,
    originalIndex: index
  }));

  const filtered = indexedCompanies
    .filter(({ company:c }) => {
      const q = search.toLowerCase().trim();
      if (!q) return true;
      return [
        c.name,
        c.cnpj,
        c.clientName,
        c.phone,
        c.responsible,
        c.email,
        c.product,
        c.id,
        c.paymentPlan
      ].filter(Boolean).some(v => String(v).toLowerCase().includes(q));
    })
    .sort((a, b) =>
      sortOrder === 'newest'
        ? b.originalIndex - a.originalIndex
        : a.originalIndex - b.originalIndex
    )
    .map(item => item.company);

  const beginEdit = c => {
    setEditingId(c.id);
    setExpandedId(c.id);
    setMessage('');
    setCompanyForm({
      name:c.name||'',
      cnpj:c.cnpj||'',
      clientName:c.clientName||'',
      phone:c.phone||'',
      responsible:c.responsible||'',
      email:c.email||'',
      product:c.product||'',
      paymentPlan:c.paymentPlan||''
    });
  };

  const save = async c => {
    setSaving(true);
    setMessage('');
    try {
      const updates = {
        name: companyForm.name.trim(),
        cnpj: companyForm.cnpj.trim() || null,
        clientName: companyForm.clientName.trim() || null,
        phone: companyForm.phone.replace(/\D/g, '') || null,
        responsible: companyForm.responsible.trim() || null,
        email: companyForm.email.trim().toLowerCase() || null,
        product: companyForm.product || null,
        paymentPlan: companyForm.paymentPlan.trim() || null
      };

      const cr = await fetchSupabase(
        `/rest/v1/companies?id=eq.${encodeURIComponent(c.id)}`,
        { method:'PATCH', body:JSON.stringify(updates) }
      );

      if (cr.error) {
        throw new Error(cr.error.message || 'Não foi possível atualizar o cliente.');
      }

      setCompanies(prev =>
        prev.map(x => x.id === c.id ? { ...x, ...updates } : x)
      );

      setEditingId(null);
      setMessage('Informações atualizadas com sucesso.');
    } catch(err) {
      setMessage(err.message || 'Erro ao salvar alterações.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async c => {
    const ok = confirm(
      `Excluir o cliente "${c.name}"?\n\nEssa ação remove o cadastro do cliente do Portal LS e não pode ser desfeita.`
    );
    if (!ok) return;

    setDeletingId(c.id);
    setMessage('');

    try {
      const r = await fetchSupabase(
        `/rest/v1/companies?id=eq.${encodeURIComponent(c.id)}`,
        { method:'DELETE' }
      );

      if (r.error) {
        throw new Error(
          r.error.message ||
          'Este cliente possui projetos, cobranças ou outros vínculos e não pôde ser excluído.'
        );
      }

      setCompanies(x => x.filter(company => company.id !== c.id));
      if (expandedId === c.id) setExpandedId(null);
      if (editingId === c.id) setEditingId(null);
      setMessage(`Cliente ${c.name} excluído com sucesso.`);
    } catch (err) {
      alert(err.message || 'Não foi possível excluir o cliente.');
    } finally {
      setDeletingId(null);
    }
  };

  const toggleExpand = id => {
    if (editingId === id) return;
    setExpandedId(current => current === id ? null : id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
        <div>
          <h2 className="page-title">Clientes</h2>
          <p className="page-subtitle">
            Lista compacta. Clique em um cliente para visualizar todas as informações.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 w-full xl:w-auto">
          <SearchBox value={search} onChange={setSearch}/>

          <select
            className="input compact-input sm:w-40"
            value={sortOrder}
            onChange={e => setSortOrder(e.target.value)}
            aria-label="Ordenar clientes"
          >
            <option value="oldest">Mais antigo</option>
            <option value="newest">Mais novo</option>
          </select>
        </div>
      </div>

      {message && (
        <Notice type={message.includes('sucesso') ? 'success' : 'error'}>
          {message}
        </Notice>
      )}

      <div className="space-y-2">
        {filtered.map(c => {
          const clientProjects = projects.filter(p => p.companyId === c.id);
          const clientFinancials = financials.filter(f => f.companyId === c.id);

          const installmentAmounts = clientFinancials
            .map(f => Number(f.amount || 0))
            .filter(v => Number.isFinite(v));
          const sameInstallmentAmount = installmentAmounts.length > 0 && installmentAmounts.every(v => v === installmentAmounts[0]);
          const derivedPaymentPlan = c.paymentPlan || (
            clientFinancials.length > 0
              ? sameInstallmentAmount
                ? `${clientFinancials.length}x de ${money(installmentAmounts[0])}`
                : `${clientFinancials.length} parcelas`
              : 'Não definido'
          );

          const pendingInstallmentsAmount = clientFinancials
            .filter(f => f.status === 'pending' || f.status === 'in_review')
            .reduce((s,f) => s + Number(f.amount || 0), 0);

          const paidInstallmentsAmount = clientFinancials
            .filter(f => f.status === 'paid')
            .reduce((s,f) => s + Number(f.amount || 0), 0);

          const developmentAmount = Number(c.developmentAmount || 0);
          const developmentPaidAmount = Number(c.developmentPaidAmount || 0);
          const developmentBalance = Math.max(
            developmentAmount - developmentPaidAmount,
            0
          );

          const openAmount = pendingInstallmentsAmount + developmentBalance;
          const paidAmount = paidInstallmentsAmount + developmentPaidAmount;

          const isEditing = editingId === c.id;
          const isExpanded = expandedId === c.id;

          return (
            <article
              key={c.id}
              className={`card compact-card overflow-hidden transition-all ${
                isExpanded ? 'ring-1 ring-blue-100' : ''
              }`}
            >
              <div
                className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-slate-50/70 transition-colors"
                onClick={() => toggleExpand(c.id)}
              >
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center flex-none">
                  <Building2 size={15}/>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] text-slate-900 truncate">
                      {c.name}
                    </span>
                    {c.product && (
                      <span className="status status-info hidden sm:inline-flex">
                        {c.product}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-slate-400 mt-0.5">
                    <span>{c.cnpj || 'Sem CNPJ/CPF'}</span>
                    <span>{c.responsible || c.clientName || 'Sem responsável'}</span>
                    <span>{c.phone || 'Sem telefone'}</span>
                  </div>
                </div>

                <div className="hidden md:grid grid-cols-3 gap-4 text-right flex-none">
                  <div>
                    <div className="text-[8px] uppercase tracking-wider text-slate-400">Projetos</div>
                    <div className="text-[10px] text-slate-700 mt-0.5">{clientProjects.length}</div>
                  </div>

                  <div>
                    <div className="text-[8px] uppercase tracking-wider text-slate-400">A receber</div>
                    <div className="text-[10px] text-slate-700 mt-0.5">{money(openAmount)}</div>
                  </div>

                  <div>
                    <div className="text-[8px] uppercase tracking-wider text-slate-400">Recebido</div>
                    <div className="text-[10px] text-slate-700 mt-0.5">{money(paidAmount)}</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    toggleExpand(c.id);
                  }}
                  className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-400 hover:bg-slate-50 flex-none"
                  aria-label={isExpanded ? 'Recolher cliente' : 'Expandir cliente'}
                >
                  {isExpanded ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
                </button>
              </div>

              {isExpanded && (
                <div className="border-t border-slate-100 px-4 py-4 bg-white">
                  {isEditing ? (
                    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-2">
                      <Field label="Empresa">
                        <input
                          className="input compact-input"
                          value={companyForm.name}
                          onChange={e => setCompanyForm(f => ({...f,name:e.target.value}))}
                        />
                      </Field>

                      <Field label="CNPJ / CPF">
                        <input
                          className="input compact-input"
                          value={companyForm.cnpj}
                          onChange={e => setCompanyForm(f => ({...f,cnpj:e.target.value}))}
                        />
                      </Field>

                      <Field label="Nome">
                        <input
                          className="input compact-input"
                          value={companyForm.clientName}
                          onChange={e => setCompanyForm(f => ({...f,clientName:e.target.value}))}
                        />
                      </Field>

                      <Field label="Telefone">
                        <input
                          className="input compact-input"
                          inputMode="tel"
                          value={companyForm.phone}
                          onChange={e => setCompanyForm(f => ({...f,phone:e.target.value}))}
                        />
                      </Field>

                      <Field label="Responsável">
                        <input
                          className="input compact-input"
                          value={companyForm.responsible}
                          onChange={e => setCompanyForm(f => ({...f,responsible:e.target.value}))}
                        />
                      </Field>

                      <Field label="E-mail">
                        <input
                          className="input compact-input"
                          type="email"
                          value={companyForm.email}
                          onChange={e => setCompanyForm(f => ({...f,email:e.target.value}))}
                        />
                      </Field>

                      <Field label="Produto">
                        <select
                          className="input compact-input"
                          value={companyForm.product}
                          onChange={e => setCompanyForm(f => ({...f,product:e.target.value}))}
                        >
                          <option value="">Selecione...</option>
                          <option value="Automação">Automação</option>
                          <option value="Sistema">Sistema</option>
                          <option value="Aplicativo">Aplicativo</option>
                        </select>
                      </Field>

                      <Field label="Plano de pagamento">
                        <input
                          className="input compact-input"
                          value={companyForm.paymentPlan}
                          onChange={e => setCompanyForm(f => ({...f,paymentPlan:e.target.value}))}
                        />
                      </Field>

                      <div className="sm:col-span-2 xl:col-span-4 flex justify-between gap-2 mt-1 pt-3 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => remove(c)}
                          disabled={deletingId === c.id}
                          className="mini-btn mini-btn-danger"
                        >
                          {deletingId === c.id ? 'Excluindo...' : 'Excluir cliente'}
                        </button>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="mini-btn"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => save(c)}
                            className="mini-btn mini-btn-primary"
                          >
                            {saving ? 'Salvando...' : 'Salvar'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
                        <div className="mini-card">
                          <span>CNPJ / CPF</span>
                          <b>{c.cnpj || 'Não informado'}</b>
                        </div>

                        <div className="mini-card">
                          <span>Nome</span>
                          <b>{c.clientName || 'Não informado'}</b>
                        </div>

                        <div className="mini-card">
                          <span>Telefone</span>
                          <b>{c.phone || 'Não informado'}</b>
                        </div>

                        <div className="mini-card">
                          <span>Responsável</span>
                          <b>{c.responsible || 'Não informado'}</b>
                        </div>

                        <div className="mini-card sm:col-span-2">
                          <span>E-mail</span>
                          <b>{c.email || 'Não informado'}</b>
                        </div>

                        <div className="mini-card">
                          <span>Produto</span>
                          <b>{c.product || 'Não definido'}</b>
                        </div>

                        <div className="mini-card">
                          <span>Projetos</span>
                          <b>{clientProjects.length}</b>
                        </div>

                        <div className="mini-card">
                          <span>A receber</span>
                          <b>{money(openAmount)}</b>
                        </div>

                        <div className="mini-card">
                          <span>Recebido</span>
                          <b>{money(paidAmount)}</b>
                        </div>

                        <div className="mini-card sm:col-span-2">
                          <span>Plano de pagamento</span>
                          <b>{derivedPaymentPlan}</b>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-3 pt-3 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => remove(c)}
                          disabled={deletingId === c.id}
                          className="mini-btn mini-btn-danger"
                        >
                          {deletingId === c.id ? 'Excluindo...' : 'Excluir cliente'}
                        </button>

                        <button
                          type="button"
                          onClick={() => beginEdit(c)}
                          className="mini-btn mini-btn-primary"
                        >
                          Editar informações
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <Empty title="Nenhum cliente encontrado" text="Tente outro termo de busca."/>
      )}
    </div>
  );
}

function InfoLine({ label, value }) {
  return <div className="flex gap-2"><span className="text-slate-400 min-w-20">{label}</span><span className="text-slate-700 break-all">{value}</span></div>;
}

function AdminRegisterCompany({ onDone }) {
  const { setCompanies, fetchSupabase, generateId } = useContext(AppContext);

  const [form, setForm] = useState({
    name:'',
    cnpj:'',
    clientName:'',
    phone:'',
    responsible:'',
    email:'',
    product:''
  });

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');

  const change = (k,v) => setForm(f => ({...f,[k]:v}));

  const submit = async e => {
    e.preventDefault();
    setLoading(true);
    setMsg('');

    const id = generateId('CMP');

    const company = {
      id,
      name: form.name.trim(),
      cnpj: form.cnpj.trim() || null,
      clientName: form.clientName.trim() || null,
      phone: form.phone.replace(/\D/g, '') || null,
      responsible: form.responsible.trim() || null,
      email: form.email.trim().toLowerCase() || null,
      product: form.product || null
    };

    try {
      const cr = await fetchSupabase('/rest/v1/companies', {
        method:'POST',
        body:JSON.stringify(company)
      });

      if (cr.error) {
        throw new Error(cr.error.message || 'Erro ao cadastrar cliente.');
      }

      setCompanies(x => [...x, company]);
      setMsg('Cliente cadastrado com sucesso.');

      setForm({
        name:'',
        cnpj:'',
        clientName:'',
        phone:'',
        responsible:'',
        email:'',
        product:''
      });

      setTimeout(() => onDone?.(), 700);
    } catch(err) {
      setMsg(err.message || 'Não foi possível cadastrar o cliente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <div className="card p-5 sm:p-6">
        <h2 className="text-lg font-normal">Cadastrar cliente</h2>
        <p className="text-[11px] text-slate-500 mt-1 mb-5">
          Cadastre os dados comerciais do cliente e o produto contratado.
        </p>

        {msg && <Notice>{msg}</Notice>}

        <form onSubmit={submit} className="grid sm:grid-cols-2 gap-3">
          <Field label="Empresa">
            <input
              className="input compact-input"
              value={form.name}
              onChange={e => change('name',e.target.value)}
              required
            />
          </Field>

          <Field label="CNPJ / CPF">
            <input
              className="input compact-input"
              value={form.cnpj}
              onChange={e => change('cnpj',e.target.value)}
            />
          </Field>

          <Field label="Nome">
            <input
              className="input compact-input"
              value={form.clientName}
              onChange={e => change('clientName',e.target.value)}
            />
          </Field>

          <Field label="Telefone">
            <input
              className="input compact-input"
              inputMode="tel"
              value={form.phone}
              onChange={e => change('phone',e.target.value)}
              placeholder="5511999999999"
            />
          </Field>

          <Field label="Responsável">
            <input
              className="input compact-input"
              value={form.responsible}
              onChange={e => change('responsible',e.target.value)}
            />
          </Field>

          <Field label="E-mail">
            <input
              className="input compact-input"
              type="email"
              value={form.email}
              onChange={e => change('email',e.target.value)}
            />
          </Field>

          <Field label="Produto contratado">
            <select
              className="input compact-input"
              value={form.product}
              onChange={e => change('product',e.target.value)}
              required
            >
              <option value="">Selecione...</option>
              <option value="Automação">Automação</option>
              <option value="Sistema">Sistema</option>
              <option value="Aplicativo">Aplicativo</option>
            </select>
          </Field>

          <div className="sm:col-span-2 pt-1">
            <button disabled={loading} className="btn-primary">
              {loading ? 'Salvando...' : 'Cadastrar cliente'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AdminRegisterAdmin() {
  const { setUsers, createManagedUser } = useContext(AppContext);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', type: 'info' });
  const change = (key, value) => setF(previous => ({ ...previous, [key]: value }));

  const submit = async event => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setMessage({ text: '', type: 'info' });
    try {
      const result = await createManagedUser({ ...f, role: 'admin' });
      if (result.profile) {
        setUsers(previous => previous.some(u => u.id === result.profile.id)
          ? previous.map(u => u.id === result.profile.id ? result.profile : u)
          : [...previous, result.profile]);
      }
      setMessage({ text: 'Administrador criado com sucesso. O novo usuário já pode acessar o Portal LS com as credenciais cadastradas.', type: 'success' });
      setF({ name: '', email: '', password: '' });
    } catch (error) {
      setMessage({ text: error.message || 'Não foi possível criar o administrador.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return <div className="max-w-2xl card p-8">
    <h2 className="text-2xl font-normal mb-2">Novo administrador</h2>
    <p className="text-sm text-slate-500 mb-6">O novo administrador terá acesso às áreas administrativas e financeiras do portal.</p>
    {message.text && <Notice type={message.type}>{message.text}</Notice>}
    <form onSubmit={submit} className="space-y-4">
      <Field label="Nome"><input className="input" value={f.name} onChange={e => change('name', e.target.value)} required /></Field>
      <Field label="E-mail"><input className="input" type="email" value={f.email} onChange={e => change('email', e.target.value)} required /></Field>
      <Field label="Senha temporária"><input className="input" type="password" minLength={8} value={f.password} onChange={e => change('password', e.target.value)} autoComplete="new-password" required /></Field>
      <button className="btn-primary" disabled={loading}>{loading ? 'Criando...' : 'Criar administrador'}</button>
    </form>
  </div>;
}

// Área interna de gestão de projetos da LS.
// Independente de `projects` (Desenvolvimentos), utilizado pelo portal do cliente e pelo financeiro.
const WORK_PROJECT_STATUSES = [
  ['planning', 'Planejamento'],
  ['in_progress', 'Em andamento'],
  ['waiting', 'Aguardando retorno'],
  ['paused', 'Pausado'],
  ['completed', 'Concluído'],
  ['cancelled', 'Cancelado'],
];
const WORK_SERVICE_TYPES = [
  'Desenvolvimento de aplicativo', 'Automação / IA', 'Site / landing page',
  'Impressão 3D', 'Design', 'Integração de sistemas', 'Consultoria', 'Outro',
];
const WORK_STATUS_NAME = Object.fromEntries(WORK_PROJECT_STATUSES);
const WORK_PHOTO_BUCKET = 'ls-project-photos';
const WORK_MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const WORK_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const workFormEmpty = (parent = null) => ({
  name: '', client_name: parent?.client_name || '',
  service_type: parent?.service_type || 'Desenvolvimento de aplicativo',
  description: '', next_step: '', start_date: localDate(), due_date: '',
  budget: '', progress: 0, status: 'planning', parent_id: parent?.id || null,
});
const workMoneyValue = value => {
  const raw = String(value ?? '').replace(/R\$|\s/g, '').trim();
  if (!raw) return 0;
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  return Number(normalized);
};
const workProgress = (project, records) => {
  const children = records.filter(p => p.parent_id === project.id && p.status !== 'cancelled');
  const val = children.length
    ? children.reduce((total, child) => total + Number(child.progress || 0), 0) / children.length
    : Number(project.progress || 0);
  return Math.max(0, Math.min(100, Math.round(val)));
};
const workIsOverdue = p => p.status !== 'completed' && p.status !== 'cancelled' &&
  !!p.due_date && p.due_date < localDate();

function WorkStatus({status}) {
  const classes = {
    planning:'bg-slate-100 text-slate-600',
    in_progress:'bg-blue-50 text-blue-700',
    waiting:'bg-amber-50 text-amber-700',
    paused:'bg-orange-50 text-orange-700',
    completed:'bg-emerald-50 text-emerald-700',
    cancelled:'bg-rose-50 text-rose-700',
  };
  return <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] whitespace-nowrap ${classes[status] || classes.planning}`}>
    {WORK_STATUS_NAME[status] || 'Planejamento'}
  </span>;
}

function AdminWorkProjects() {
  const { supabase, currentUser, companies } = useContext(AppContext);
  const [records, setRecords] = useState([]);
  const [comments, setComments] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [imageUrls, setImageUrls] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(workFormEmpty());
  const [commentText, setCommentText] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [commentBusy, setCommentBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState('');

  const loadAll = async () => {
    const [projectResult, commentResult, photoResult] = await Promise.all([
      supabase.from('ls_work_projects').select('*').order('created_at', { ascending: false }),
      supabase.from('ls_work_project_comments').select('*').order('created_at', { ascending: false }),
      supabase.from('ls_work_project_photos').select('*').order('created_at', { ascending: false }),
    ]);
    const failure = projectResult.error || commentResult.error || photoResult.error;
    if (failure) throw new Error(`${failure.message || 'Não foi possível carregar os projetos.'} Verifique a migração SQL e as permissões de administrador.`);
    setRecords(projectResult.data || []);
    setComments(commentResult.data || []);
    setPhotos(photoResult.data || []);
  };

  useEffect(() => {
    let active = true;
    const start = async () => {
      setLoading(true);
      try {
        // Os dados são exclusivos do administrativo, sem alterar a lista de Desenvolvimentos.
        await loadAll();
        if (active) setError('');
      } catch (err) {
        if (active) setError(err.message || 'Erro ao carregar projetos.');
      } finally {
        if (active) setLoading(false);
      }
    };
    start();
    return () => { active = false; };
  }, []);

  const selected = records.find(p => p.id === selectedId) || null;
  const parent = selected?.parent_id ? records.find(p => p.id === selected.parent_id) : null;
  const children = selected && !selected.parent_id
    ? records.filter(p => p.parent_id === selected.id).sort((a,b) => (a.created_at || '').localeCompare(b.created_at || ''))
    : [];
  const mainProjects = records.filter(p => !p.parent_id);
  const totalActive = mainProjects.filter(p => !['completed', 'cancelled'].includes(p.status)).length;
  const totalDone = mainProjects.filter(p => p.status === 'completed').length;
  const totalLate = mainProjects.filter(workIsOverdue).length;
  const totalBudget = mainProjects.reduce((sum, p) => sum + Number(p.budget || 0), 0);
  const visibleProjects = mainProjects
    .filter(p => {
      const query = search.trim().toLocaleLowerCase('pt-BR');
      const matches = !query || [p.name, p.client_name, p.service_type, p.description,
        ...records.filter(child => child.parent_id === p.id).map(child => child.name)]
        .some(value => String(value || '').toLocaleLowerCase('pt-BR').includes(query));
      const matchesStatus = filter === 'all' || (filter === 'overdue' ? workIsOverdue(p) : p.status === filter);
      return matches && matchesStatus;
    })
    .sort((a,b) => {
      const lateDiff = Number(workIsOverdue(b)) - Number(workIsOverdue(a));
      return lateDiff || String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });

  const beginCreate = (parentProject = null) => {
    setForm(workFormEmpty(parentProject));
    setEditing({ mode:'create', id:null, parentId:parentProject?.id || null });
    setNotice(null);
  };
  const beginEdit = p => {
    setForm({
      name:p.name || '', client_name:p.client_name || '', service_type:p.service_type || 'Outro',
      description:p.description || '', next_step:p.next_step || '',
      start_date:p.start_date || '', due_date:p.due_date || '',
      budget:Number(p.budget || 0) ? String(p.budget).replace('.', ',') : '',
      progress:Number(p.progress || 0), status:p.status || 'planning', parent_id:p.parent_id || null,
    });
    setEditing({ mode:'edit', id:p.id, parentId:p.parent_id || null });
    setNotice(null);
  };
  const setField = (field, value) => setForm(previous => ({ ...previous, [field]:value }));

  const saveProject = async event => {
    event.preventDefault();
    if (saving) return;
    const amount = workMoneyValue(form.budget);
    if (!form.name.trim()) return setNotice({ type:'error', text:'Informe o nome do projeto.' });
    if (!form.client_name.trim()) return setNotice({ type:'error', text:'Informe o nome do cliente.' });
    if (!Number.isFinite(amount) || amount < 0) return setNotice({ type:'error', text:'Informe um orçamento válido.' });
    if (form.start_date && form.due_date && form.due_date < form.start_date)
      return setNotice({ type:'error', text:'O prazo não pode ser anterior à data de início.' });
    const payload = {
      name:form.name.trim(), client_name:form.client_name.trim(),
      service_type:form.service_type.trim() || 'Outro',
      description:form.description.trim() || null,
      next_step:form.next_step.trim() || null,
      start_date:form.start_date || null, due_date:form.due_date || null,
      budget:amount, progress:Math.max(0, Math.min(100, Number(form.progress) || 0)),
      status:form.status,
    };
    setSaving(true);
    try {
      let result;
      if (editing.mode === 'edit') {
        result = await supabase.from('ls_work_projects').update(payload).eq('id', editing.id).select('id').single();
      } else {
        result = await supabase.from('ls_work_projects')
          .insert({ ...payload, parent_id:editing.parentId, created_by:currentUser.id }).select('id').single();
      }
      if (result.error) throw result.error;
      await loadAll();
      if (editing.mode === 'create' && !editing.parentId) setSelectedId(result.data.id);
      if (editing.mode === 'create' && editing.parentId) setSelectedId(editing.parentId);
      setEditing(null);
      setNotice({ type:'success', text:editing.mode === 'edit' ? 'Projeto atualizado.' : 'Projeto cadastrado com sucesso.' });
    } catch (err) {
      setNotice({ type:'error', text:err.message || 'Não foi possível salvar o projeto.' });
    } finally { setSaving(false); }
  };

  const removeProject = async p => {
    const ids = p.parent_id ? [p.id] : [p.id, ...records.filter(child => child.parent_id === p.id).map(child => child.id)];
    const imagesToRemove = photos.filter(photo => ids.includes(photo.project_id)).map(photo => photo.storage_path);
    const isMain = !p.parent_id;
    const question = isMain
      ? `Excluir permanentemente "${p.name}" e todos os seus subprojetos, fotos e comentários? Esta ação não pode ser desfeita.`
      : `Excluir permanentemente o subprojeto "${p.name}", incluindo fotos e comentários?`;
    if (!window.confirm(question)) return;
    setSaving(true); setNotice(null);
    try {
      const { data, error: deleteError } = await supabase.from('ls_work_projects').delete().eq('id', p.id).select('id');
      if (deleteError) throw deleteError;
      if (!data?.length) throw new Error('Exclusão não autorizada. Verifique suas permissões.');
      // Cascata do banco exclui subprojetos, comentários e metadados.
      // Os arquivos no Storage precisam ser excluídos separadamente.
      const storageErrors = [];
      for (let i = 0; i < imagesToRemove.length; i += 100) {
        const result = await supabase.storage.from(WORK_PHOTO_BUCKET).remove(imagesToRemove.slice(i, i + 100));
        if (result.error) storageErrors.push(result.error.message);
      }
      setEditing(null);
      setSelectedId(p.parent_id || null);
      await loadAll();
      setNotice(storageErrors.length
        ? { type:'error', text:'Projeto excluído, mas alguns arquivos não puderam ser removidos do armazenamento. Confira o bucket privado.' }
        : { type:'success', text:'Projeto e informações relacionadas excluídos.' });
    } catch (err) { setNotice({ type:'error', text:err.message || 'Não foi possível excluir o projeto.' }); }
    finally { setSaving(false); }
  };

  const addComment = async event => {
    event.preventDefault();
    if (!selected || !commentText.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      const { error: insertError } = await supabase.from('ls_work_project_comments').insert({
        project_id:selected.id, body:commentText.trim(), created_by:currentUser.id,
      });
      if (insertError) throw insertError;
      setCommentText('');
      await loadAll();
      setNotice({ type:'success', text:'Comentário registrado.' });
    } catch (err) { setNotice({ type:'error', text:err.message || 'Não foi possível registrar o comentário.' }); }
    finally { setCommentBusy(false); }
  };
  const removeComment = async c => {
    if (!window.confirm('Excluir este comentário?')) return;
    setCommentBusy(true);
    try {
      const { data, error: deleteError } = await supabase.from('ls_work_project_comments').delete().eq('id', c.id).select('id');
      if (deleteError) throw deleteError;
      if (!data?.length) throw new Error('Não foi possível excluir o comentário.');
      await loadAll();
      setNotice({ type:'success', text:'Comentário excluído.' });
    } catch (err) { setNotice({ type:'error', text:err.message || 'Erro ao excluir comentário.' }); }
    finally { setCommentBusy(false); }
  };

  const uploadPhotos = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!selected || !files.length || photoBusy) return;
    if (files.some(file => !WORK_PHOTO_TYPES.has(file.type) || file.size > WORK_MAX_PHOTO_BYTES || file.size === 0)) {
      return setNotice({ type:'error', text:'Envie apenas JPG, PNG, WebP ou GIF, com até 10 MB por foto.' });
    }
    setPhotoBusy(true);
    let uploaded = 0;
    try {
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-85) || 'foto';
        const path = `${selected.id}/${crypto.randomUUID()}-${safeName}`;
        const storage = await supabase.storage.from(WORK_PHOTO_BUCKET).upload(path, file, {
          contentType:file.type, cacheControl:'3600', upsert:false,
        });
        if (storage.error) throw storage.error;
        const { error: dbError } = await supabase.from('ls_work_project_photos').insert({
          project_id:selected.id, storage_path:path, file_name:file.name,
          mime_type:file.type, size_bytes:file.size, uploaded_by:currentUser.id,
        });
        if (dbError) {
          await supabase.storage.from(WORK_PHOTO_BUCKET).remove([path]);
          throw dbError;
        }
        uploaded++;
      }
      setNotice({ type:'success', text:`${uploaded} foto(s) anexada(s) com sucesso.` });
    } catch (err) {
      setNotice({ type:'error', text:`${uploaded} foto(s) enviada(s). O envio foi interrompido: ${err.message || 'erro desconhecido'}` });
    } finally {
      try { await loadAll(); } catch (err) { setNotice({ type:'error', text:err.message }); }
      setPhotoBusy(false);
    }
  };
  const removePhoto = async photo => {
    if (!window.confirm(`Excluir a foto "${photo.file_name}"?`)) return;
    setPhotoBusy(true);
    try {
      const { data, error: dbError } = await supabase.from('ls_work_project_photos').delete().eq('id', photo.id).select('id');
      if (dbError) throw dbError;
      if (!data?.length) throw new Error('Não foi possível excluir o registro da foto.');
      const { error: storageError } = await supabase.storage.from(WORK_PHOTO_BUCKET).remove([photo.storage_path]);
      await loadAll();
      setNotice(storageError
        ? { type:'error', text:'Foto desvinculada, mas não foi possível remover o arquivo do armazenamento.' }
        : { type:'success', text:'Foto excluída.' });
    } catch (err) { setNotice({ type:'error', text:err.message || 'Não foi possível excluir a foto.' }); }
    finally { setPhotoBusy(false); }
  };

  const currentPhotos = selected ? photos.filter(p => p.project_id === selected.id) : [];
  const currentComments = selected ? comments.filter(c => c.project_id === selected.id) : [];
  useEffect(() => {
    let active = true;
    setImageUrls({});
    if (!selectedId || !currentPhotos.length) return () => { active = false; };
    const signImages = async () => {
      const results = await Promise.all(currentPhotos.map(async photo => {
        const { data, error: signedError } = await supabase.storage.from(WORK_PHOTO_BUCKET)
          .createSignedUrl(photo.storage_path, 60 * 30);
        return [photo.id, signedError ? null : data?.signedUrl || null];
      }));
      if (active) setImageUrls(Object.fromEntries(results));
    };
    signImages();
    return () => { active = false; };
  }, [selectedId, photos]);

  const formView = editing ? (
    <form onSubmit={saveProject} className="card p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div><h3 className="text-lg font-medium">{editing.mode === 'edit' ? 'Editar projeto' : editing.parentId ? 'Novo subprojeto' : 'Novo projeto'}</h3>
          <p className="text-xs text-slate-500 mt-1">Preencha os dados e salve para registrar no Supabase.</p></div>
        <button type="button" className="mini-btn" onClick={() => { setEditing(null); setNotice(null); }}>Cancelar</button>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <Field label="Nome do projeto *"><input className="input" value={form.name} onChange={e=>setField('name',e.target.value)} maxLength={180} placeholder="Ex: Aplicativo de gestão" required /></Field>
        <Field label="Nome do cliente *"><input className="input" list="work-project-clients" value={form.client_name} onChange={e=>setField('client_name',e.target.value)} maxLength={180} placeholder="Digite ou selecione um cliente" required />
          <datalist id="work-project-clients">{companies.map(c=><option key={c.id} value={c.name}/>)}</datalist></Field>
        <Field label="Tipo de serviço"><input className="input" list="work-service-types" value={form.service_type} onChange={e=>setField('service_type',e.target.value)} maxLength={120} placeholder="Selecione ou digite" />
          <datalist id="work-service-types">{WORK_SERVICE_TYPES.map(t=><option value={t} key={t}/>)}</datalist></Field>
        <Field label="Data de início"><input className="input" type="date" value={form.start_date} onChange={e=>setField('start_date',e.target.value)} /></Field>
        <Field label="Prazo de entrega"><input className="input" type="date" value={form.due_date} onChange={e=>setField('due_date',e.target.value)} /></Field>
        <Field label="Orçamento (R$)"><input className="input" type="text" inputMode="decimal" value={form.budget} onChange={e=>setField('budget',e.target.value)} placeholder="Ex: 1.500,00" /></Field>
        <Field label="Situação"><select className="input" value={form.status} onChange={e=>setField('status',e.target.value)}>{WORK_PROJECT_STATUSES.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></Field>
        <Field label="Progresso (%)"><input className="input" type="number" min="0" max="100" step="1" value={form.progress} onChange={e=>setField('progress',e.target.value)} /></Field>
        <Field label="Próxima ação"><input className="input" value={form.next_step} onChange={e=>setField('next_step',e.target.value)} placeholder="Ex: Enviar versão de testes" /></Field>
      </div>
      {editing.mode === 'edit' && records.some(item => item.parent_id === editing.id) &&
        <p className="text-xs text-blue-700">Este projeto possui subprojetos. O progresso exibido será a média dos subprojetos; o percentual manual ficará guardado para uso quando não houver subprojetos.</p>}
      <Field label="Descrição / informações completas"><textarea className="input min-h-28" value={form.description} onChange={e=>setField('description',e.target.value)} placeholder="Escopo, entregáveis, requisitos, materiais, referências, acordos e demais informações..." /></Field>
      <div className="flex justify-end gap-2"><button className="btn-primary" type="submit" disabled={saving}><Save size={15}/>{saving ? 'Salvando...' : 'Salvar projeto'}</button></div>
    </form>
  ) : null;

  return <div className="space-y-5">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div><h2 className="page-title">Projetos</h2><p className="page-subtitle">Gestão interna da LS · projetos, subprojetos, fotos e anotações em um só lugar.</p></div>
      {!editing && <button type="button" className="btn-primary self-start" onClick={()=>beginCreate()}><Plus size={16}/> Novo projeto</button>}
    </div>
    {error && <Notice type="error">{error}</Notice>}
    {notice && <Notice type={notice.type}>{notice.text}</Notice>}
    {editing && formView}
    {loading ? <div className="card p-10 text-center text-slate-500">Carregando projetos...</div> : !editing && !selected ? <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        <Metric icon={FolderKanban} label="Projetos principais" value={mainProjects.length}/>
        <Metric icon={Clock3} label="Em aberto" value={totalActive}/>
        <Metric icon={AlertCircle} label="Atrasados" value={totalLate}/>
        <Metric icon={CheckCircle2} label="Concluídos" value={totalDone}/>
      </div>
      <div className="card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-sm text-slate-600">Orçamentos cadastrados: <strong className="text-slate-950">{money(totalBudget)}</strong><span className="block text-[11px] text-slate-400">Informativo, sem movimentar o financeiro.</span></p>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <input className="input sm:w-64" aria-label="Buscar projetos" placeholder="Buscar projeto, cliente, serviço..." value={search} onChange={e=>setSearch(e.target.value)} />
          <select className="input sm:w-48" aria-label="Filtrar projetos" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="all">Todas as situações</option><option value="overdue">Atrasados</option>
            {WORK_PROJECT_STATUSES.map(([v,t])=><option value={v} key={v}>{t}</option>)}
          </select>
        </div>
      </div>
      {visibleProjects.length === 0 ? <Empty title="Nenhum projeto encontrado" text="Clique em Novo projeto para começar ou ajuste sua busca."/> :
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
          {visibleProjects.map(p => {
            const qty = records.filter(child => child.parent_id === p.id).length;
            const progress = workProgress(p, records);
            return <button key={p.id} type="button" onClick={()=>{ setSelectedId(p.id); setCommentText(''); setNotice(null); }}
              className="card p-5 text-left transition hover:shadow-md hover:border-blue-200 min-w-0">
              <div className="flex justify-between items-start gap-2"><div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center"><FolderKanban size={20}/></div><WorkStatus status={p.status}/></div>
              <h3 className="text-base font-medium text-slate-950 mt-4 break-words">{p.name}</h3>
              <p className="text-xs text-slate-500 mt-1 break-words">{p.client_name} · {p.service_type}</p>
              <div className="flex items-center justify-between mt-5 mb-2 text-xs"><span>Progresso</span><strong>{progress}%</strong></div><Progress value={progress}/>
              <div className="flex justify-between gap-2 mt-4 text-xs text-slate-500"><span>{qty} subprojeto(s)</span><span className={workIsOverdue(p)?'text-rose-600 font-medium':''}>{p.due_date?`Entrega: ${dateBR(p.due_date)}`:'Sem prazo'}</span></div>
              <p className="text-xs text-slate-700 mt-3">Orçamento: {money(p.budget)}</p>
            </button>;
          })}
        </div>}
    </> : !editing && selected ? <>
      <button type="button" className="mini-btn" onClick={()=>{setSelectedId(selected.parent_id || null);setCommentText('');setNotice(null);}}>← {parent ? 'Voltar ao projeto principal' : 'Todos os projetos'}</button>
      <div className="card p-4 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:justify-between gap-3">
          <div className="min-w-0"><div className="flex flex-wrap gap-2 items-center"><WorkStatus status={selected.status}/>{parent && <span className="status status-info">Subprojeto de {parent.name}</span>}{workIsOverdue(selected)&&<span className="status status-warn">Prazo vencido</span>}</div>
            <h3 className="text-2xl font-medium mt-3 break-words">{selected.name}</h3><p className="text-sm text-slate-500 mt-1">{selected.client_name} · {selected.service_type}</p></div>
          <div className="flex flex-wrap gap-2 self-start"><button className="mini-btn" type="button" onClick={()=>beginEdit(selected)}><Pencil size={13} className="mr-1"/>Editar</button><button className="mini-btn mini-btn-danger" type="button" disabled={saving} onClick={()=>removeProject(selected)}><Trash2 size={13} className="mr-1"/>Excluir</button></div>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <InfoCard label="Início" value={dateBR(selected.start_date)}/><InfoCard label="Prazo de entrega" value={dateBR(selected.due_date)}/>
          <InfoCard label="Orçamento" value={money(selected.budget)}/><InfoCard label="Próxima ação" value={selected.next_step || 'Não definida'}/>
        </div>
        <div className="space-y-2"><div className="flex justify-between text-sm"><span>Andamento {children.length ? '(média dos subprojetos)' : ''}</span><strong>{workProgress(selected, records)}%</strong></div><Progress value={workProgress(selected, records)}/></div>
        <div><h4 className="text-sm font-medium mb-1">Descrição e informações</h4><p className="text-sm text-slate-600 whitespace-pre-wrap break-words">{selected.description || 'Nenhuma informação adicional registrada.'}</p></div>
      </div>
      {!selected.parent_id && <section className="card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-2"><div><h3 className="text-base font-medium">Subprojetos</h3><p className="text-xs text-slate-500">Divida a entrega em partes e acompanhe cada uma individualmente.</p></div>
          <button className="mini-btn mini-btn-primary gap-1" type="button" onClick={()=>beginCreate(selected)}><Plus size={14}/> Adicionar subprojeto</button></div>
        {children.length ? <div className="space-y-2">{children.map(child=><button type="button" key={child.id} className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/30" onClick={()=>{setSelectedId(child.id);setCommentText('');setNotice(null);}}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"><div className="min-w-0"><p className="font-medium text-sm break-words">{child.name}</p><p className="text-xs text-slate-500 mt-1">{child.service_type} · Entrega: {dateBR(child.due_date)}</p></div><div className="flex items-center gap-3"><WorkStatus status={child.status}/><span className="text-sm font-medium">{child.progress}%</span><ChevronRight size={16}/></div></div>
          <div className="mt-3"><Progress value={child.progress}/></div>
        </button>)}</div> : <p className="text-sm text-slate-500">Ainda não existem subprojetos cadastrados.</p>}
      </section>}
      <div className="grid xl:grid-cols-2 gap-4">
        <section className="card p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2"><h3 className="font-medium text-base flex items-center gap-2"><Camera size={18}/> Fotos do projeto</h3><span className="text-xs text-slate-400">{currentPhotos.length} arquivo(s)</span></div>
          <label className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-950 text-white text-xs cursor-pointer ${photoBusy?'opacity-60 pointer-events-none':''}`}>
            <UploadCloud size={16}/>{photoBusy?'Enviando...':'Anexar fotos'}
            <input type="file" className="hidden" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={uploadPhotos} disabled={photoBusy}/>
          </label>
          <p className="text-[11px] text-slate-500">JPG, PNG, WebP ou GIF, até 10 MB por foto. Armazenamento privado no Supabase.</p>
          {!currentPhotos.length ? <p className="text-sm text-slate-400">Nenhuma foto anexada.</p> : <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {currentPhotos.map(photo=><div className="rounded-xl overflow-hidden border border-slate-200" key={photo.id}>
              {imageUrls[photo.id] ? <a href={imageUrls[photo.id]} target="_blank" rel="noopener noreferrer" title="Abrir foto"><img className="w-full h-28 object-cover bg-slate-100" src={imageUrls[photo.id]} alt={photo.file_name}/></a> : <div className="w-full h-28 bg-slate-100 flex items-center justify-center text-slate-400"><Camera size={20}/></div>}
              <div className="p-2 flex items-center gap-1 justify-between"><span className="text-[10px] text-slate-500 truncate" title={photo.file_name}>{photo.file_name}</span><button type="button" aria-label={`Excluir foto ${photo.file_name}`} disabled={photoBusy} onClick={()=>removePhoto(photo)} className="text-rose-600 p-1 shrink-0"><Trash2 size={14}/></button></div>
            </div>)}
          </div>}
        </section>
        <section className="card p-4 sm:p-6 space-y-4">
          <h3 className="font-medium text-base flex items-center gap-2"><MessageSquareText size={18}/> Comentários e acompanhamento</h3>
          <form onSubmit={addComment} className="space-y-2"><textarea className="input min-h-24" placeholder="Escreva atualizações, decisões, pendências e observações..." value={commentText} onChange={e=>setCommentText(e.target.value)}/>
            <div className="flex justify-end"><button type="submit" className="btn-primary" disabled={!commentText.trim() || commentBusy}>{commentBusy?'Registrando...':'Adicionar comentário'}</button></div></form>
          <div className="space-y-3 max-h-[480px] overflow-auto">{!currentComments.length ? <p className="text-sm text-slate-400">Ainda não há comentários neste projeto.</p> : currentComments.map(c=><div key={c.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
            <div className="flex justify-between items-center gap-2"><p className="text-[11px] text-slate-500">{c.created_by === currentUser.id ? currentUser.name : 'Equipe LS'} · {new Date(c.created_at).toLocaleString('pt-BR')}</p>
              <button type="button" aria-label="Excluir comentário" className="text-rose-500" onClick={()=>removeComment(c)} disabled={commentBusy}><Trash2 size={14}/></button></div>
            <p className="text-sm text-slate-700 mt-2 whitespace-pre-wrap break-words">{c.body}</p>
          </div>)}</div>
        </section>
      </div>
    </> : null}
  </div>;
}


function AdminProjects() {
  const {projects,setProjects,companies,history,setHistory,fetchSupabase,generateId}=useContext(AppContext);
  const [selected,setSelected]=useState(null); const [adding,setAdding]=useState(false); const [loading,setLoading]=useState(false);
  const [newP,setNewP]=useState({name:'',companyId:''});
  const [form,setForm]=useState(null); const [newUpdate,setNewUpdate]=useState('');
  const open=p=>{const currentStatus=p.developmentPaymentStatus||(p.developmentPaid?'paid':Number(p.developmentPaidAmount||0)>0?'partial':'unpaid');setSelected(p);setForm({...p,stage:p.stage||'planning',progress:Number(p.progress||0),deadline:p.deadline||'',nextStep:p.nextStep||'',observation:p.observation||'',developmentPaymentStatus:currentStatus,developmentPaidAmount:String(p.developmentPaidAmount||''),developmentPaidDate:p.developmentPaidDate||''});};
  const create=async e=>{e.preventDefault();const item={id:generateId('PRJ'),companyId:newP.companyId,name:newP.name,status:'active',stage:'planning',progress:0,startDate:new Date().toISOString().slice(0,10),deadline:null,nextStep:'Definir escopo e cronograma',developmentPaymentStatus:'unpaid',developmentPaidAmount:0,developmentPaid:false,developmentPaidDate:null};setLoading(true);const r=await fetchSupabase('/rest/v1/projects',{method:'POST',body:JSON.stringify(item)});setLoading(false);if(r.error)return alert(r.error.message||'Erro');setProjects(x=>[item,...x]);setAdding(false);setNewP({name:'',companyId:''});};
  const save=async e=>{e.preventDefault();const paymentStatus=form.developmentPaymentStatus||'unpaid';const paidAmount=paymentStatus==='unpaid'?0:Number(String(form.developmentPaidAmount||0).replace(',','.'));if(paymentStatus!=='unpaid'&&(!Number.isFinite(paidAmount)||paidAmount<=0))return alert('Informe o valor pago do desenvolvimento.');if(paymentStatus!=='unpaid'&&!form.developmentPaidDate)return alert('Informe a data do pagamento.');setLoading(true);const updates={status:form.status,stage:form.stage,progress:Math.max(0,Math.min(100,Number(form.progress||0))),deadline:form.deadline||null,nextStep:form.nextStep||null,observation:form.observation||null,developmentPaymentStatus:paymentStatus,developmentPaidAmount:paidAmount,developmentPaid:paymentStatus==='paid',developmentPaidDate:paymentStatus==='unpaid'?null:(form.developmentPaidDate||null)};const r=await fetchSupabase(`/rest/v1/projects?id=eq.${selected.id}`,{method:'PATCH',body:JSON.stringify(updates)});setLoading(false);if(r.error)return alert(r.error.message||'Erro');setProjects(x=>x.map(p=>p.id===selected.id?{...p,...updates}:p));setSelected({...selected,...updates});};
  const addUpdate=async e=>{e.preventDefault();if(!newUpdate.trim())return;const item={id:generateId('HST'),projectId:selected.id,description:newUpdate.trim(),date:new Date().toISOString()};const r=await fetchSupabase('/rest/v1/history',{method:'POST',body:JSON.stringify(item)});if(r.error)return alert('Erro ao salvar atualização');setHistory(x=>[item,...x]);setNewUpdate('');};
  if(selected&&form){const company=companies.find(c=>c.id===selected.companyId);const h=history.filter(x=>x.projectId===selected.id).sort((a,b)=>new Date(b.date)-new Date(a.date));return <div className="space-y-6"><button className="text-sm font-normal text-blue-700" onClick={()=>setSelected(null)}>← Voltar</button><div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"><div><h2 className="page-title">{selected.name}</h2><p className="page-subtitle">{company?.name}</p></div><StageBadge stage={form.stage}/></div><div className="grid xl:grid-cols-[1.2fr_.8fr] gap-6"><form onSubmit={save} className="card p-6 space-y-5"><div className="grid sm:grid-cols-2 gap-4"><Field label="Etapa"><select className="input" value={form.stage} onChange={e=>setForm({...form,stage:e.target.value})}>{PROJECT_STAGES.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></Field><Field label="Status"><select className="input" value={form.status||'active'} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Ativo</option><option value="paused">Pausado</option><option value="closed">Encerrado</option></select></Field><Field label="Progresso (%)"><input className="input" type="number" min="0" max="100" value={form.progress} onChange={e=>setForm({...form,progress:e.target.value})}/></Field><Field label="Previsão de entrega"><input className="input" type="date" value={form.deadline||''} onChange={e=>setForm({...form,deadline:e.target.value})}/></Field><Field label="Pagamento do desenvolvimento"><select className="input" value={form.developmentPaymentStatus||'unpaid'} onChange={e=>setForm({...form,developmentPaymentStatus:e.target.value,developmentPaidAmount:e.target.value==='unpaid'?'':form.developmentPaidAmount,developmentPaidDate:e.target.value==='unpaid'?'':form.developmentPaidDate})}><option value="unpaid">Não pago</option><option value="partial">Pago parcialmente</option><option value="paid">Pago integralmente</option></select></Field><Field label="Valor pago"><input className="input" inputMode="decimal" placeholder="Ex: 1200,00" value={form.developmentPaidAmount||''} onChange={e=>setForm({...form,developmentPaidAmount:e.target.value})} disabled={(form.developmentPaymentStatus||'unpaid')==='unpaid'}/></Field><Field label="Data do pagamento"><input className="input" type="date" value={form.developmentPaidDate||''} onChange={e=>setForm({...form,developmentPaidDate:e.target.value})} disabled={(form.developmentPaymentStatus||'unpaid')==='unpaid'}/></Field></div><Progress value={form.progress}/><Field label="Próximo passo"><input className="input" value={form.nextStep||''} onChange={e=>setForm({...form,nextStep:e.target.value})} placeholder="Ex: Aprovação do layout pelo cliente"/></Field><Field label="Observação visível ao cliente"><textarea className="input min-h-28" value={form.observation||''} onChange={e=>setForm({...form,observation:e.target.value})}/></Field><button className="btn-primary" disabled={loading}>Salvar andamento</button></form><div className="space-y-6"><form onSubmit={addUpdate} className="card p-6"><h3 className="font-normal mb-4">Nova atualização</h3><textarea className="input min-h-28" value={newUpdate} onChange={e=>setNewUpdate(e.target.value)} placeholder="Ex: Integração concluída e enviada para testes."/><button className="btn-dark mt-3">Registrar no histórico</button></form><Panel title="Histórico" icon={History}><div className="space-y-4 max-h-[420px] overflow-auto">{h.map(i=><div key={i.id} className="border-l-2 border-blue-200 pl-4"><p className="text-sm font-normal">{i.description}</p><p className="text-xs text-slate-400 mt-1">{new Date(i.date).toLocaleString('pt-BR')}</p></div>)}</div></Panel></div></div></div>}
  return <div className="space-y-6"><div className="flex flex-col sm:flex-row justify-between gap-4"><div><h2 className="page-title">Desenvolvimentos</h2><p className="page-subtitle">Controle etapa, prazo, progresso e próximo passo.</p></div><button onClick={()=>setAdding(!adding)} className="btn-primary"><Plus size={17}/> Novo projeto</button></div>{adding&&<form onSubmit={create} className="card p-5 grid md:grid-cols-3 gap-4"><Field label="Projeto"><input className="input" value={newP.name} onChange={e=>setNewP({...newP,name:e.target.value})} required/></Field><Field label="Cliente"><select className="input" value={newP.companyId} onChange={e=>setNewP({...newP,companyId:e.target.value})} required><option value="">Selecione...</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field><div className="flex items-end"><button className="btn-primary w-full" disabled={loading}>Criar</button></div></form>}<div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">{projects.map(p=><button key={p.id} onClick={()=>open(p)} className="card p-6 text-left hover:-translate-y-0.5 transition-transform"><div className="flex justify-between gap-3"><div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center"><FolderKanban/></div><StageBadge stage={p.stage}/></div><h3 className="font-normal text-lg mt-5">{p.name}</h3><p className="text-sm text-slate-500">{companies.find(c=>c.id===p.companyId)?.name}</p><div className="mt-5"><Progress value={p.progress}/></div><div className="mt-4 flex justify-between text-xs text-slate-500"><span>Entrega: {dateBR(p.deadline)}</span><span>{Number(p.progress||0)}%</span></div><div className="mt-4 p-3 rounded-xl bg-slate-50 text-sm"><span className="font-normal">Próximo:</span> {p.nextStep||'Não definido'}</div><div className={`mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] ${(p.developmentPaymentStatus||'unpaid')==='paid'?'bg-emerald-50 text-emerald-700':(p.developmentPaymentStatus||'unpaid')==='partial'?'bg-blue-50 text-blue-700':'bg-amber-50 text-amber-700'}`}>{(p.developmentPaymentStatus||'unpaid')==='paid'?<><CheckCircle2 size={13}/> Pago integralmente{Number(p.developmentPaidAmount||0)>0?` • ${money(p.developmentPaidAmount)}`:''}{p.developmentPaidDate?` • ${dateBR(p.developmentPaidDate)}`:''}</>:(p.developmentPaymentStatus||'unpaid')==='partial'?<><Banknote size={13}/> Parcial • {money(p.developmentPaidAmount)}{p.developmentPaidDate?` • ${dateBR(p.developmentPaidDate)}`:''}</>:<><Clock3 size={13}/> Pagamento pendente</>}</div></button>)}</div></div>;
}


const SALES_CATEGORIES = ['Impressão 3D', 'Venda de código', 'Venda de JSON', 'Consultoria', 'Outros'];
const emptySale = () => ({category:'Impressão 3D', description:'', clientName:'', companyId:'', amount:'', cost:'0', paidAmount:'0', paidAt:'', saleDate:new Date().toISOString().slice(0,10), notes:''});
const parseSaleAmount = value => {
  const input = String(value ?? '').trim().replace(/\s/g,'');
  if (!input) return 0;
  const normalized = input.includes(',') ? input.replace(/\./g,'').replace(',','.') : input;
  return Number(normalized);
};
function AdminOneTimeSales() {
  const {oneTimeSales, setOneTimeSales, companies, fetchSupabase, generateId} = useContext(AppContext);
  const [form,setForm] = useState(emptySale);
  const [editingId,setEditingId] = useState(null);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [filter,setFilter] = useState('all');
  const change = (key,value) => setForm(prev => {
    if (key === 'paidAt') {
      // Ao informar a data, preencher automaticamente o valor integral somente se
      // ainda não houver valor recebido. O usuário pode ajustar para pagamento parcial.
      const total = parseSaleAmount(prev.amount);
      const recebido = parseSaleAmount(prev.paidAmount);
      return {...prev, paidAt:value, paidAmount:value && recebido === 0 && total > 0 ? String(total) : prev.paidAmount};
    }
    return {...prev,[key]:value};
  });
  const editing = Boolean(editingId);
  const reset = () => {setForm(emptySale());setEditingId(null);setError('');};
  const totalRevenue = oneTimeSales.reduce((a,s)=>a+Number(s.amount||0),0);
  const totalPaid = oneTimeSales.reduce((a,s)=>a+Number(s.paidAmount||0),0);
  const totalCost = oneTimeSales.reduce((a,s)=>a+Number(s.cost||0),0);
  const totalProfit = totalRevenue - totalCost;
  const statusOf = s => Number(s.paidAmount||0) >= Number(s.amount||0) ? 'Pago' : Number(s.paidAmount||0)>0 ? 'Parcial' : 'Pendente';
  const filtered = oneTimeSales.filter(s=>filter==='all'||(filter==='pending' ? statusOf(s)!=='Pago':statusOf(s)==='Pago'))
    .sort((a,b)=>String(b.saleDate||'').localeCompare(String(a.saleDate||'')));
  const edit = sale => {
    setEditingId(sale.id);
    setForm({category:sale.category,description:sale.description||'',clientName:sale.clientName||'',companyId:sale.companyId||'',amount:String(sale.amount??''),cost:String(sale.cost??0),paidAmount:String(sale.paidAmount??0),paidAt:sale.paidAt?String(sale.paidAt).slice(0,10):'',saleDate:sale.saleDate||'',notes:sale.notes||''});
    setError('');window.scrollTo({top:0,behavior:'smooth'});
  };
  const save = async e => {
    e.preventDefault();setError('');
    const amount=parseSaleAmount(form.amount), cost=parseSaleAmount(form.cost), paidAmount=parseSaleAmount(form.paidAmount);
    if (!form.description.trim()) return setError('Informe o nome do produto ou serviço.');
    if (![amount,cost,paidAmount].every(Number.isFinite)||amount<=0||cost<0||paidAmount<0||paidAmount>amount) return setError('Confira os valores. O pagamento não pode superar o total da venda.');
    if (paidAmount>0&&!form.paidAt) return setError('Informe a data do valor recebido.');
    if (!form.saleDate) return setError('Informe a data da venda.');
    const item={category:form.category,description:form.description.trim(),clientName:form.clientName.trim()||null,companyId:form.companyId||null,amount,cost,paidAmount,paidAt:paidAmount?form.paidAt:null,saleDate:form.saleDate,notes:form.notes.trim()||null};
    setLoading(true);
    try {
      const record=editing?item:{id:generateId('SALE'),...item};
      const url=editing?`/rest/v1/one_time_sales?id=eq.${encodeURIComponent(editingId)}`:'/rest/v1/one_time_sales';
      const result=await fetchSupabase(url,{method:editing?'PATCH':'POST',body:JSON.stringify(record)});
      if (result.error) throw new Error(result.error.message||'Não foi possível salvar a venda.');
      // PATCH pode retornar sucesso sem alterar registros (por exemplo, por restrição de acesso).
      if (!Array.isArray(result.data) || result.data.length !== 1) {
        throw new Error('O Supabase não confirmou a gravação da venda. Verifique as permissões de edição (RLS) da tabela one_time_sales.');
      }
      const saved = result.data[0];
      if (editing) setOneTimeSales(old=>old.map(s=>s.id===editingId?saved:s));
      else setOneTimeSales(old=>[saved,...old]);
      reset();
    } catch(err){setError(err.message||'Erro ao salvar.');}
    finally {setLoading(false);}
  };
  const remove = async sale => {
    if (!window.confirm(`Excluir a venda "${sale.description}"?`))return;
    const r=await fetchSupabase(`/rest/v1/one_time_sales?id=eq.${encodeURIComponent(sale.id)}`,{method:'DELETE'});
    if(r.error)return setError(r.error.message||'Erro ao excluir venda.');
    setOneTimeSales(old=>old.filter(s=>s.id!==sale.id));
    if(editingId===sale.id)reset();
  };
  return <div className="space-y-5">
    <div><h2 className="page-title">Vendas avulsas</h2><p className="page-subtitle">Produtos e serviços com pagamento único, sem mensalidade nem cobrança automática.</p></div>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      <Metric icon={BadgeDollarSign} label="Vendas registradas" value={money(totalRevenue)}/>
      <Metric icon={Banknote} label="Recebido" value={money(totalPaid)}/>
      <Metric icon={Clock3} label="A receber" value={money(totalRevenue-totalPaid)}/>
      <Metric icon={CircleDollarSign} label="Lucro estimado total" value={money(totalProfit)}/>
    </div>
    <form onSubmit={save} className="card p-4 sm:p-6 space-y-4">
      <div className="flex justify-between items-center gap-3"><h3 className="text-lg">{editing?'Editar venda':'Cadastrar venda avulsa'}</h3>{editing&&<button type="button" onClick={reset} className="mini-btn">Cancelar edição</button>}</div>
      {error&&<Notice type="error">{error}</Notice>}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        <Field label="Categoria"><select className="input" value={form.category} onChange={e=>change('category',e.target.value)}>{SALES_CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></Field>
        <Field label="Produto ou serviço"><input className="input" value={form.description} onChange={e=>change('description',e.target.value)} placeholder="Ex: Suporte de celular 3D" required/></Field>
        <Field label="Cliente cadastrado (opcional)"><select className="input" value={form.companyId} onChange={e=>change('companyId',e.target.value)}><option value="">Venda sem cadastro</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Nome do comprador (opcional)"><input className="input" value={form.clientName} onChange={e=>change('clientName',e.target.value)} placeholder="Nome ou marketplace"/></Field>
        <Field label="Valor da venda (R$)"><input className="input" inputMode="decimal" value={form.amount} onChange={e=>change('amount',e.target.value)} required placeholder="150,00"/></Field>
        <Field label="Custo total (R$)"><input className="input" inputMode="decimal" value={form.cost} onChange={e=>change('cost',e.target.value)} placeholder="35,00"/></Field>
        <Field label="Valor recebido (R$)"><input className="input" inputMode="decimal" value={form.paidAmount} onChange={e=>change('paidAmount',e.target.value)} placeholder="0,00"/></Field>
        <Field label="Data da venda"><input className="input" type="date" value={form.saleDate} onChange={e=>change('saleDate',e.target.value)} required/></Field>
        <Field label="Data do recebimento"><input className="input" type="date" value={form.paidAt} onChange={e=>change('paidAt',e.target.value)}/></Field>
      </div>
      <Field label="Observações"><textarea className="input min-h-20" value={form.notes} onChange={e=>change('notes',e.target.value)} placeholder="Entrega, canal de venda, taxas, detalhes..."/></Field>
      <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-slate-600">Lucro estimado: <strong>{money(parseSaleAmount(form.amount)-parseSaleAmount(form.cost))}</strong></span><button disabled={loading} className="btn-primary">{loading?'Salvando...':editing?'Salvar alterações':'Registrar venda'}</button></div>
    </form>
    <div className="card p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap gap-3 items-center justify-between"><h3 className="text-lg">Histórico de vendas</h3><select className="input w-auto" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todas</option><option value="paid">Pagas</option><option value="pending">Com saldo pendente</option></select></div>
      {!filtered.length?<p className="text-sm text-slate-500">Nenhuma venda encontrada.</p>:<div className="space-y-2">{filtered.map(s=><div key={s.id} className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:justify-between gap-3">
        <div className="min-w-0"><p className="font-medium text-slate-900 break-words">{s.description}</p><p className="text-xs text-slate-500">{s.category} • {s.clientName||companies.find(c=>c.id===s.companyId)?.name||'Sem cliente cadastrado'} • {dateBR(s.saleDate)}</p><p className="text-xs mt-1">Valor: {money(s.amount)} · Custo: {money(s.cost)} · Lucro est.: {money(Number(s.amount||0)-Number(s.cost||0))}</p></div>
        <div className="flex flex-wrap gap-2 items-center"><span className="text-xs text-slate-500">Recebido: {money(s.paidAmount)}</span><span className="status status-info">{statusOf(s)}</span><button type="button" onClick={()=>edit(s)} className="mini-btn">Editar</button><button type="button" onClick={()=>remove(s)} className="mini-btn mini-btn-danger">Excluir</button></div>
      </div>)}</div>}
    </div>
  </div>;
}

function AdminFinancial() {
  const {
    financials,
    setFinancials,
    companies,
    setCompanies,
    fetchSupabase,
    generateId,
    financialSettings, refreshData,
    projects, oneTimeSales, cashOutflows, cashOutflowsError
  } = useContext(AppContext);

  const [form, setForm] = useState({
    companyId: '',
    description: '',
    developmentAmount: '',
    developmentPaidAmount: '',
    developmentPaidDate: '',
    amount: '',
    dueDate: '',
    installments: 1,
    customerPhone: '',
    paymentNotes: ''
  });

  const [loading, setLoading] = useState(false);
  const [refreshingNotifications, setRefreshingNotifications] = useState(false);
  const [filter, setFilter] = useState('all');
  const [installmentFilters, setInstallmentFilters] = useState({});
  const [editingCompanyId, setEditingCompanyId] = useState(null);
  const [expandedCompanyId, setExpandedCompanyId] = useState(null);
  const [groupEdit, setGroupEdit] = useState({});
  const [waReceipts,setWaReceipts] = useState([]);
  const [waError,setWaError] = useState('');
  const [waLoading,setWaLoading] = useState(false);
  const [waLink,setWaLink] = useState({});
  const [waBusy,setWaBusy] = useState('');
  const loadWaReceipts = async () => {
    setWaLoading(true); setWaError('');
    try {
      const r=await fetchSupabase('/rest/v1/rpc/ls_admin_list_whatsapp_receipts',{method:'POST',body:'{}'});
      if(r.error || !Array.isArray(r.data)) throw new Error(r.error?.message || 'Retorno inválido de comprovantes.');
      setWaReceipts(r.data);
    } catch(e) {setWaError(e.message || 'Falha ao buscar comprovantes.');}
    finally {setWaLoading(false);}
  };
  useEffect(()=>{loadWaReceipts();},[]);
  const waPhone = value => {const d=String(value||'').replace(/\D/g,'');return d.length===10||d.length===11?'55'+d:d;};
  const linkWaReceipt = async (r,id) => {
    if(!id || !confirm('Vincular este arquivo à parcela selecionada e colocar em análise? O pagamento não será aprovado.')) return;
    setWaBusy(r.message_id);setWaError('');
    try {
      const res=await fetchSupabase('/rest/v1/rpc/ls_admin_link_whatsapp_receipt',{method:'POST',body:JSON.stringify({p_owner:r.instance_owner,p_message_id:r.message_id,p_financial_id:id})});
      if(res.error||res.data?.linked!==true) throw new Error(res.error?.message||'Vínculo não confirmado.');
      await refreshData('admin'); await loadWaReceipts();
      const target = financials.find(f=>String(f.id)===String(id));
      if(target){
        setFilter('all');
        setExpandedCompanyId(target.companyId);
        setInstallmentFilters(old=>({...old,[target.companyId]:'in_review'}));
      }
    }catch(e){setWaError(e.message||'Falha ao vincular.');}finally{setWaBusy('');}
  };

  const discardWaReceipt = async r => {
    if(!confirm('Descartar este comprovante? Se a parcela estiver em análise, ela voltará a ficar pendente.')) return;
    setWaBusy(r.message_id);setWaError('');
    try {
      const res=await fetchSupabase('/rest/v1/rpc/ls_admin_discard_whatsapp_receipt',{method:'POST',body:JSON.stringify({p_owner:r.instance_owner,p_message_id:r.message_id})});
      if(res.error||res.data?.discarded!==true) throw new Error(res.error?.message||'Descarte não confirmado.');
      await refreshData('admin'); await loadWaReceipts();
    }catch(e){setWaError(e.message||'Falha ao descartar.');}finally{setWaBusy('');}
  };

  const abrirComprovante = async (receiptUrl) => {
    try {
      if (!receiptUrl) return;

      const isWa = receiptUrl.startsWith('ls-whatsapp-receipts/');
      const bucket = isWa ? 'ls-whatsapp-receipts' : 'receipts';
      const filePath = receiptUrl.replace(/^(ls-whatsapp-receipts|receipts)\//, '');

      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(filePath, 60 * 10);

      if (error) throw error;
      if (!data?.signedUrl) throw new Error('URL assinada não foi gerada.');

      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (error) {
      console.error('Erro ao abrir comprovante:', error);
      alert('Não foi possível abrir o comprovante.');
    }
  };

  const normalizeMoney = value => {
    const raw = String(value || '').trim();
    const normalized = raw.includes(',')
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw;
    return Number(normalized);
  };

  const cleanDescription = description =>
    String(description || '')
      .replace(/\s*\(?\d+\s*\/\s*\d+\)?\s*$/i, '')
      .trim();

  const makeDueDate = (baseDateString, offset) => {
    const [y, m, d] = String(baseDateString).split('-').map(Number);
    const base = new Date(y, m - 1, d, 12);
    const due = new Date(base.getFullYear(), base.getMonth() + offset, base.getDate(), 12);
    return `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
  };

  const updateCompanyFinancialData = async (companyId, developmentAmount, developmentPaidAmount, developmentPaidDate = null, paymentPlan = undefined) => {
    const updates = {
      developmentAmount,
      developmentPaidAmount,
      developmentPaidDate: Number(developmentPaidAmount || 0) > 0 ? (developmentPaidDate || null) : null,
    };

    if (paymentPlan !== undefined) updates.paymentPlan = paymentPlan;

    const r = await fetchSupabase(`/rest/v1/companies?id=eq.${companyId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });

    if (r.error) {
      throw new Error(r.error.message || 'Erro ao atualizar os dados financeiros do cliente.');
    }

    setCompanies(current =>
      current.map(c => c.id === companyId ? { ...c, ...updates } : c)
    );
  };

  const create = async e => {
    e.preventDefault();

    const numericAmount = normalizeMoney(form.amount);
    const developmentAmount = normalizeMoney(form.developmentAmount || 0);
    const developmentPaidAmount = normalizeMoney(form.developmentPaidAmount || 0);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return alert('Informe um valor válido para a parcela.');
    }

    if (!Number.isFinite(developmentAmount) || developmentAmount < 0) {
      return alert('Informe um valor válido para o desenvolvimento.');
    }

    if (!Number.isFinite(developmentPaidAmount) || developmentPaidAmount < 0) {
      return alert('Informe quanto do desenvolvimento já foi pago.');
    }

    if (developmentPaidAmount > 0 && !form.developmentPaidDate) {
      return alert('Informe a data do pagamento do desenvolvimento.');
    }

    if (!form.customerPhone.trim()) {
      return alert('Informe o WhatsApp do cliente.');
    }

    setLoading(true);

    try {
      const total = Math.max(1, Number(form.installments || 1));
      const created = [];
      const paymentPlan = `${total}x de ${money(numericAmount)}`;

      await updateCompanyFinancialData(
        form.companyId,
        developmentAmount,
        developmentPaidAmount,
        form.developmentPaidDate || null,
        paymentPlan
      );

      for (let i = 0; i < total; i++) {
        const item = {
          id: generateId('FIN'),
          companyId: form.companyId,
          description:
            total > 1
              ? `${form.description.trim()} ${i + 1}/${total}`
              : form.description.trim(),
          amount: numericAmount,
          dueDate: makeDueDate(form.dueDate, i),
          status: 'pending',
          paymentMethod: 'pix',
          customerPhone: form.customerPhone.replace(/\D/g, ''),
          paymentNotes: form.paymentNotes.trim() || null,
          reminderSent: false,
          reminderSentAt: null,
          paidAt: null
        };

        const r = await fetchSupabase('/rest/v1/financials', {
          method: 'POST',
          body: JSON.stringify(item)
        });

        if (r.error) throw new Error(r.error.message || 'Erro ao criar cobrança.');
        created.push(item);
      }

      setFinancials(current => [...created, ...current]);

      setForm({
        companyId: '',
        description: '',
        developmentAmount: '',
        developmentPaidAmount: '',
        developmentPaidDate: '',
        amount: '',
        dueDate: '',
        installments: 1,
        customerPhone: '',
        paymentNotes: ''
      });
    } catch (err) {
      alert(err.message || 'Erro ao criar o plano financeiro.');
    } finally {
      setLoading(false);
    }
  };

  const markPaid = async id => {
    const updates = {
      status: 'paid',
      paidAt: new Date().toISOString()
    };

    const r = await fetchSupabase(`/rest/v1/financials?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });

    if (r.error || !Array.isArray(r.data) || r.data.length !== 1 || r.data[0].status !== 'paid') return alert(r.error?.message || 'Pagamento não confirmado no banco. Atualize os dados.');

    setFinancials(current =>
      current.map(f => (f.id === id ? { ...f, ...r.data[0] } : f))
    );
  };

  const reopen = async id => {
    const updates = { status: 'pending', paidAt: null };

    const r = await fetchSupabase(`/rest/v1/financials?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });

    if (r.error) return alert('Erro ao reabrir cobrança.');

    setFinancials(current =>
      current.map(f => (f.id === id ? { ...f, ...updates } : f))
    );
  };

  const updateInstallment = async (id, updates) => {
    const r = await fetchSupabase(`/rest/v1/financials?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });

    if (r.error) {
      alert(r.error.message || 'Erro ao atualizar a parcela.');
      return false;
    }

    setFinancials(current =>
      current.map(f => f.id === id ? { ...f, ...updates } : f)
    );
    return true;
  };

  const isOverdue = f =>
    f.status === 'pending' &&
    f.dueDate &&
    new Date(`${f.dueDate}T23:59:59`) < new Date();

  const installmentMatches = (item, selected) => {
    if (selected === 'overdue') return isOverdue(item);
    if (selected === 'all') return true;
    return item.status === selected;
  };
  const unlinkedWaReceipts = waReceipts.filter(r=>!r.receipt_financial_id);
  const groups = companies
    .map(company => {
      const items = financials
        .filter(f => f.companyId === company.id)
        .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

      if (!items.length) return null;

      const paidItems = items.filter(f => f.status === 'paid');
      const pendingItems = items.filter(f => f.status !== 'paid');
      const overdueItems = pendingItems.filter(isOverdue);
      const nextPending = pendingItems[0] || null;

      const installmentsTotal = items.reduce(
        (sum, f) => sum + Number(f.amount || 0),
        0
      );

      const installmentsPaidAmount = paidItems.reduce(
        (sum, f) => sum + Number(f.amount || 0),
        0
      );

      const pendingAmount = pendingItems.reduce(
        (sum, f) => sum + Number(f.amount || 0),
        0
      );

      const first = items[0];
      const progress =
        items.length > 0
          ? Math.round((paidItems.length / items.length) * 100)
          : 0;

      return {
        company,
        items,
        first,
        paidItems,
        pendingItems,
        overdueItems,
        nextPending,
        installmentsTotal,
        installmentsPaidAmount,
        pendingAmount,
        progress,
        developmentAmount: Number(company.developmentAmount || 0),
        developmentPaidAmount: Number(company.developmentPaidAmount || 0),
        developmentPaidDate: company.developmentPaidDate || '',
        description: cleanDescription(first?.description),
        phone: nextPending?.customerPhone || first?.customerPhone || '',
        notes: nextPending?.paymentNotes || first?.paymentNotes || ''
      };
    })
    .filter(Boolean)
    .filter(group => {
      if (filter === 'pending') return group.items.some(f=>f.status==='pending');
      if (filter === 'in_review') return group.items.some(f=>f.status==='in_review');
      if (filter === 'overdue') return group.overdueItems.length > 0;
      if (filter === 'paid') return group.paidItems.length === group.items.length;
      return true;
    });

  const pendingTotal = financials
    .filter(f => f.status !== 'paid')
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);

  const paidTotal = financials
    .filter(f => f.status === 'paid')
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);

  const overdueCount = financials.filter(isOverdue).length;
  const grossReceivedTotal = calculateGrossReceived({ financials, projects, companies, oneTimeSales });
  const cashOutflowsTotal = summarizeCashOutflows(cashOutflows);
  const netReceivedTotal = grossReceivedTotal - cashOutflowsTotal.total;

  const beginGroupEdit = group => {
    setEditingCompanyId(group.company.id);
    setGroupEdit({
      description: group.description || '',
      developmentAmount: String(group.developmentAmount || 0),
      developmentPaidAmount: String(group.developmentPaidAmount || 0),
      developmentPaidDate: group.developmentPaidDate || '',
      installments: String(group.items.length || 1),
      amount: String(group.nextPending?.amount ?? group.first?.amount ?? ''),
      firstDueDate: group.first?.dueDate || '',
      customerPhone: group.phone || '',
      paymentNotes: group.notes || ''
    });
  };

  const saveGroupEdit = async group => {
    const amount = normalizeMoney(groupEdit.amount);
    const developmentAmount = normalizeMoney(groupEdit.developmentAmount || 0);
    const developmentPaidAmount = normalizeMoney(groupEdit.developmentPaidAmount || 0);
    const desiredCount = Math.max(1, Number(groupEdit.installments || 1));

    if (!Number.isFinite(amount) || amount <= 0) {
      return alert('Informe um valor válido para a parcela.');
    }

    if (!Number.isFinite(developmentAmount) || developmentAmount < 0) {
      return alert('Informe um valor válido para o desenvolvimento.');
    }

    if (!Number.isFinite(developmentPaidAmount) || developmentPaidAmount < 0) {
      return alert('Informe um valor válido para o desenvolvimento já pago.');
    }

    if (developmentPaidAmount > 0 && !groupEdit.developmentPaidDate) {
      return alert('Informe a data do pagamento do desenvolvimento.');
    }

    if (!groupEdit.firstDueDate) {
      return alert('Informe a data do primeiro vencimento.');
    }

    setLoading(true);

    try {
      await updateCompanyFinancialData(
        group.company.id,
        developmentAmount,
        developmentPaidAmount,
        groupEdit.developmentPaidDate || null
      );

      const currentItems = [...group.items].sort(
        (a, b) => new Date(a.dueDate) - new Date(b.dueDate)
      );

      if (desiredCount < currentItems.length) {
        const toDelete = currentItems.slice(desiredCount);

        if (toDelete.some(item => item.status === 'paid')) {
          throw new Error(
            'Não é possível reduzir a quantidade de parcelas removendo uma parcela já paga. Reabra a parcela antes, se realmente precisar alterar o plano.'
          );
        }

        for (const item of toDelete) {
          const r = await fetchSupabase(`/rest/v1/financials?id=eq.${item.id}`, {
            method: 'DELETE'
          });

          if (r.error) throw new Error(r.error.message || 'Erro ao remover parcela.');
        }

        setFinancials(current =>
          current.filter(f => !toDelete.some(item => item.id === f.id))
        );
      }

      const remainingItems = currentItems.slice(0, Math.min(desiredCount, currentItems.length));

      for (let index = 0; index < remainingItems.length; index++) {
        const item = remainingItems[index];
        const updates = {
          description:
            desiredCount > 1
              ? `${groupEdit.description.trim()} ${index + 1}/${desiredCount}`
              : groupEdit.description.trim(),
          amount,
          dueDate: makeDueDate(groupEdit.firstDueDate, index),
          customerPhone: String(groupEdit.customerPhone || '').replace(/\D/g, ''),
          paymentNotes: groupEdit.paymentNotes.trim() || null
        };

        const r = await fetchSupabase(`/rest/v1/financials?id=eq.${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify(updates)
        });

        if (r.error) throw new Error(r.error.message || 'Erro ao atualizar parcela.');

        setFinancials(current =>
          current.map(f => f.id === item.id ? { ...f, ...updates } : f)
        );
      }

      if (desiredCount > currentItems.length) {
        const created = [];

        for (let index = currentItems.length; index < desiredCount; index++) {
          const item = {
            id: generateId('FIN'),
            companyId: group.company.id,
            description:
              desiredCount > 1
                ? `${groupEdit.description.trim()} ${index + 1}/${desiredCount}`
                : groupEdit.description.trim(),
            amount,
            dueDate: makeDueDate(groupEdit.firstDueDate, index),
            status: 'pending',
            paymentMethod: 'pix',
            customerPhone: String(groupEdit.customerPhone || '').replace(/\D/g, ''),
            paymentNotes: groupEdit.paymentNotes.trim() || null,
            reminderSent: false,
            reminderSentAt: null,
            paidAt: null
          };

          const r = await fetchSupabase('/rest/v1/financials', {
            method: 'POST',
            body: JSON.stringify(item)
          });

          if (r.error) throw new Error(r.error.message || 'Erro ao criar nova parcela.');
          created.push(item);
        }

        setFinancials(current => [...current, ...created]);
      }

      setEditingCompanyId(null);
    } catch (err) {
      alert(err.message || 'Erro ao atualizar o financeiro do cliente.');
    } finally {
      setLoading(false);
    }
  };

  const deleteFinancialPlan = async group => {
    const confirmed = window.confirm(
      `Excluir todo o plano financeiro de ${group.company.name}?\n\n` +
      'Isso apagará todas as parcelas e zerará os valores de desenvolvimento financeiro deste cliente. ' +
      'O cadastro do cliente e os projetos não serão excluídos.'
    );

    if (!confirmed) return;

    setLoading(true);

    try {
      const deleteRes = await fetchSupabase(
        `/rest/v1/financials?companyId=eq.${encodeURIComponent(group.company.id)}`,
        { method: 'DELETE' }
      );

      if (deleteRes.error) {
        throw new Error(deleteRes.error.message || 'Erro ao excluir parcelas.');
      }

      const companyUpdates = {
        developmentAmount: 0,
        developmentPaidAmount: 0,
        paymentPlan: null
      };

      const companyRes = await fetchSupabase(
        `/rest/v1/companies?id=eq.${encodeURIComponent(group.company.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(companyUpdates)
        }
      );

      if (companyRes.error) {
        throw new Error(companyRes.error.message || 'Erro ao zerar dados financeiros do cliente.');
      }

      setFinancials(current =>
        current.filter(f => f.companyId !== group.company.id)
      );

      setCompanies(current =>
        current.map(c =>
          c.id === group.company.id ? { ...c, ...companyUpdates } : c
        )
      );

      if (expandedCompanyId === group.company.id) {
        setExpandedCompanyId(null);
      }

      if (editingCompanyId === group.company.id) {
        setEditingCompanyId(null);
      }

      alert('Plano financeiro excluído com sucesso.');
    } catch (err) {
      alert(err.message || 'Não foi possível excluir o plano financeiro.');
    } finally {
      setLoading(false);
    }
  };

  const markNextPaid = group => {
    const next = group.pendingItems[0];
    if (!next) return;
    if (next.status === 'in_review') {
      setExpandedCompanyId(group.company.id);
      setInstallmentFilters(old=>({...old,[group.company.id]:'in_review'}));
      return;
    }
    markPaid(next.id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="page-title">Financeiro</h2>
          <p className="page-subtitle">
            Um card por cliente, com todo o plano financeiro centralizado.
          </p>
        </div>

        <button type="button" className="mini-btn flex items-center gap-2" disabled={refreshingNotifications || loading} onClick={async () => {
          setRefreshingNotifications(true);
          try { await loadWaReceipts(); if (!(await refreshData('admin'))) alert('Alguns dados não puderam ser atualizados.'); }
          catch (_) { alert('Não foi possível atualizar os dados.'); }
          finally { setRefreshingNotifications(false); }
        }}><RefreshCw size={14} className={refreshingNotifications ? 'animate-spin' : ''}/> Atualizar dados</button>
        <div className="text-[10px] text-slate-500 bg-white border border-slate-200 rounded-lg px-3 py-2">
          PIX:{' '}
          <span className="text-slate-900">
            {financialSettings?.pix_key ? 'configurado' : 'não configurado'}
          </span>
        </div>
      </div>

      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="text-sm font-medium text-slate-900">Comprovantes aguardando identificação</h3><p className="text-xs text-slate-500">Vincule os arquivos sem parcela identificada. A conferência e a aprovação são feitas no financeiro da própria empresa.</p></div>
          <button type="button" className="mini-btn flex items-center gap-2" disabled={waLoading} onClick={async()=>{await loadWaReceipts();await refreshData('admin');}}><RefreshCw size={14}/> {waLoading?'Atualizando...':'Atualizar comprovantes'}</button>
        </div>
        {waError && <Notice type="error">{waError}</Notice>}
        {!waLoading && !waError && !unlinkedWaReceipts.length && <p className="text-sm text-slate-500">Nenhum comprovante aguardando identificação.</p>}
        {unlinkedWaReceipts.map(r=>{
          const key=r.instance_owner+':'+r.message_id;
          const choices=financials.filter(f=>waPhone(f.customerPhone)===r.phone && ['pending','in_review'].includes(f.status) && !String(f.receiptUrl||'').trim());
          return <div key={key} className="border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-sm text-slate-900">{r.phone} · {r.receipt_mime==='application/pdf'?'PDF':r.receipt_mime?'Imagem':'Arquivo'}</div><div className="text-xs text-slate-500">{new Date(r.received_at).toLocaleString('pt-BR')}</div></div><span className="text-xs text-slate-600">{r.receipt_financial_id?'Vinculado':r.receipt_path?'Aguardando vinculação':r.state==='review'?'Falha / revisar':'Processando / conferir'}</span></div>
            {r.receipt_path && <button type="button" className="mini-btn" onClick={()=>abrirComprovante('ls-whatsapp-receipts/'+r.receipt_path)}>Ver comprovante</button>}
            {(r.receipt_path || r.state==='review') && <button type="button" className="mini-btn" disabled={!!waBusy} onClick={()=>discardWaReceipt(r)}>Descartar comprovante</button>}
            {r.error_detail && <p className="text-xs text-red-600">{r.error_detail}</p>}
            {r.receipt_path && !r.receipt_financial_id && <div className="flex flex-wrap gap-2"><select className="input compact-input sm:max-w-md" value={waLink[key]||''} onChange={e=>setWaLink(old=>({...old,[key]:e.target.value}))}><option value="">Selecionar parcela do mesmo telefone</option>{choices.map(f=><option key={f.id} value={f.id}>{companies.find(c=>c.id===f.companyId)?.name||'Cliente'} – {f.description} – {money(f.amount)} – {dateBR(f.dueDate)}</option>)}</select><button type="button" className="mini-btn mini-btn-primary" disabled={!waLink[key]||!!waBusy} onClick={()=>linkWaReceipt(r,waLink[key])}>Vincular e colocar em análise</button></div>}
          </div>;
        })}
      </section>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2">
        <Metric icon={WalletCards} label="A receber" value={money(pendingTotal)} />
        <Metric icon={CheckCircle2} label="Recebido em parcelas" value={money(paidTotal)} />
        <Metric icon={Banknote} label="Recebimentos brutos (total)" value={money(grossReceivedTotal)} />
        <Metric icon={Receipt} label="Gastos (total)" value={cashOutflowsError ? '—' : money(cashOutflowsTotal.expenses)} />
        <Metric icon={WalletCards} label="Investimentos (total)" value={cashOutflowsError ? '—' : money(cashOutflowsTotal.investments)} />
        <Metric icon={CircleDollarSign} label="Saldo líquido calculado" value={cashOutflowsError ? '—' : money(netReceivedTotal)} />
        <Metric icon={AlertCircle} label="Vencidas" value={overdueCount} />
        <Metric icon={Users} label="Clientes" value={groups.length} />
      </div>
      {cashOutflowsError && <Notice type="error">Gastos e investimentos indisponíveis: {cashOutflowsError}</Notice>}
      <p className="text-[11px] text-slate-500">O saldo líquido soma parcelas pagas, desenvolvimentos e vendas avulsas recebidas e desconta gastos e investimentos registrados. Os valores brutos das cobranças são preservados.</p>

      <form
        onSubmit={create}
        className="card compact-card p-4 grid sm:grid-cols-2 xl:grid-cols-4 gap-3"
      >
        <Field label="Cliente">
          <select
            className="input compact-input"
            value={form.companyId}
            onChange={e => setForm({ ...form, companyId: e.target.value })}
            required
          >
            <option value="">Selecione...</option>
            {companies.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>

        <Field label="Descrição / contrato">
          <input
            className="input compact-input"
            value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
            placeholder="Ex: Sistema + mensalidade"
            required
          />
        </Field>

        <Field label="Valor do desenvolvimento">
          <input
            className="input compact-input"
            inputMode="decimal"
            value={form.developmentAmount}
            onChange={e => setForm({ ...form, developmentAmount: e.target.value })}
            placeholder="Ex: 7000"
          />
        </Field>

        <Field label="Desenvolvimento já pago">
          <input
            className="input compact-input"
            inputMode="decimal"
            value={form.developmentPaidAmount}
            onChange={e => setForm({ ...form, developmentPaidAmount: e.target.value })}
            placeholder="Ex: 2100"
          />
        </Field>

        <Field label="Data do pagamento do desenvolvimento">
          <input
            className="input compact-input"
            type="date"
            value={form.developmentPaidDate}
            onChange={e => setForm({ ...form, developmentPaidDate: e.target.value })}
            disabled={Number(normalizeMoney(form.developmentPaidAmount || 0)) <= 0}
          />
        </Field>

        <Field label="Quantidade de parcelas">
          <input
            className="input compact-input"
            type="number"
            min="1"
            max="60"
            value={form.installments}
            onChange={e => setForm({ ...form, installments: e.target.value })}
          />
        </Field>

        <Field label="Valor por parcela">
          <input
            className="input compact-input"
            inputMode="decimal"
            value={form.amount}
            onChange={e => setForm({ ...form, amount: e.target.value })}
            required
          />
        </Field>

        <Field label="1º vencimento">
          <input
            className="input compact-input"
            type="date"
            value={form.dueDate}
            onChange={e => setForm({ ...form, dueDate: e.target.value })}
            required
          />
        </Field>

        <Field label="WhatsApp">
          <input
            className="input compact-input"
            inputMode="tel"
            value={form.customerPhone}
            onChange={e =>
              setForm({
                ...form,
                customerPhone: e.target.value.replace(/\D/g, '')
              })
            }
            required
          />
        </Field>

        <div className="sm:col-span-2 xl:col-span-4">
          <Field label="Observação">
            <input
              className="input compact-input"
              value={form.paymentNotes}
              onChange={e => setForm({ ...form, paymentNotes: e.target.value })}
            />
          </Field>
        </div>

        <div className="sm:col-span-2 xl:col-span-4">
          <button className="mini-btn mini-btn-primary" disabled={loading}>
            {loading ? 'Criando...' : 'Criar plano financeiro'}
          </button>
        </div>
      </form>

      <div className="flex items-center gap-1.5 flex-wrap" aria-label="Filtrar empresas por situação financeira">
        <span className="text-xs text-slate-600 mr-1">Filtrar empresas:</span>
        {['all', 'pending', 'in_review', 'overdue', 'paid'].map(x => (
          <button
            key={x}
            type="button"
            aria-pressed={filter === x}
            onClick={() => {setFilter(x);setInstallmentFilters({});}}
            className={`mini-btn ${filter === x ? 'mini-btn-primary' : ''}`}
          >
            {x === 'all'
              ? 'Todos'
              : x === 'pending'
                ? 'Pendentes'
                : x === 'in_review'
                  ? 'Em análise'
                  : x === 'overdue'
                    ? 'Vencidos'
                    : 'Quitados'}
          </button>
        ))}
      </div>

      <div className="grid xl:grid-cols-2 gap-3">
        {groups.length ? groups.map(group => {
          const editing = editingCompanyId === group.company.id;
          const expanded = expandedCompanyId === group.company.id;
          const paidCount = group.paidItems.length;
          const totalCount = group.items.length;
          const allPaid = paidCount === totalCount;
          const hasOverdue = group.overdueItems.length > 0;
          const next = group.nextPending;
          const pendingCount = group.items.filter(f=>f.status==='pending').length;
          const reviewCount = group.items.filter(f=>f.status==='in_review').length;
          const installmentFilter = installmentFilters[group.company.id] || (filter==='all' ? 'all' : filter);
          const visibleInstallments = group.items.map((item,index)=>({item,index})).filter(({item})=>installmentMatches(item,installmentFilter));

          return (
            <article key={group.company.id} className="card compact-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-900 truncate">
                    {group.company.name}
                  </div>
                  <div className="text-[9px] text-slate-400 mt-0.5">
                    {group.company.cnpj || group.company.id}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1 text-[10px]"><CheckCircle2 size={12}/> {paidCount} paga(s)</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 px-2 py-1 text-[10px]"><Clock3 size={12}/> {pendingCount} pendente(s)</span>
                    {reviewCount>0 && <button type="button" className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-2 py-1 text-[10px]" onClick={()=>{setExpandedCompanyId(group.company.id);setInstallmentFilters(old=>({...old,[group.company.id]:'in_review'}));}}><Receipt size={12}/> {reviewCount} em análise</button>}
                  </div>
                </div>

                {!editing && (
                  <button
                    onClick={() => beginGroupEdit(group)}
                    className="mini-btn"
                  >
                    Editar financeiro
                  </button>
                )}
              </div>

              {editing ? (
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <div className="col-span-2">
                    <Field label="Descrição / contrato">
                      <input
                        className="input compact-input"
                        value={groupEdit.description}
                        onChange={e =>
                          setGroupEdit({ ...groupEdit, description: e.target.value })
                        }
                      />
                    </Field>
                  </div>

                  <Field label="Valor do desenvolvimento">
                    <input
                      className="input compact-input"
                      value={groupEdit.developmentAmount}
                      onChange={e =>
                        setGroupEdit({ ...groupEdit, developmentAmount: e.target.value })
                      }
                    />
                  </Field>

                  <Field label="Desenvolvimento já pago">
                    <input
                      className="input compact-input"
                      value={groupEdit.developmentPaidAmount}
                      onChange={e =>
                        setGroupEdit({ ...groupEdit, developmentPaidAmount: e.target.value })
                      }
                    />
                  </Field>

                  <Field label="Data do pagamento do desenvolvimento">
                    <input
                      type="date"
                      className="input compact-input"
                      value={groupEdit.developmentPaidDate || ''}
                      onChange={e =>
                        setGroupEdit({ ...groupEdit, developmentPaidDate: e.target.value })
                      }
                      disabled={Number(normalizeMoney(groupEdit.developmentPaidAmount || 0)) <= 0}
                    />
                  </Field>

                  <Field label="Quantidade de parcelas">
                    <input
                      type="number"
                      min="1"
                      max="60"
                      className="input compact-input"
                      value={groupEdit.installments}
                      onChange={e =>
                        setGroupEdit({ ...groupEdit, installments: e.target.value })
                      }
                    />
                  </Field>

                  <Field label="Valor por parcela">
                    <input
                      className="input compact-input"
                      value={groupEdit.amount}
                      onChange={e =>
                        setGroupEdit({ ...groupEdit, amount: e.target.value })
                      }
                    />
                  </Field>

                  <Field label="1º vencimento">
                    <input
                      type="date"
                      className="input compact-input"
                      value={groupEdit.firstDueDate}
                      onChange={e =>
                        setGroupEdit({ ...groupEdit, firstDueDate: e.target.value })
                      }
                    />
                  </Field>

                  <Field label="WhatsApp">
                    <input
                      className="input compact-input"
                      value={groupEdit.customerPhone}
                      onChange={e =>
                        setGroupEdit({ ...groupEdit, customerPhone: e.target.value })
                      }
                    />
                  </Field>

                  <div className="col-span-2">
                    <Field label="Observação">
                      <input
                        className="input compact-input"
                        value={groupEdit.paymentNotes}
                        onChange={e =>
                          setGroupEdit({ ...groupEdit, paymentNotes: e.target.value })
                        }
                      />
                    </Field>
                  </div>

                  <div className="col-span-2 text-[9px] text-slate-400">
                    Ao alterar a quantidade de parcelas ou o primeiro vencimento, o portal reorganiza automaticamente as parcelas mensais. Parcelas já pagas mantêm o status de pagamento.
                  </div>

                  <div className="col-span-2 flex gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingCompanyId(null)}
                      className="mini-btn"
                    >
                      Cancelar
                    </button>

                    <button
                      type="button"
                      onClick={() => saveGroupEdit(group)}
                      className="mini-btn mini-btn-primary"
                      disabled={loading}
                    >
                      {loading ? 'Salvando...' : 'Salvar financeiro'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mt-3 rounded-xl bg-slate-950 text-white px-4 py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[9px] uppercase tracking-wider text-slate-400">
                        Parcelas
                      </div>
                      <div className="text-[15px] mt-0.5">
                        {paidCount} de {totalCount} pagas
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[9px] uppercase tracking-wider text-slate-400">
                        Progresso
                      </div>
                      <div className="text-[15px] mt-0.5">
                        {group.progress}%
                      </div>
                    </div>
                  </div>

                  <div className="mt-2">
                    <Progress value={group.progress} />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                    <div className="mini-card">
                      <span>Desenvolvimento</span>
                      <b>{money(group.developmentAmount)}</b>
                    </div>

                    <div className="mini-card">
                      <span>Desenv. pago</span>
                      <b>{money(group.developmentPaidAmount)}</b>
                    </div>

                    <div className="mini-card">
                      <span>Parcela</span>
                      <b>{money(next?.amount ?? group.first?.amount)}</b>
                    </div>

                    <div className="mini-card">
                      <span>Total parcelas</span>
                      <b>{money(group.installmentsTotal)}</b>
                    </div>

                    <div className="mini-card">
                      <span>Próximo venc.</span>
                      <b>{next ? dateBR(next.dueDate) : 'Quitado'}</b>
                    </div>

                    <div className="mini-card">
                      <span>A receber</span>
                      <b>{money(group.pendingAmount)}</b>
                    </div>

                    <div className="mini-card">
                      <span>Status</span>
                      <b>
                        {allPaid
                          ? 'Quitado'
                          : hasOverdue
                            ? `${group.overdueItems.length} vencida(s)`
                            : 'Em dia'}
                      </b>
                    </div>

                    <div className="mini-card">
                      <span>Lembrete</span>
                      <b>
                        {next
                          ? next.reminderSent
                            ? 'Enviado'
                            : 'Pendente'
                          : '—'}
                      </b>
                    </div>
                  </div>

                  {group.notes && (
                    <div className="mini-card mt-2">
                      <span>Observação</span>
                      <b>{group.notes}</b>
                    </div>
                  )}
                </>
              )}

              {!editing && (
                <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-slate-100">
                  {!allPaid && (
                    <button
                      onClick={() => markNextPaid(group)}
                      className="mini-btn mini-btn-primary"
                    >
                      {next?.status==='in_review' ? 'Conferir próxima parcela' : 'Marcar próxima como paga'}
                    </button>
                  )}

                  <button
                    onClick={() =>
                      setExpandedCompanyId(expanded ? null : group.company.id)
                    }
                    className="mini-btn"
                  >
                    {expanded ? 'Ocultar parcelas' : 'Gerenciar parcelas'}
                  </button>

                  <button
                    onClick={() => deleteFinancialPlan(group)}
                    className="mini-btn text-red-600 border-red-100 hover:bg-red-50"
                    disabled={loading}
                  >
                    Excluir plano financeiro
                  </button>
                </div>
              )}

              {expanded && !editing && (
                <div className="mt-3 pt-3 border-t border-slate-100">
                  <div className="text-[9px] uppercase tracking-wider text-slate-400 mb-2">
                    Parcelas e comprovantes
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-3" aria-label={`Filtrar parcelas de ${group.company.name}`}>
                    {[['all','Todas',totalCount],['pending','Pendentes',pendingCount],['in_review','Em análise',reviewCount],['overdue','Vencidas',group.overdueItems.length],['paid','Pagas',paidCount]].map(([value,label,count])=>(
                      <button type="button" key={value} aria-pressed={installmentFilter===value} className={`mini-btn ${installmentFilter===value?'mini-btn-primary':''}`} onClick={()=>setInstallmentFilters(old=>({...old,[group.company.id]:value}))}>{label} ({count})</button>
                    ))}
                  </div>
                  {visibleInstallments.length===0 && <p className="text-xs text-slate-500 py-3">Nenhuma parcela neste filtro.</p>}
                  <div className="space-y-1.5">
                    {visibleInstallments.map(({item,index}) => {
                      const overdue = isOverdue(item);
                      const isPaid = item.status==='paid';
                      const isReview = item.status==='in_review';
                      const linkedReceipt = waReceipts.find(r=>String(r.receipt_financial_id)===String(item.id) && r.receipt_path && item.receiptUrl==='ls-whatsapp-receipts/'+r.receipt_path);

                      return (
                        <div
                          key={item.id}
                          className={`rounded-lg border border-l-4 px-3 py-2 grid grid-cols-1 sm:grid-cols-[80px_1fr_110px_auto] items-center gap-2 ${isPaid?'bg-emerald-50 border-emerald-200 border-l-emerald-500':isReview?'bg-amber-50 border-amber-200 border-l-amber-500':overdue?'bg-red-50 border-red-100 border-l-red-400':'bg-slate-50 border-slate-100 border-l-slate-300'}`}
                        >
                          <div>
                            <div className="text-[10px] text-slate-700">
                              {index + 1}/{totalCount}
                            </div>
                            <div className={`mt-1 inline-flex items-center gap-1 text-[10px] font-medium ${isPaid?'text-emerald-800':isReview?'text-amber-800':overdue?'text-red-700':'text-slate-600'}`}>
                              {isPaid?<><CheckCircle2 size={13}/> Paga</>:isReview?<><Receipt size={12}/> Em análise</>:overdue?'Vencida':'Pendente'}
                            </div>
                            {isPaid && item.paidAt && <div className="text-[9px] text-emerald-800 mt-1">{dateBR(item.paidAt)}</div>}
                          </div>

                          <input
                            type="date"
                            className="input compact-input"
                            value={item.dueDate || ''}
                            onChange={e =>
                              updateInstallment(item.id, { dueDate: e.target.value })
                            }
                          />

                          <input
                            className="input compact-input"
                            defaultValue={item.amount}
                            inputMode="decimal"
                            onBlur={e => {
                              const value = normalizeMoney(e.target.value);
                              if (Number.isFinite(value) && value > 0 && value !== Number(item.amount)) {
                                updateInstallment(item.id, { amount: value });
                              }
                            }}
                          />

                          <div className="flex items-center gap-1 justify-end">
                            {item.status === 'paid' ? (
                              <button
                                onClick={() => reopen(item.id)}
                                className="mini-btn"
                              >
                                Reabrir
                              </button>
                            ) : item.status === 'in_review' ? (
                              <span className="text-[10px] text-amber-800">Conferir abaixo</span>
                            ) : (
                              <button
                                onClick={() => markPaid(item.id)}
                                className="mini-btn"
                              >
                                Marcar paga
                              </button>
                            )}
                          </div>

                          {isReview && !item.receiptUrl && <div className="sm:col-span-4 flex flex-wrap items-center gap-2 text-xs text-amber-800"><span>Em análise, sem arquivo vinculado.</span><button type="button" className="mini-btn" onClick={()=>{if(confirm('Confirma o recebimento do pagamento desta parcela?')) markPaid(item.id);}}>Aprovar pagamento</button></div>}
                          {item.receiptUrl && (
                            <div className="sm:col-span-4 mt-1 rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2">
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <Receipt size={14} className="text-emerald-600 flex-none"/>
                                  <div className="min-w-0">
                                    <div className="text-[9px] uppercase tracking-wider text-emerald-700">
                                      Comprovante recebido
                                    </div>
                                    <div className="text-[9px] text-slate-500 truncate">
                                      Parcela {index + 1}/{totalCount}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button type="button" onClick={() => abrirComprovante(item.receiptUrl)} className="mini-btn">Ver comprovante</button>
                                  {isReview && <button type="button" disabled={!!waBusy} onClick={()=>{if(confirm('Confirma que o pagamento desta parcela foi conferido e recebido?')) markPaid(item.id);}} className="mini-btn mini-btn-primary">Aprovar pagamento</button>}
                                  {isReview && linkedReceipt && <button type="button" disabled={!!waBusy} onClick={()=>discardWaReceipt(linkedReceipt)} className="mini-btn text-red-600">Descartar comprovante</button>}
                                </div>
                              </div>

                              {!item.receiptUrl.startsWith('ls-whatsapp-receipts/') && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(item.receiptUrl) && (
                                <a
                                  href={item.receiptUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="block mt-2"
                                >
                                  <img
                                    src={item.receiptUrl}
                                    alt={`Comprovante da parcela ${index + 1}`}
                                    className="max-h-40 rounded-lg border border-emerald-100 object-contain bg-white"
                                  />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </article>
          );
        }) : (
          <div className="xl:col-span-2">
            <Empty
              title="Nenhum financeiro encontrado"
              text={filter==='all'?"Crie um plano financeiro para um cliente.":"Nenhuma empresa corresponde ao filtro selecionado."}
            />
          </div>
        )}
      </div>
    </div>
  );
}


const CASH_OUTFLOW_CATEGORIES = [
  'Marketing e anúncios', 'Software e assinaturas', 'Servidores e infraestrutura',
  'Equipamentos', 'Materiais e insumos', 'Serviços terceirizados',
  'Impostos e taxas', 'Operação e escritório', 'Outros'
];
const emptyCashOutflow = () => ({
  kind: 'gasto', category: 'Marketing e anúncios', description: '', amount: '',
  occurred_on: localDate(), notes: ''
});
// Aceita R$ 1.234,56, 1234,56, 1234.56 ou 1000, sem tratar separador de milhar como centavo.
const parseCashAmount = value => {
  const input = String(value ?? '').trim().replace(/^R\$\s*/, '').replace(/\s/g, '');
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(input))
    return Number(input.replace(/\./g, '').replace(',', '.'));
  if (/^\d+(?:[,.]\d{1,2})?$/.test(input)) return Number(input.replace(',', '.'));
  return NaN;
};

function AdminCashOutflows() {
  const { cashOutflows, setCashOutflows, cashOutflowsError, companies, financials, projects, oneTimeSales, fetchSupabase } = useContext(AppContext);
  const [form, setForm] = useState(emptyCashOutflow);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [month, setMonth] = useState(localMonth());
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [kindFilter, setKindFilter] = useState('all');

  const period = showAllMonths ? null : month;
  const gross = calculateGrossReceived({ financials, projects, companies, oneTimeSales }, period);
  const movements = summarizeCashOutflows(cashOutflows, period);
  const lifetimeGross = calculateGrossReceived({ financials, projects, companies, oneTimeSales });
  const lifetimeOutflows = summarizeCashOutflows(cashOutflows);
  const filtered = cashOutflows
    .filter(x => isInPeriod(x.occurred_on, period) && (kindFilter === 'all' || x.kind === kindFilter))
    .sort((a, b) => String(b.occurred_on).localeCompare(String(a.occurred_on)) || String(b.created_at).localeCompare(String(a.created_at)));

  const reset = () => { setForm(emptyCashOutflow()); setEditingId(null); setError(''); };
  const edit = item => {
    setForm({ kind:item.kind, category:item.category || 'Outros', description:item.description || '',
      amount:String(item.amount ?? ''), occurred_on:item.occurred_on || localDate(), notes:item.notes || '' });
    setEditingId(item.id);
    setError(''); setSuccess('');
    window.scrollTo({ top:0, behavior:'smooth' });
  };
  const save = async e => {
    e.preventDefault(); setError(''); setSuccess('');
    if (cashOutflowsError) return setError('O banco de dados de gastos e investimentos não está disponível. Configure-o antes de lançar valores.');
    const parsedAmount = parseCashAmount(form.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0)
      return setError('Digite um valor positivo com até duas casas decimais.');
    const amount = Math.round(parsedAmount * 100) / 100;
    if (!form.description.trim()) return setError('Descreva o gasto ou investimento.');
    if (!form.occurred_on) return setError('Informe a data do lançamento.');
    const record = { kind:form.kind, category:form.category, description:form.description.trim(),
      amount, occurred_on:form.occurred_on, notes:form.notes.trim() || null };
    setSaving(true);
    try {
      const result = await fetchSupabase(
        editingId ? `/rest/v1/ls_cash_outflows?id=eq.${encodeURIComponent(editingId)}` : '/rest/v1/ls_cash_outflows',
        { method: editingId ? 'PATCH' : 'POST', body: JSON.stringify(record) }
      );
      if (result.error) throw new Error(result.error.message || 'Erro ao registrar saída.');
      if (!Array.isArray(result.data) || result.data.length !== 1) throw new Error('O Supabase não confirmou o lançamento. Confira as permissões RLS.');
      const saved = result.data[0];
      if (editingId) setCashOutflows(old => old.map(x => x.id === editingId ? saved : x));
      else setCashOutflows(old => [saved, ...old]);
      const wasEditing = Boolean(editingId);
      reset(); setSuccess(wasEditing ? 'Lançamento atualizado e saldo recalculado.' : 'Lançamento salvo e descontado do saldo.');
    } catch (err) { setError(err.message || 'Não foi possível salvar.'); }
    finally { setSaving(false); }
  };
  const remove = async item => {
    if (!window.confirm(`Excluir o ${item.kind} "${item.description}" de ${money(item.amount)}? O saldo será recalculado.`)) return;
    setError(''); setSuccess('');
    const result = await fetchSupabase(`/rest/v1/ls_cash_outflows?id=eq.${encodeURIComponent(item.id)}`, { method:'DELETE' });
    if (result.error) return setError(result.error.message || 'Erro ao excluir o lançamento.');
    if (!Array.isArray(result.data) || result.data.length !== 1)
      return setError('O Supabase não confirmou a exclusão. Confira as permissões RLS.');
    setCashOutflows(old => old.filter(x => x.id !== item.id));
    if (editingId === item.id) reset();
    setSuccess('Lançamento excluído e saldo recalculado.');
  };

  return <div className="space-y-5">
    <div>
      <h2 className="page-title">Gastos e investimentos</h2>
      <p className="page-subtitle">Registre saídas de dinheiro. Cada lançamento reduz automaticamente o saldo líquido do Portal LS.</p>
    </div>
    {cashOutflowsError && <Notice type="error">Não foi possível carregar lançamentos: {cashOutflowsError}. Execute o arquivo SQL enviado no Supabase antes de usar esta tela.</Notice>}
    <div className="card p-4 flex flex-col sm:flex-row sm:items-end gap-3">
      <Field label="Período">
        <input className="input" type="month" value={month} onChange={e => { setMonth(e.target.value || localMonth()); setShowAllMonths(false); }} disabled={showAllMonths}/>
      </Field>
      <label className="inline-flex items-center gap-2 text-sm text-slate-700 pb-2">
        <input type="checkbox" checked={showAllMonths} onChange={e => setShowAllMonths(e.target.checked)} /> Ver todos os meses
      </label>
    </div>
    <div className="grid grid-cols-2 xl:grid-cols-5 gap-2 sm:gap-4">
      <Metric icon={Banknote} label="Recebido bruto" value={money(gross)}/>
      <Metric icon={Receipt} label="Gastos" value={cashOutflowsError ? '—' : money(movements.expenses)}/>
      <Metric icon={WalletCards} label="Investimentos" value={cashOutflowsError ? '—' : money(movements.investments)}/>
      <Metric icon={CircleDollarSign} label="Saldo após descontos" value={cashOutflowsError ? '—' : money(gross - movements.total)}/>
      <Metric icon={History} label="Saldo acumulado*" value={cashOutflowsError ? '—' : money(lifetimeGross - lifetimeOutflows.total)}/>
    </div>
    <p className="text-[11px] text-slate-500">* Saldo calculado com os lançamentos existentes no portal, sem saldo bancário inicial. Custos informados em vendas avulsas não são debitados novamente aqui; para descontá-los, cadastre-os como gastos apenas uma vez.</p>

    <form onSubmit={save} className="card p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h3 className="text-lg">{editingId ? 'Editar lançamento' : 'Novo gasto ou investimento'}</h3>
        {editingId && <button type="button" className="mini-btn" onClick={reset}>Cancelar edição</button>}
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {success && <Notice type="success">{success}</Notice>}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        <Field label="Tipo de saída">
          <select className="input" value={form.kind} onChange={e => setForm({...form, kind:e.target.value})} required>
            <option value="gasto">Gasto</option><option value="investimento">Investimento</option>
          </select>
        </Field>
        <Field label="Categoria">
          <select className="input" value={form.category} onChange={e => setForm({...form, category:e.target.value})} required>
            {CASH_OUTFLOW_CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
          </select>
        </Field>
        <Field label="Valor (R$)">
          <input className="input" inputMode="decimal" placeholder="Ex: 250,00" value={form.amount} onChange={e => setForm({...form, amount:e.target.value})} required/>
        </Field>
        <Field label="Descrição">
          <input className="input" placeholder="Ex: Créditos Google Ads" value={form.description} onChange={e => setForm({...form, description:e.target.value})} maxLength={200} required/>
        </Field>
        <Field label="Data do pagamento / saída">
          <input className="input" type="date" value={form.occurred_on} onChange={e => setForm({...form, occurred_on:e.target.value})} required/>
        </Field>
        <Field label="Observações (opcional)">
          <input className="input" placeholder="Ex: Campanha AutoPrime" value={form.notes} onChange={e => setForm({...form, notes:e.target.value})}/>
        </Field>
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="text-xs text-slate-500">O desconto será aplicado no mês da data informada.</span>
        <button className="btn-primary" disabled={saving || Boolean(cashOutflowsError)}>{saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Registrar saída'}</button>
      </div>
    </form>

    <div className="card p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h3 className="text-lg">Histórico de saídas</h3>
        <select className="input w-auto" value={kindFilter} onChange={e => setKindFilter(e.target.value)} aria-label="Filtrar tipo">
          <option value="all">Todos</option><option value="gasto">Somente gastos</option><option value="investimento">Somente investimentos</option>
        </select>
      </div>
      {!filtered.length ? <p className="text-sm text-slate-500">Nenhum lançamento encontrado neste período.</p> :
        <div className="space-y-2">{filtered.map(item => <div key={item.id} className="p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="font-medium text-slate-900 break-words">{item.description}</div>
            <div className="text-xs text-slate-500 mt-1">{item.kind === 'investimento' ? 'Investimento' : 'Gasto'} • {item.category} • {dateBR(item.occurred_on)}</div>
            {item.notes && <div className="text-xs text-slate-500 mt-1 break-words">{item.notes}</div>}
          </div>
          <div className="flex flex-wrap gap-2 items-center shrink-0">
            <span className="text-rose-700 font-medium">− {money(item.amount)}</span>
            <button className="mini-btn" type="button" onClick={() => edit(item)}>Editar</button>
            <button className="mini-btn mini-btn-danger" type="button" onClick={() => remove(item)}>Excluir</button>
          </div>
        </div>)}</div>}
    </div>
  </div>;
}

function AdminFinancialSettings(){
  const {setFinancialSettings,fetchSupabase}=useContext(AppContext);
  const [saved,setSaved]=useState(null);
  const [form,setForm]=useState({pix_key:'',pix_name:'',pix_bank:'',reminder_enabled:false});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [loadError,setLoadError]=useState('');
  const [notice,setNotice]=useState(null);
  const requestRef=useRef(0);

  const applySaved=row=>{
    if(!row || row.id!=='default') throw new Error('O Supabase não retornou o registro de configurações financeiras.');
    setSaved(row);
    setFinancialSettings(row);
    setForm({pix_key:String(row.pix_key??''),pix_name:String(row.pix_name??''),pix_bank:String(row.pix_bank??''),reminder_enabled:row.reminder_enabled===true});
  };

  const load=async()=>{
    const request=++requestRef.current;
    setLoading(true);setLoadError('');setNotice(null);
    try{
      const r=await fetchSupabase('/rest/v1/rpc/ls_admin_read_financial_settings',{method:'POST',body:JSON.stringify({})});
      if(request!==requestRef.current)return;
      if(r.error)throw new Error(r.error.message||'Falha na consulta ao Supabase.');
      applySaved(r.data);
    }catch(err){
      if(request!==requestRef.current)return;
      setSaved(null);
      setLoadError(err.message||'Não foi possível consultar as configurações.');
    }finally{
      if(request===requestRef.current)setLoading(false);
    }
  };

  useEffect(()=>{load();return()=>{requestRef.current++;};},[]);

  const setField=(key,value)=>{
    setForm(prev=>({...prev,[key]:value}));setNotice(null);
  };
  const dirty=!!saved && (form.pix_key!==String(saved.pix_key??'') || form.pix_name!==String(saved.pix_name??'') || form.pix_bank!==String(saved.pix_bank??'') || form.reminder_enabled!==(saved.reminder_enabled===true));
  const save=async e=>{
    e.preventDefault();
    if(loading||saving||!saved||loadError)return;
    const key=form.pix_key.trim(), name=form.pix_name.trim(), bank=form.pix_bank.trim();
    if(!key||!name){setNotice({type:'error',text:'Informe a chave PIX e o nome do favorecido.'});return;}
    if((key!==String(saved.pix_key??'') || name!==String(saved.pix_name??'') || bank!==String(saved.pix_bank??'')) && !window.confirm('Confirme que os novos dados PIX pertencem à LS Tecnologia. Eles serão usados no portal e nas próximas cobranças do WhatsApp. Deseja salvar?'))return;
    setSaving(true);setNotice(null);
    try{
      const r=await fetchSupabase('/rest/v1/rpc/ls_admin_save_financial_settings',{method:'POST',body:JSON.stringify({p_pix_key:key,p_pix_name:name,p_pix_bank:bank,p_reminder_enabled:form.reminder_enabled,p_expected:saved})});
      if(r.error)throw new Error(r.error.message||'Erro ao salvar as configurações.');
      if(!r.data||r.data.id!=='default'||r.data.pix_key!==key||r.data.pix_name!==name||String(r.data.pix_bank??'')!==bank||r.data.reminder_enabled!==form.reminder_enabled)throw new Error('Não foi possível confirmar os dados gravados. Atualize a consulta antes de tentar novamente.');
      applySaved(r.data);
      setNotice({type:'success',text:'Configurações financeiras salvas e confirmadas no Supabase.'});
    }catch(err){setNotice({type:'error',text:err.message||'Não foi possível salvar.'});}
    finally{setSaving(false);}
  };
  const copyPix=async()=>{
    try{await navigator.clipboard.writeText(String(saved.pix_key));setNotice({type:'success',text:'Chave PIX cadastrada copiada.'});}
    catch{setNotice({type:'error',text:'Não foi possível copiar automaticamente. Selecione a chave exibida para copiar.'});}
  };

  return <div className="max-w-3xl space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="page-title">Configurações financeiras</h2><p className="page-subtitle">Dados PIX usados no portal e nas mensagens automáticas do n8n.</p></div>
      <button type="button" className="btn-secondary flex items-center gap-2" disabled={loading||saving} onClick={()=>{if(!dirty||window.confirm('Descartar as alterações não salvas e atualizar os dados?'))load();}}><RefreshCw size={15} className={loading?'animate-spin':''}/> Atualizar dados</button>
    </div>
    {loading?<div className="card p-6 text-sm text-slate-500 flex items-center gap-2"><RefreshCw size={16} className="animate-spin"/> Consultando o Supabase...</div>:loadError?<Notice type="error">Não foi possível carregar os dados PIX: {loadError} Nenhuma alteração foi efetuada. Confira a instalação do SQL complementar e clique em Atualizar dados.</Notice>:saved&&<>
      <div className="card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-medium">Dados cadastrados no Supabase</h3><span className={`status ${saved.pix_key?'status-ok':'status-warn'}`}>{saved.pix_key?'PIX cadastrado':'PIX não cadastrado'}</span></div>
        <div><div className="text-xs text-slate-500 mb-1">Chave PIX atual</div><div className="flex flex-wrap items-center gap-3"><span className="text-base break-all select-all">{saved.pix_key||'Nenhuma chave cadastrada'}</span>{saved.pix_key&&<button type="button" className="mini-btn" onClick={copyPix} disabled={saving}>Copiar chave PIX</button>}</div></div>
        <div className="grid sm:grid-cols-2 gap-3"><div><p className="text-xs text-slate-500">Favorecido</p><p className="break-words">{saved.pix_name||'Não informado'}</p></div><div><p className="text-xs text-slate-500">Banco</p><p className="break-words">{saved.pix_bank||'Não informado'}</p></div></div>
        <p className="text-xs text-slate-500">Lembretes: {saved.reminder_enabled===true?'ativos':'desativados'}{saved.updated_at&&!Number.isNaN(new Date(saved.updated_at).getTime())?` • Última atualização: ${new Date(saved.updated_at).toLocaleString('pt-BR')}`:''}</p>
      </div>
      <form onSubmit={save} className="card p-6 sm:p-8 space-y-5">
        <div><h3 className="text-base font-medium">Alterar dados PIX</h3><p className="text-xs text-slate-500 mt-1">Confira a titularidade no banco antes de salvar. As mudanças valem para as próximas cobranças.</p></div>
        {notice&&<Notice type={notice.type}>{notice.text}</Notice>}
        <fieldset disabled={saving} className="space-y-5 min-w-0">
          <Field label="Chave PIX"><input className="input" placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" value={form.pix_key} onChange={e=>setField('pix_key',e.target.value)} required/></Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Nome do favorecido"><input className="input" placeholder="Ex: LS Tecnologia" value={form.pix_name} onChange={e=>setField('pix_name',e.target.value)} required/></Field>
            <Field label="Banco"><input className="input" placeholder="Ex: Nubank" value={form.pix_bank} onChange={e=>setField('pix_bank',e.target.value)}/></Field>
          </div>
          <label className="flex items-center gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100 cursor-pointer">
            <input type="checkbox" checked={form.reminder_enabled} onChange={e=>setField('reminder_enabled',e.target.checked)}/>
            <div><div className="text-sm text-slate-800">Lembretes automáticos ativos</div><div className="text-xs text-slate-500 mt-1">O n8n utiliza esta configuração para decidir se deve enviar cobranças.</div></div>
          </label>
          <button className="btn-primary" disabled={!dirty||saving}>{saving?'Salvando...':'Salvar configurações'}</button>
        </fieldset>
      </form>
    </>}
  </div>;
}

function AdminTickets(){
  const {tickets,setTickets,companies,fetchSupabase}=useContext(AppContext);
  const close=async id=>{const r=await fetchSupabase(`/rest/v1/tickets?id=eq.${id}`,{method:'PATCH',body:JSON.stringify({status:'closed'})});if(!r.error)setTickets(x=>x.map(t=>t.id===id?{...t,status:'closed'}:t));};
  return <div className="space-y-6"><div><h2 className="page-title">Suporte</h2><p className="page-subtitle">Chamados dos clientes.</p></div><div className="grid lg:grid-cols-2 gap-5">{tickets.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(t=><div key={t.id} className="card p-6"><div className="flex items-start justify-between gap-3"><div><div className="text-xs text-blue-600 font-normal uppercase">{companies.find(c=>c.id===t.companyId)?.name}</div><h3 className="font-normal text-lg mt-1">{t.title}</h3></div><span className={`status ${t.status==='open'?'status-warn':'status-muted'}`}>{t.status==='open'?'Aberto':'Fechado'}</span></div><p className="text-sm text-slate-600 mt-4 whitespace-pre-wrap">{t.description}</p><div className="mt-5 flex items-center justify-between"><span className="text-xs text-slate-400">{new Date(t.date).toLocaleString('pt-BR')}</span>{t.status==='open'&&<button onClick={()=>close(t.id)} className="btn-secondary">Encerrar</button>}</div></div>)}</div></div>;
}

function ClientPortal(){
  const [view,setView]=useState('home');
  const menu=[{id:'home',label:'Início',icon:LayoutDashboard},{id:'projects',label:'Projetos',icon:FolderKanban},{id:'financial',label:'Financeiro',icon:CreditCard},{id:'profile',label:'Minha conta',icon:Users}];
  const titles=Object.fromEntries(menu.map(x=>[x.id,x.label]));const content={home:<ClientHome go={setView}/>,projects:<ClientProjects/>,financial:<ClientFinancial/>,profile:<ClientProfile/>}[view];
  return <PortalShell menu={menu} currentView={view} setView={setView} title={titles[view]}>{content}</PortalShell>;
}

function ClientHome({go}){
  const {currentUser,companies,projects,financials}=useContext(AppContext);const company=companies.find(c=>c.id===currentUser.companyId);const mine=projects.filter(p=>p.companyId===currentUser.companyId);const open=financials.filter(f=>f.companyId===currentUser.companyId&&(f.status==='pending'||f.status==='in_review')).sort((a,b)=>new Date(a.dueDate)-new Date(b.dueDate));const next=open.find(f=>f.status==='pending')||open[0];
  return <div className="space-y-7"><div className="relative overflow-hidden rounded-[28px] bg-slate-950 text-white p-7 sm:p-10"><div className="absolute right-0 top-0 w-72 h-72 bg-blue-500/20 blur-3xl rounded-full"/><div className="relative"><p className="text-blue-300 text-sm font-normal">{company?.name}</p><h2 className="text-3xl sm:text-4xl font-normal mt-2">Olá, {currentUser.name?.split(' ')[0]}.</h2><p className="text-slate-400 mt-3">Acompanhe o que está acontecendo agora com a LS.</p></div></div><div className="grid xl:grid-cols-3 gap-5"><div className="xl:col-span-2 space-y-5">{mine.map(p=><div key={p.id} className="card p-6"><div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><h3 className="font-normal text-xl">{p.name}</h3><div className="mt-2"><StageBadge stage={p.stage}/></div></div><div className="text-right"><div className="text-3xl font-normal">{Number(p.progress||0)}%</div><div className="text-xs text-slate-400">concluído</div></div></div><div className="mt-5"><Progress value={p.progress}/></div><div className="grid sm:grid-cols-2 gap-3 mt-5"><InfoCard label="Próximo passo" value={p.nextStep||'A definir'}/><InfoCard label="Previsão" value={dateBR(p.deadline)}/></div><button onClick={()=>go('projects')} className="mt-5 text-sm font-normal text-blue-700 flex items-center gap-1">Ver detalhes <ArrowRight size={15}/></button></div>)}</div><div className="space-y-5"><div className="card p-6"><div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center"><BadgeDollarSign/></div><h3 className="font-normal mt-4">Próxima cobrança</h3>{next?<><div className="text-2xl font-normal mt-3">{money(next.amount)}</div><div className="text-sm text-slate-500">{next.description}</div><div className="text-xs text-slate-400 mt-2">Vencimento {dateBR(next.dueDate)}</div><button onClick={()=>go('financial')} className="btn-primary w-full mt-5">Ver financeiro</button></>:<p className="text-sm text-slate-500 mt-3">Nenhuma pendência financeira.</p>}</div></div></div></div>;
}

function ClientProjects(){
  const {currentUser,projects,history}=useContext(AppContext);const mine=projects.filter(p=>p.companyId===currentUser.companyId);const [id,setId]=useState(mine[0]?.id||'');const p=mine.find(x=>x.id===id)||mine[0];if(!p)return <Empty title="Nenhum projeto" text="Ainda não há desenvolvimentos vinculados à sua conta."/>;const h=history.filter(x=>x.projectId===p.id).sort((a,b)=>new Date(b.date)-new Date(a.date));
  const currentIndex=Math.max(0,PROJECT_STAGES.findIndex(([v])=>v===(p.stage||'planning')));
  return <div className="space-y-6"><div className="flex flex-col sm:flex-row justify-between gap-4"><div><h2 className="page-title">Seus projetos</h2><p className="page-subtitle">Etapas, entregas e histórico do desenvolvimento.</p></div><select className="input sm:max-w-xs" value={p.id} onChange={e=>setId(e.target.value)}>{mine.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></div><div className="card p-6 sm:p-8"><div className="flex flex-col md:flex-row md:items-center justify-between gap-4"><div><h3 className="text-2xl font-normal">{p.name}</h3><div className="mt-2"><StageBadge stage={p.stage}/></div></div><div className="text-4xl font-normal">{Number(p.progress||0)}%</div></div><div className="mt-6"><Progress value={p.progress}/></div><div className="grid sm:grid-cols-2 gap-4 mt-6"><InfoCard label="Próximo passo" value={p.nextStep||'A definir'}/><InfoCard label="Previsão de entrega" value={dateBR(p.deadline)}/></div>{p.observation&&<div className="mt-6 p-5 bg-blue-50 border border-blue-100 rounded-2xl"><div className="text-xs uppercase tracking-wider text-blue-600 font-normal">Última orientação da equipe</div><p className="mt-2 text-sm text-slate-700">{p.observation}</p></div>}</div><Panel title="Etapas do desenvolvimento" icon={Gauge}><div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">{PROJECT_STAGES.map(([v,l],i)=><div key={v} className={`p-3 rounded-2xl border text-center ${i<currentIndex?'bg-emerald-50 border-emerald-100 text-emerald-700':i===currentIndex?'bg-blue-600 border-blue-600 text-white':'bg-slate-50 border-slate-100 text-slate-400'}`}><div className="mx-auto w-7 h-7 rounded-full flex items-center justify-center bg-white/20 mb-2">{i<currentIndex?<Check size={15}/>:i+1}</div><div className="text-[11px] font-normal leading-tight">{l}</div></div>)}</div></Panel><Panel title="Histórico de atualizações" icon={History}><div className="space-y-5">{h.length?h.map(i=><div key={i.id} className="flex gap-4"><div className="w-2 h-2 mt-2 bg-blue-600 rounded-full flex-none"/><div><p className="text-sm font-normal">{i.description}</p><p className="text-xs text-slate-400 mt-1">{new Date(i.date).toLocaleString('pt-BR')}</p></div></div>):<p className="text-sm text-slate-500">Nenhuma atualização registrada.</p>}</div></Panel></div>;
}

function ClientFinancial(){
  const {currentUser,financials,financialSettings}=useContext(AppContext);
  const [copied,setCopied]=useState(false);
  const mine=financials.filter(f=>f.companyId===currentUser.companyId).sort((a,b)=>new Date(a.dueDate)-new Date(b.dueDate));
  const pending=mine.filter(f=>f.status==='pending'||f.status==='in_review').reduce((sum,f)=>sum+Number(f.amount||0),0);
  const copyPix=async()=>{
    if(!financialSettings?.pix_key)return;
    try{await navigator.clipboard.writeText(financialSettings.pix_key);setCopied(true);setTimeout(()=>setCopied(false),1800);}catch{alert('Não foi possível copiar automaticamente. Selecione a chave PIX manualmente.');}
  };
  const isOverdue=f=>f.status==='pending'&&f.dueDate&&new Date(`${f.dueDate}T23:59:59`)<new Date();

  return <div className="space-y-6">
    <div><h2 className="page-title">Financeiro</h2><p className="page-subtitle">Consulte suas cobranças e os dados PIX para pagamento.</p></div>
    <div className="grid sm:grid-cols-2 gap-4"><Metric icon={WalletCards} label="Em aberto" value={money(pending)}/><Metric icon={CheckCircle2} label="Pagas" value={mine.filter(f=>f.status==='paid').length}/></div>

    <div className="card p-6 sm:p-7 bg-gradient-to-br from-slate-950 to-slate-900 text-white border-slate-800">
      <div className="flex flex-col md:flex-row md:items-center gap-5">
        <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center"><BadgeDollarSign/></div>
        <div className="flex-1 min-w-0">
          <div className="text-xs uppercase tracking-wider text-slate-400">Pagamento via PIX</div>
          <div className="text-lg mt-2 break-all">{financialSettings?.pix_key||'Chave PIX ainda não cadastrada'}</div>
          <div className="text-sm text-slate-400 mt-2">{financialSettings?.pix_name||'LS Tecnologia'}{financialSettings?.pix_bank?` • ${financialSettings.pix_bank}`:''}</div>
        </div>
        {financialSettings?.pix_key&&<button onClick={copyPix} className="bg-white text-slate-950 rounded-xl px-4 py-3 text-sm">{copied?'Chave copiada':'Copiar chave PIX'}</button>}
      </div>
    </div>

    <div className="space-y-3">{mine.length?mine.map(f=>{
      const overdue=isOverdue(f);
      return <div key={f.id} className="card p-5 flex flex-col md:flex-row md:items-center gap-4">
        <div className="flex-1"><div className="font-normal">{f.description}</div><div className="text-sm text-slate-500 mt-1">Vencimento {dateBR(f.dueDate)}</div>{f.paymentNotes&&<div className="text-xs text-slate-400 mt-2">{f.paymentNotes}</div>}</div>
        <div className="font-normal text-xl">{money(f.amount)}</div>
        {overdue?<span className="status status-warn">Vencida</span>:<PaymentStatus status={f.status}/>} 
      </div>
    }):<Empty title="Nenhuma cobrança" text="Você não possui cobranças registradas no momento."/>}</div>

    <div className="text-xs text-slate-500 px-1">No dia do vencimento, a LS poderá enviar um único lembrete automático pelo WhatsApp com o valor e a chave PIX. Após a confirmação do pagamento, poderá enviar uma mensagem de agradecimento.</div>
  </div>;
}

function ClientSupport(){
  const {currentUser,tickets,setTickets,fetchSupabase,generateId}=useContext(AppContext);const [open,setOpen]=useState(false);const [f,setF]=useState({title:'',description:''});const mine=tickets.filter(t=>t.companyId===currentUser.companyId).sort((a,b)=>new Date(b.date)-new Date(a.date));
  const submit=async e=>{e.preventDefault();const item={id:generateId('TCK'),companyId:currentUser.companyId,title:f.title,description:f.description,status:'open',date:new Date().toISOString()};const r=await fetchSupabase('/rest/v1/tickets',{method:'POST',body:JSON.stringify(item)});if(r.error)return alert('Erro ao abrir chamado.');setTickets(x=>[item,...x]);setOpen(false);setF({title:'',description:''});};
  return <div className="space-y-6"><div className="flex flex-col sm:flex-row justify-between gap-4"><div><h2 className="page-title">Suporte LS</h2><p className="page-subtitle">Fale com a equipe e acompanhe suas solicitações.</p></div><button className="btn-primary" onClick={()=>setOpen(!open)}><Plus size={17}/> Novo chamado</button></div>{open&&<form onSubmit={submit} className="card p-6 space-y-4"><Field label="Assunto"><input className="input" value={f.title} onChange={e=>setF({...f,title:e.target.value})} required/></Field><Field label="Descrição"><textarea className="input min-h-28" value={f.description} onChange={e=>setF({...f,description:e.target.value})} required/></Field><button className="btn-primary">Enviar</button></form>}<div className="grid lg:grid-cols-2 gap-4">{mine.map(t=><div className="card p-6" key={t.id}><div className="flex justify-between gap-3"><h3 className="font-normal">{t.title}</h3><span className={`status ${t.status==='open'?'status-warn':'status-muted'}`}>{t.status==='open'?'Aberto':'Fechado'}</span></div><p className="text-sm text-slate-600 mt-3">{t.description}</p><p className="text-xs text-slate-400 mt-4">{new Date(t.date).toLocaleString('pt-BR')}</p></div>)}</div></div>;
}

function ClientProfile(){const {currentUser,companies}=useContext(AppContext);const c=companies.find(x=>x.id===currentUser.companyId);return <div className="max-w-3xl card p-7 sm:p-9"><div className="w-14 h-14 bg-slate-950 text-white rounded-2xl flex items-center justify-center"><Users/></div><h2 className="text-2xl font-normal mt-5">{currentUser.name}</h2><p className="text-slate-500">{currentUser.email}</p><div className="grid sm:grid-cols-2 gap-4 mt-7"><InfoCard label="Empresa" value={c?.name||'—'}/><InfoCard label="CNPJ" value={c?.cnpj||'—'}/><InfoCard label="Perfil" value="Cliente autorizado"/><InfoCard label="ID LS" value={c?.id||'—'}/></div></div>}

function Metric({icon:Icon,label,value}){return <div className="card metric-card p-3 sm:p-5"><div className="flex items-center gap-2 sm:gap-3"><div className="metric-icon w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center flex-none"><Icon size={17}/></div><div className="min-w-0"><div className="metric-label text-[9px] sm:text-[11px] uppercase tracking-wider font-normal text-slate-400 leading-tight">{label}</div><div className="metric-value text-sm sm:text-2xl font-normal truncate mt-0.5">{value}</div></div></div></div>}
function MiniStat({label,value}){return <div className="bg-slate-50 rounded-xl p-3"><div className="font-normal text-xs sm:text-sm truncate">{value}</div><div className="text-[10px] text-slate-400 mt-1">{label}</div></div>}
function Panel({title,icon:Icon,children}){return <section className="card p-6"><div className="flex items-center gap-2 mb-5"><div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center"><Icon size={17}/></div><h3 className="font-normal">{title}</h3></div>{children}</section>}
function ProjectCompact({p,company}){return <div className="p-4 rounded-2xl border border-slate-100"><div className="flex justify-between gap-3"><div><div className="font-normal">{p.name}</div><div className="text-xs text-slate-400">{company?.name}</div></div><StageBadge stage={p.stage}/></div><div className="mt-4"><Progress value={p.progress}/></div></div>}
function StageBadge({stage}){return <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-normal whitespace-nowrap">{STAGE_LABEL[stage]||'Planejamento'}</span>}
function PaymentStatus({status}){return <span className={`status ${status==='paid'?'status-ok':status==='in_review'?'status-info':'status-warn'}`}>{status==='paid'?'Pago':status==='in_review'?'Em análise':'Aguardando'}</span>}
function Progress({value}){const n=Math.max(0,Math.min(100,Number(value||0)));return <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all" style={{width:`${n}%`}}/></div>}
function InfoCard({label,value}){return <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100"><div className="text-[10px] uppercase tracking-wider font-normal text-slate-400">{label}</div><div className="font-normal mt-1 break-words">{value}</div></div>}
function Field({label,children}){return <label className="block"><span className="block text-xs font-normal text-slate-600 mb-2">{label}</span>{children}</label>}
function SearchBox({value,onChange}){return <div className="relative w-full sm:w-72"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none z-10"/><input className="input compact-input !pl-9" placeholder="Buscar cliente..." value={value} onChange={e=>onChange(e.target.value)}/></div>}
function Notice({type='info',children}){const cls=type==='error'?'bg-red-50 text-red-700 border-red-100':type==='success'?'bg-emerald-50 text-emerald-700 border-emerald-100':'bg-blue-50 text-blue-700 border-blue-100';return <div className={`p-3.5 rounded-xl border text-sm font-normal mb-4 ${cls}`}>{children}</div>}
function Empty({title,text}){return <div className="card p-12 text-center"><div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400"><BriefcaseBusiness/></div><h3 className="font-normal mt-4">{title}</h3><p className="text-sm text-slate-500 mt-1">{text}</p></div>}

function GlobalStyles(){return <style>{`
  .portal-ui{font-size:12.5px}
  .portal-ui .text-3xl{font-size:1.35rem!important;line-height:1.7rem!important}
  .portal-ui .text-2xl{font-size:1.15rem!important;line-height:1.5rem!important}
  .portal-ui .text-xl{font-size:1rem!important;line-height:1.35rem!important}
  .portal-ui .text-lg{font-size:.9rem!important;line-height:1.25rem!important}
  .portal-ui .text-sm{font-size:.76rem!important;line-height:1.05rem!important}
  .card{background:white;border:1px solid rgb(226 232 240);border-radius:16px;box-shadow:0 7px 24px rgba(15,23,42,.035)}
  .compact-card{box-shadow:0 4px 14px rgba(15,23,42,.025)}
  .input{width:100%;border:1px solid rgb(203 213 225);background:white;border-radius:10px;padding:.58rem .7rem;outline:none;transition:.2s;color:rgb(15 23 42);font-size:.76rem}
  .compact-input{padding:.48rem .6rem;font-size:.72rem;border-radius:9px}
  .input:focus{border-color:rgb(59 130 246);box-shadow:0 0 0 3px rgba(59,130,246,.08)}
  button{transform-origin:center;touch-action:manipulation}
  button:not(:disabled){transition:transform .08s ease,box-shadow .12s ease,filter .12s ease,background-color .12s ease,border-color .12s ease}
  button:not(:disabled):active{transform:translateY(1px) scale(.965);box-shadow:inset 0 2px 5px rgba(15,23,42,.16)!important}
  button:disabled{cursor:not-allowed}
  .btn-primary,.btn-dark,.btn-secondary{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;border-radius:10px;padding:.56rem .78rem;font-size:.74rem;font-weight:400;transition:.2s}
  .btn-primary{background:linear-gradient(135deg,#2563eb,#4f46e5);color:white;box-shadow:0 7px 14px rgba(37,99,235,.14)}
  .btn-primary:hover{filter:brightness(.95)} .btn-primary:disabled{opacity:.55}
  .btn-dark{background:#0f172a;color:white}.btn-secondary{background:white;border:1px solid #cbd5e1;color:#334155}
  .mini-btn{display:inline-flex;align-items:center;justify-content:center;border:1px solid #e2e8f0;background:white;color:#475569;border-radius:8px;padding:.38rem .58rem;font-size:.66rem;line-height:1;transition:.2s}
  .mini-btn:hover{background:#f8fafc}.mini-btn-primary{background:#0f172a;color:white;border-color:#0f172a}.mini-btn-primary:hover{background:#1e293b}
  .mini-btn-danger{background:#fff1f2;color:#be123c;border-color:#fecdd3}.mini-btn-danger:hover{background:#ffe4e6;border-color:#fda4af;color:#9f1239}.mini-btn-danger:disabled{opacity:.55}
  .mini-card{background:#f8fafc;border:1px solid #f1f5f9;border-radius:10px;padding:.55rem .65rem;min-width:0}
  .mini-card span{display:block;font-size:.58rem;text-transform:uppercase;letter-spacing:.07em;color:#94a3b8;margin-bottom:.18rem}
  .mini-card b{display:block;font-size:.7rem;line-height:1rem;font-weight:400;color:#334155;overflow-wrap:anywhere}
  .page-title{font-size:1.25rem;line-height:1.55rem;font-weight:400;letter-spacing:-.025em;color:#0f172a}.page-subtitle{font-size:.72rem;color:#64748b;margin-top:.12rem}
  .status{display:inline-flex;align-items:center;justify-content:center;padding:.28rem .52rem;border-radius:999px;font-size:.61rem;font-weight:400;white-space:nowrap}
  .status-ok{background:#dcfce7;color:#15803d}.status-warn{background:#fff7ed;color:#c2410c}.status-info{background:#eff6ff;color:#1d4ed8}.status-muted{background:#f1f5f9;color:#64748b}
  @media(max-width:640px){
    .portal-ui{font-size:11.5px}
    .page-title{font-size:1.08rem}
    .card{border-radius:13px}
    .dashboard-root{gap:.75rem}
    .dashboard-heading h2{font-size:1.05rem!important;line-height:1.2rem!important}
    .dashboard-heading p{font-size:.58rem!important;line-height:.82rem!important;margin-top:.1rem!important}
    .dashboard-metrics{gap:.48rem!important}
    .metric-card{min-height:64px;padding:.62rem!important}
    .metric-label{font-size:.52rem!important;letter-spacing:.055em!important}
    .metric-value{font-size:.84rem!important;line-height:1rem!important}
    .metric-icon{width:30px!important;height:30px!important;border-radius:10px!important}
    .dashboard-chart-card{padding:.7rem!important}
    .dashboard-chart-card .text-sm{font-size:.62rem!important}
    .dashboard-chart-card .text-2xl{font-size:.9rem!important;line-height:1.05rem!important}
    .dashboard-charts{gap:.6rem!important}
    .dashboard-panels{gap:.7rem!important}
    .dashboard-panels .card{padding:.8rem!important}
  }
`}</style>}
