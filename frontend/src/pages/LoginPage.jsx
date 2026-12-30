import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  CheckCircle2,
  ShieldCheck,
  ArrowRight,
  Activity,
  Bell,
  BarChart3,
  Layers,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import appLogo from '../assets/logo/TECHFAB.png';
import appLogoDarkBg from '../assets/logo/TECHFAB-darkbg.png';
import heroBg from '../assets/Sensor-MountedRetainingWallRoadway.png';
import { formatAssetUrl, getPublicTenantLogo } from '../api/apiClient';

const FEATURES = [
  { icon: Activity, title: 'Real-time Monitoring', desc: 'Continuous structural health data' },
  { icon: Bell, title: 'Alerts & Notifications', desc: 'Instant safety alerts' },
  { icon: BarChart3, title: 'Data Analytics & Reports', desc: 'Trends, insights & compliance reports' },
  { icon: ShieldCheck, title: 'Structural Safety', desc: 'Ensure long-term stability' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('superadmin');
  const [password, setPassword] = useState('superadmin123');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [showForgotHint, setShowForgotHint] = useState(false);

  const [displayLogo, setDisplayLogo] = useState(() => {
    try {
      const cached = localStorage.getItem('tiltmeter_org_logo');
      if (cached) return cached;
    } catch { }
    return appLogo;
  });
  const [orgName, setOrgName] = useState(() => {
    try {
      return localStorage.getItem('tiltmeter_org_name') || '';
    } catch {
      return '';
    }
  });

  React.useEffect(() => {
    getPublicTenantLogo()
      .then((res) => {
        if (res?.logoUrl) {
          setDisplayLogo(res.logoUrl);
          localStorage.setItem('tiltmeter_org_logo', res.logoUrl);
          if (res.name) {
            setOrgName(res.name);
            localStorage.setItem('tiltmeter_org_name', res.name);
          }
        } else {
          const cached = localStorage.getItem('tiltmeter_org_logo');
          if (cached) setDisplayLogo(cached);
          const cachedName = localStorage.getItem('tiltmeter_org_name');
          if (cachedName) setOrgName(cachedName);
        }
      })
      .catch(() => {
        const cachedLogo = localStorage.getItem('tiltmeter_org_logo');
        setDisplayLogo(cachedLogo || appLogo);
      });
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const res = await login(username, password);
      if (res?.user?.role === 'SUPER_ADMIN') {
        setDisplayLogo(appLogo);
        setOrgName('');
      } else {
        const newLogo = res?.user?.Organization?.logoUrl || res?.user?.organizationLogo;
        setDisplayLogo(newLogo || appLogo);
        setOrgName(res?.user?.Organization?.name || '');
      }
      if (!rememberMe) {
        try { localStorage.removeItem('tiltmeter_org_name'); } catch { }
      }
      setSuccess(`Welcome back, ${res.user.fullName || res.user.username}!`);
      setTimeout(() => navigate('/'), 450);
    } catch (err) {
      setError(err.message || 'Invalid login credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row relative overflow-hidden bg-[#f4f8fc] font-sans">
      {/* LEFT HERO PANEL (Sensor-Mounted Retaining Wall background) */}
      <div className="relative lg:w-[58%] min-h-[420px] lg:min-h-screen flex flex-col justify-between overflow-hidden">
        {/* Background photo */}
        <img
          src={heroBg}
          alt="Sensor-mounted retaining wall roadway"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />

        {/* Deep navy gradient overlay for crisp text legibility */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(105deg, rgba(6,22,42,0.92) 0%, rgba(8,29,54,0.82) 38%, rgba(10,36,64,0.34) 72%, rgba(8,28,50,0.45) 100%)',
          }}
        />
        <div
          className="absolute inset-x-0 bottom-0 h-44"
          style={{ background: 'linear-gradient(0deg, rgba(4,16,32,0.92) 0%, rgba(4,16,32,0) 100%)' }}
        />

        {/* Slanted diagonal edge divider (desktop) */}
        <svg
          viewBox="0 0 120 1000"
          preserveAspectRatio="none"
          className="hidden lg:block absolute top-0 right-[-1px] h-full w-28 z-20 pointer-events-none"
        >
          <path d="M 105 0 C 75 260, 42 580, 0 1000 L 120 1000 L 120 0 Z" fill="#f4f8fc" />
          <path d="M 105 0 C 75 260, 42 580, 0 1000" fill="none" stroke="#38bdf8" strokeWidth="3.5" strokeOpacity="0.85" />
        </svg>

        {/* Top-left Brand Header */}
        <div className="relative z-10 px-6 sm:px-10 pt-7 flex items-center gap-4">
          <img src={appLogoDarkBg} alt="TechGI" className="h-12 sm:h-14 w-auto object-contain shrink-0" />
          <div className="h-8 w-px bg-white/30" />
          <div className="text-xs sm:text-sm text-white/90 leading-tight font-medium">
            At the Heart of
            <br />
            Geosynthetic Activity
          </div>
        </div>

        {/* Center Hero Typography + Features */}
        <div className="relative z-10 px-6 sm:px-10 py-8 flex flex-col xl:flex-row xl:items-end justify-between gap-6">
          <div className="max-w-md space-y-5">
            <div>
              <h1 className="text-4xl sm:text-5xl xl:text-[54px] font-bold italic tracking-tight leading-none text-white drop-shadow-sm">
                Smart<span className="text-[#22d3ee]">Wall</span>
                <sup className="text-lg sm:text-xl font-normal not-italic text-[#22d3ee] ml-0.5">®</sup>
              </h1>
              <p className="mt-3 text-base sm:text-lg text-white/95 leading-snug font-medium">
                Intelligent Retaining Wall
                <br />
                Monitoring &amp; Safety Platform
              </p>
              <div className="mt-3 h-1 w-12 rounded-full bg-[#22d3ee]" />
            </div>

            <div className="space-y-3 pt-1">
              {FEATURES.map(({ icon: Icon, title, desc }) => (
                <div key={title} className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-white/12 backdrop-blur-sm border border-white/25 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white leading-tight">{title}</div>
                    <div className="text-xs text-slate-200/85 mt-0.5">{desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom Design Standards Bar */}
        <div className="relative z-10 px-6 sm:px-10 py-3.5 bg-[#041428]/85 backdrop-blur-sm border-t border-cyan-400/30 flex flex-wrap items-center gap-6 text-xs sm:text-sm font-semibold text-white/95">
          <div className="inline-flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-300" />
            <span>AASHTO – LRFD</span>
          </div>
          <div className="h-4 w-px bg-white/30" />
          <div className="inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-300" />
            <span>IS 18591: 2024</span>
          </div>
        </div>
      </div>

      {/* RIGHT SIGN-IN PANEL */}
      <div className="relative flex-1 flex flex-col justify-center items-center px-6 sm:px-10 lg:px-12 py-12 bg-[#f4f8fc] overflow-hidden">
        {/* Subtle geometric mountain wireframe accent at bottom */}
        <svg
          viewBox="0 0 600 180"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 w-full h-40 pointer-events-none opacity-45"
        >
          <path d="M0 180 L90 120 L180 155 L295 75 L410 140 L515 95 L600 135 L600 180 Z" fill="#dbeafe" fillOpacity="0.65" />
          <path d="M0 180 L90 120 L180 155 L295 75 L410 140 L515 95 L600 135" fill="none" stroke="#93c5fd" strokeWidth="1.2" />
          <path d="M0 180 L140 135 L240 165 L350 95 L465 150 L560 118 L600 148" fill="none" stroke="#bfdbfe" strokeWidth="1" />
        </svg>

        <div className="relative z-10 w-full max-w-md space-y-6">
          {/* Techfab Logo & Title */}
          <div className="flex flex-col items-center text-center space-y-3">
            <img
              src={formatAssetUrl(displayLogo) || appLogo}
              alt="TechGI Logo"
              onError={(e) => {
                if (e.currentTarget.src !== appLogo) {
                  e.currentTarget.src = appLogo;
                }
              }}
              className="h-20 sm:h-24 w-auto object-contain"
            />
            <div className="h-0.5 w-10 rounded-full bg-red-600" />
            <div>
              <h2 className="text-2xl sm:text-[28px] font-bold text-[#0b1f3a] tracking-tight">
                Sign In to{' '}
                <span className="italic text-[#0d4ea6]">
                  SmartWall<sup className="text-xs not-italic ml-0.5">®</sup>
                </span>
              </h2>
              {orgName && (
                <div className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 text-[11px] font-medium">
                  {orgName}
                </div>
              )}
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5">
                Industrial Inclinometer Telemetry &amp; Safety Platform
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}

          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {showForgotHint && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs">
              Please contact your organization administrator to reset your password.
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Username / Operator ID
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#0d4ea6] transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-10 py-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#0d4ea6] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-0.5">
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#0d4ea6]"
                />
                <span>Remember me</span>
              </label>
              <button
                type="button"
                onClick={() => setShowForgotHint((v) => !v)}
                className="text-[#0d4ea6] hover:underline font-medium cursor-pointer"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl text-white font-semibold text-sm shadow-lg shadow-blue-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer hover:brightness-105 disabled:opacity-70"
              style={{ background: 'linear-gradient(90deg, #0077c8 0%, #0d4ea6 100%)' }}
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
