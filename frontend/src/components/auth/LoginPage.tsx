import React, { useState } from 'react';
import { Eye, EyeOff, AlertCircle, ArrowRight, LoaderCircle, User, Lock } from 'lucide-react';
import { api } from '../../services/api';
import { useAppSettings } from '../../context/SettingsContext';

import { CompanyBrand } from '../common/CompanyBrand';
import { ShelfScanPreview } from './ShelfScanPreview';
import './login.css';

export const LoginPage: React.FC = () => {
  const { setCurrentUser, updateSettings, refreshRbac } = useAppSettings();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    setError(null);
    setForgotNotice(false);
    try {
      const res = await api.login(email.trim(), password);
      const user = res.user || {};
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.replaceState({}, '', '/');
      }
      if (user.company_name || user.store_code) {
        updateSettings({
          ...(user.company_name ? { companyName: user.company_name, brandName: user.company_name } : {}),
          ...(user.store_code ? { facilityCode: user.store_code } : {}),
        });
      }
      setCurrentUser({
        id: user.id || 0,
        name: user.name || email.trim(),
        email: user.email || email.trim(),
        role: user.role || 'Warehouse Operator',
        company_id: user.company_id,
        company_code: user.company_code,
        company_name: user.company_name,
        store_code: user.store_code,
        avatarUrl: user.avatar_url || undefined,
        token: res.access_token || 'authenticated'
      });
      await refreshRbac();
    } catch (err: any) {
      setError(
        err?.message === 'Authentication failed'
          ? 'Invalid email/username, or password.'
          : err?.message || 'Sign-in failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="sign-in">
      <div className="signin-card">
        <div className="signin-column">
          <header className="signin-brand"><CompanyBrand /></header>
          <section className="signin-form-section" aria-labelledby="signin-title">
            <h1 id="signin-title">Sign In</h1>
            <span className="signin-accent-bar" aria-hidden="true" />
            <p className="signin-intro">Sign in to continue to your warehouse.</p>
            <form onSubmit={handleSubmit} className="signin-form" aria-busy={loading}>
              {error && <p role="alert" className="signin-message tone-danger"><AlertCircle size={17} />{error}</p>}
              <div className="signin-field">
                <div className="signin-input-wrap">
                  <User size={18} className="signin-input-icon" aria-hidden="true" />
                  <input
                    id="login-id"
                    aria-label="Email or username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Email or username"
                    required
                    value={email}
                    onChange={event => setEmail(event.target.value)}
                  />
                </div>
              </div>
              <div className="signin-field">
                <div className="signin-input-wrap signin-password">
                  <Lock size={18} className="signin-input-icon" aria-hidden="true" />
                  <input
                    id="login-password"
                    aria-label="Password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    required
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    className="signin-eye-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(value => !value)}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <div className="signin-options">
                <label>
                  <input type="checkbox" checked={rememberMe} onChange={event => setRememberMe(event.target.checked)} />
                  <span>Remember me</span>
                </label>
                <button type="button" aria-expanded={forgotNotice} aria-controls="password-help" onClick={() => setForgotNotice(value => !value)}>
                  Forgot password?
                </button>
              </div>
              <p id="password-help" hidden={!forgotNotice} className="signin-help">
                Contact your administrator to reset your password.
              </p>
              <button type="submit" disabled={loading} className="action-primary signin-submit">
                <span className="signin-submit-label">{loading ? 'Signing in…' : 'Sign In'}</span>
                {loading ? <LoaderCircle size={18} className="animate-spin" /> : <ArrowRight size={18} className="signin-arrow" />}
              </button>
            </form>
          </section>
        </div>
        <ShelfScanPreview />
      </div>
    </main>
  );
};
