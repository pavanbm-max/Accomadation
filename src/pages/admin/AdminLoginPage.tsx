import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Lock, Mail, Key, ShieldCheck } from 'lucide-react';

export const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await signIn(email, password);
      if (res.error) {
        toastError(res.error);
      } else {
        toastSuccess('Signed in successfully.');
        navigate('/admin');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center p-4 sm:p-6 text-[#F0FDF9]">
      <div className="w-full max-w-md rounded-2xl bg-[#071117]/95 border border-[#00F5B8]/20 shadow-[0_20px_50px_rgba(0,0,0,0.7)] p-6 sm:p-8 space-y-6 relative overflow-hidden">
        {/* Subtle IGNITRON Watermark */}
        <img
          src="/ignitron-2k26-logo.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute -right-10 -bottom-6 w-60 opacity-[0.04] object-contain"
        />
        {/* Luminous Top Hairline */}
        <div 
          aria-hidden="true" 
          className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#00F5B8]/50 to-transparent" 
        />

        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#00F5B8]/10 border border-[#00F5B8]/25 text-[11px] font-mono font-semibold text-[#00F5B8] uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Authorized Access Only</span>
          </div>
          <h1 className="text-2xl font-bold text-[#F0FDF9] font-heading tracking-tight pt-1">
            Staff &amp; Desk Portal
          </h1>
          <p className="text-xs text-[#94ACB5] max-w-xs mx-auto leading-relaxed">
            Sign in with your designated hostel accommodation administration or volunteer credentials.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#F0FDF9] uppercase tracking-wider font-mono">
              Staff email address
            </label>
            <div className="relative group">
              <Mail className="w-4 h-4 text-[#7E9DA7] group-focus-within:text-[#00F5B8] transition-colors duration-200 absolute left-3.5 top-3.5 pointer-events-none z-10" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="warden@hostel.in"
                className="w-full h-11 pl-10 pr-4 rounded-lg border border-[#00F5B8]/20 bg-[#051117] text-[#F0FDF9] placeholder:text-[#7E9DA7] hover:border-[#00F5B8]/45 hover:bg-[#081B22] focus:outline-none focus:ring-2 focus:ring-[#00F5B8]/30 focus:border-[#00F5B8] focus:shadow-[0_0_16px_rgba(0,245,184,0.2)] text-sm transition-all duration-200"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#F0FDF9] uppercase tracking-wider font-mono">
              Terminal password
            </label>
            <div className="relative group">
              <Key className="w-4 h-4 text-[#7E9DA7] group-focus-within:text-[#00F5B8] transition-colors duration-200 absolute left-3.5 top-3.5 pointer-events-none z-10" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 pl-10 pr-4 rounded-lg border border-[#00F5B8]/20 bg-[#051117] text-[#F0FDF9] placeholder:text-[#7E9DA7] hover:border-[#00F5B8]/45 hover:bg-[#081B22] focus:outline-none focus:ring-2 focus:ring-[#00F5B8]/30 focus:border-[#00F5B8] focus:shadow-[0_0_16px_rgba(0,245,184,0.2)] text-sm transition-all duration-200"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-primary w-full h-12 text-sm font-bold flex items-center justify-center gap-2 rounded-xl shadow-[0_0_20px_rgba(0,245,184,0.3)] hover:shadow-[0_0_32px_rgba(0,245,184,0.5)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] transition-all duration-200 group mt-2"
          >
            <Lock className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
            <span>{isSubmitting ? 'Authenticating...' : 'Sign in to Terminal'}</span>
          </button>
        </form>

        <div className="pt-4 border-t border-[#00F5B8]/15 text-center space-y-2 text-xs text-[#94ACB5]">
          <div>Accounts are managed by the hostel administration.</div>
          <div className="text-[11px] text-[#7E9DA7] flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
            <span>Need credentials?</span>
            <a href="tel:+919980745913" className="text-[#00F5B8] hover:underline font-mono">+91 99807 45913</a>
            <span aria-hidden="true" className="text-white/20">|</span>
            <a href="mailto:pavan.b.m1598@gmail.com" className="text-[#00F5B8] hover:underline font-mono">pavan.b.m1598@gmail.com</a>
          </div>
        </div>
      </div>
    </div>
  );
};
