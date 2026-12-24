import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mail,
  Sparkles,
  User as UserIcon,
  AlertCircle,
} from 'lucide-react';
import { sound } from '../utils/audio';

export type AuthMode = 'login' | 'register';

interface AuthPagesProps {
  mode: AuthMode;
  onChangeMode: (mode: AuthMode) => void;
  onSuccess: () => void;
  onContinueAsGuest?: () => void;
  notice?: string | null;
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const msg = (err as { message?: string })?.message || '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Please enable it or use Continue with Google.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In or use Continue with Google.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email or password did not match. If you have ever used Continue with Google with this email, sign in with Google, or use Forgot password to set a new password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completion.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This preview domain is not authorized in Firebase Auth settings. Check Authorized Domains in Firebase Console.';
    default:
      return msg || 'Authentication failed. Please try again.';
  }
}

const GoogleIcon: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.5 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5 0-.9-.1-1.3H12z"
    />
    <path
      fill="#34A853"
      d="M3.6 7.3l3.2 2.4C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.5 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.3z"
    />
    <path
      fill="#FBBC05"
      d="M12 21.5c2.5 0 4.6-.8 6.1-2.2l-2.9-2.4c-.8.5-1.8.9-3.2.9-2.4 0-4.5-1.6-5.2-3.8l-3.2 2.5c1.5 2.9 4.6 5 8.4 5z"
    />
    <path
      fill="#4285F4"
      d="M21.1 14.2c0-.5 0-.9-.1-1.3H12v3.9h5.4c-.3 1.2-1 2.2-2.2 2.9l2.9 2.4c1.7-1.6 3-4.1 3-7.9z"
    />
  </svg>
);

