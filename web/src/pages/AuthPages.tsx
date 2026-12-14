import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorText, passwordOk, setAccessToken } from '../api';
import { useAuth } from '../auth';

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-wrap">
      <aside className="auth-aside">
        <h2>Employee Management System</h2>
        <p>University workforce records, attendance, and leave. Accounts are issued by an administrator.</p>
      </aside>
      <div className="auth-main">{children}</div>
    </div>
  );
}

export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (auth.ready && auth.me?.user.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (auth.ready && auth.me) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await auth.login(email.trim(), password);
      navigate('/');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <form className="card auth-card form" onSubmit={(event) => void onSubmit(event)}>
        <h1>Sign in</h1>
        <p className="muted">Use the account an administrator created for you. Registration is not public.</p>
        {!auth.ready ? <p className="loading">Checking for an existing session…</p> : null}
        {error ? <p className="alert">{error}</p> : null}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
        <button className="btn" type="submit" disabled={busy || !auth.ready}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <div className="auth-links">
          <Link to="/forgot-password">Forgot password</Link>
          <Link to="/accept-invite">I have an invitation token</Link>
        </div>
      </form>
    </AuthFrame>
  );
}

export function ForgotPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api<{ message: string }>('/api/v1/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setMessage(result.message);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <form className="card auth-card form" onSubmit={(event) => void onSubmit(event)}>
        <h1>Reset password</h1>
        <p className="muted">If the email belongs to an account, a reset message is sent. The reply is the same either way.</p>
        {error ? <p className="alert">{error}</p> : null}
        {message ? <p className="ok">{message}</p> : null}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <button className="btn" disabled={busy} type="submit">{busy ? 'Sending…' : 'Send reset email'}</button>
        <Link to="/login">Back to sign in</Link>
      </form>
    </AuthFrame>
  );
}

export function TokenPasswordPage({ title, hint }: { title: string; hint: string }) {
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!passwordOk(password)) {
      setError('Use 8 to 72 characters, including a letter and a number.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ message: string }>('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: token.trim(), newPassword: password }),
      });
      setMessage(result.message);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <form className="card auth-card form" onSubmit={(event) => void onSubmit(event)}>
        <h1>{title}</h1>
        <p className="muted">{hint}</p>
        {error ? <p className="alert">{error}</p> : null}
        {message ? <p className="ok">{message} <Link to="/login">Sign in</Link></p> : null}
        <label>Token<textarea value={token} onChange={(e) => setToken(e.target.value)} required rows={3} /></label>
        <label>New password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" /></label>
        <p className="muted">8 to 72 characters, with at least one letter and one number.</p>
        <button className="btn" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </AuthFrame>
  );
}

export function ChangePasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const forced = Boolean(auth.me?.user.mustChangePassword);

  if (auth.ready && !auth.me) return <Navigate to="/login" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!passwordOk(newPassword)) {
      setError('Use 8 to 72 characters, including a letter and a number.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api('/api/v1/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setAccessToken(null);
      await auth.logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <form className="card auth-card form" onSubmit={(event) => void onSubmit(event)}>
        <h1>{forced ? 'Choose a new password' : 'Change password'}</h1>
        <p className="muted">
          {forced
            ? 'This account must change its password before the rest of the system can be used.'
            : 'Changing the password signs you out of every device.'}
        </p>
        {error ? <p className="alert">{error}</p> : null}
        <label>Current password<input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required autoComplete="current-password" /></label>
        <label>New password<input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required autoComplete="new-password" /></label>
        <button className="btn" disabled={busy} type="submit">{busy ? 'Updating…' : 'Update password'}</button>
        {!forced ? <Link to="/profile">Cancel</Link> : null}
      </form>
    </AuthFrame>
  );
}