export const AuthPages: React.FC<AuthPagesProps> = ({
  mode,
  onChangeMode,
  onSuccess,
  onContinueAsGuest,
  notice,
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const isRegister = mode === 'register';

  const switchMode = (nextMode: AuthMode) => {
    sound.playClick();
    setErrorMsg(null);
    setInfoMsg(null);
    onChangeMode(nextMode);
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('Please enter your email address.');
      return;
    }

    if (isRegister) {
      const trimmedName = fullName.trim();
      if (!trimmedName) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      if (isRegister) {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: fullName.trim().slice(0, 80) });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal if verification email rate-limited
        }
        sound.playSuccess();
        onSuccess();
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
        sound.playSuccess();
        onSuccess();
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleLoading(true);
    try {
      sound.playClick();
      await signInWithPopup(auth, googleProvider);
      sound.playSuccess();
      onSuccess();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('Enter your email address above first, then click Forgot password.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      sound.playSuccess();
      setInfoMsg(`Password reset email sent to ${trimmedEmail}. Check your inbox.`);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[#0d1117] text-slate-100 flex flex-col lg:flex-row overflow-y-auto font-dm-sans relative">
      {/* Blueprint grid backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(79,195,247,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(79,195,247,0.12) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />

      {/* Left Architectural Showcase Column */}
      <div className="relative z-10 lg:w-[46%] xl:w-[48%] p-8 lg:p-14 flex flex-col justify-between bg-[#0a0f1d]/90 ring-1 ring-[#1e3a5f]/50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#4fc3f7] to-[#2563eb] flex items-center justify-center font-bebas text-2xl text-[#0d1117] shadow-lg shadow-cyan-500/20">
            SS
          </div>
          <div>
            <div className="font-bebas text-2xl tracking-[2.5px] text-[#4fc3f7] leading-none">
              SS DESIGN STUDIO
            </div>
            <div className="text-[10px] font-dm-mono uppercase tracking-[2px] text-slate-400 mt-0.5">
              SS Developments · Architectural CAD
            </div>
          </div>
        </div>

        <div className="my-10 lg:my-0 space-y-6 max-w-lg">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#111c33] ring-1 ring-[#1e3a5f] text-[11px] font-dm-mono text-[#4fc3f7]">
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span>CLOUD WORKSPACE · 2D CAD + 3D HOLOGRAM</span>
          </div>

          <h1 className="font-bebas text-5xl sm:text-6xl tracking-[1.5px] text-white leading-[0.95]">
            DRAFT PRECISION FLOOR PLANS IN THE CLOUD.
          </h1>

          <p className="text-sm text-slate-400 leading-relaxed">
            Sign in to sync architectural blueprints across devices, generate layouts with Gemini AI, inspect 3D walkthroughs, and run structural BOQ & Vastu audits.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="p-3.5 rounded-xl bg-[#111827]/90 ring-1 ring-[#1e293b]">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#4fc3f7] mb-1">
                <Layers className="w-4 h-4" />
                <span>Cloud Floor Plan Sync</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Save unlimited CAD blueprints, plot setbacks, and layer configurations to Firestore.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#111827]/90 ring-1 ring-[#1e293b]">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 mb-1">
                <Sparkles className="w-4 h-4" />
                <span>ARIA AI Architect</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Text-to-floorplan synthesis, live compliance audits, and instant furniture zoning.
              </p>
            </div>
          </div>
        </div>

        <div className="text-[11px] font-dm-mono text-slate-500 flex items-center justify-between">
          <span>SCALE 1:50 · 20PX = 1.0M</span>
          <span>SECURED BY FIREBASE AUTH</span>
        </div>
      </div>

      {/* Right Auth Form Column */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-[#111827]/95 ring-1 ring-[#1e3a5f] rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
          {/* Mode Switcher Tabs */}
          <div className="flex bg-[#0a0f1d] p-1 rounded-xl ring-1 ring-[#1e293b]">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`flex-1 py-2 rounded-lg text-xs font-dm-mono uppercase tracking-wider cursor-pointer transition-all ${
                !isRegister
                  ? 'bg-[#1e3a5f] text-[#4fc3f7] font-bold shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`flex-1 py-2 rounded-lg text-xs font-dm-mono uppercase tracking-wider cursor-pointer transition-all ${
                isRegister
                  ? 'bg-[#1e3a5f] text-[#4fc3f7] font-bold shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Heading */}
          <div>
            <h2 className="font-bebas text-3xl tracking-[1.5px] text-white leading-none">
              {isRegister ? 'CREATE ARCHITECT ACCOUNT' : 'SIGN IN TO STUDIO'}
            </h2>
            <p className="text-xs text-slate-400 mt-1.5">
              {isRegister
                ? 'Register with email & password or continue with Google.'
                : 'Welcome back. Access your saved blueprints and AI tools.'}
            </p>
          </div>

          {/* Error / Info Alerts */}
          {notice && !errorMsg && !infoMsg && (
            <div className="p-3 rounded-xl bg-[#111c33] ring-1 ring-[#1e3a5f] text-[#4fc3f7] text-xs">{notice}</div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/50 ring-1 ring-red-500/40 text-red-200 text-xs flex items-start gap-2.5 leading-relaxed">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-950/50 ring-1 ring-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2.5 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Google OAuth Button */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading || googleLoading}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-xs flex items-center justify-center gap-2.5 cursor-pointer transition-all shadow-md disabled:opacity-50 active:scale-[0.99]"
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
            ) : (
              <GoogleIcon />
            )}
            <span>Continue with Google</span>
          </button>

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-[1px] bg-[#1e293b]" />
            <span className="text-[10px] font-dm-mono uppercase tracking-widest text-slate-500">
              or with email
            </span>
            <div className="flex-1 h-[1px] bg-[#1e293b]" />
          </div>

          {/* Email / Password Form */}
          <form onSubmit={handleEmailAuth} className="space-y-4">
            {isRegister && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-dm-mono uppercase tracking-wider text-slate-300 block">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Elena Vance, AIA"
                    maxLength={80}
                    required
                    className="w-full bg-[#0a0f1d] ring-1 ring-[#1e3a5f] focus:ring-[#4fc3f7] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-all"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[11px] font-dm-mono uppercase tracking-wider text-slate-300 block">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="architect@studio.com"
                  maxLength={254}
                  required
                  autoComplete="email"
                  className="w-full bg-[#0a0f1d] ring-1 ring-[#1e3a5f] focus:ring-[#4fc3f7] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-all"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-dm-mono uppercase tracking-wider text-slate-300">
                  Password
                </label>
                {!isRegister && (
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    className="text-[11px] text-[#4fc3f7] hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>Forgot password?</span>
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isRegister ? 'Minimum 6 characters' : 'Enter your password'}
                  minLength={6}
                  required
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  className="w-full bg-[#0a0f1d] ring-1 ring-[#1e3a5f] focus:ring-[#4fc3f7] rounded-xl pl-10 pr-10 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isRegister && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-dm-mono uppercase tracking-wider text-slate-300 block">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    minLength={6}
                    required
                    autoComplete="new-password"
                    className="w-full bg-[#0a0f1d] ring-1 ring-[#1e3a5f] focus:ring-[#4fc3f7] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-all"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#4fc3f7] hover:opacity-95 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all shadow-lg shadow-cyan-500/15 disabled:opacity-50 active:scale-[0.99]"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isRegister ? 'Creating Account...' : 'Signing In...'}</span>
                </>
              ) : (
                <>
                  <span>{isRegister ? 'Create Studio Account' : 'Sign In to Studio'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Footer mode switch + optional guest studio access */}
          <div className="pt-2 space-y-2.5 text-center">
            <p className="text-xs text-slate-400">
              {isRegister ? 'Already have an account?' : "Don't have an account yet?"}{' '}
              <button
                type="button"
                onClick={() => switchMode(isRegister ? 'login' : 'register')}
                className="text-[#4fc3f7] font-semibold hover:underline cursor-pointer"
              >
                {isRegister ? 'Sign In' : 'Register'}
              </button>
            </p>

            {onContinueAsGuest && (
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onContinueAsGuest();
                }}
                className="text-[11px] font-dm-mono text-slate-500 hover:text-slate-300 underline cursor-pointer"
              >
                Continue to Studio as Guest (local draft only)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
