import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  UserRoundCheck,
} from 'lucide-react';
import {
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutFirebase,
  signUpWithEmail,
} from '../firebase';
import strikerLogoImg from '../assets/images/striker_khan_crest_board_v4_1797426239271.jpg';

interface LoginScreenProps {
  unverifiedUser: User | null;
  onUserVerified: (user: User) => void;
  onContinueAsGuest: () => void;
}

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed. Please try again.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/unauthorized-domain':
      return 'This website domain is not yet authorized for Google sign-in. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Email & password sign-in is not enabled yet in Firebase Console. Use Continue with Google, or enable Email/Password under Authentication → Sign-in method.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Could not sign in right now. Please try again.';
  }
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  unverifiedUser,
  onUserVerified,
  onContinueAsGuest,
}) => {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const user = await signInWithGoogle();
      onUserVerified(user);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('Please enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      if (authMode === 'signup') {
        const user = await signUpWithEmail(email, password, displayName);
        if (user.emailVerified) {
          onUserVerified(user);
        } else {
          setInfoMsg(
            `Verification link sent to ${user.email}. Click the link in your inbox, then tap "I've Verified" below.`
          );
        }
      } else {
        const user = await signInWithEmail(email, password);
        if (user.emailVerified) {
          onUserVerified(user);
        } else {
          setInfoMsg(
            'Please verify your email address first using the link sent to your inbox.'
          );
        }
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg('Enter your email address above first so we can send a reset link.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setInfoMsg(`Password reset email sent to ${email.trim()}.`);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerified = async () => {
    if (!unverifiedUser) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await unverifiedUser.reload();
      if (unverifiedUser.emailVerified) {
        onUserVerified(unverifiedUser);
      } else {
        setErrorMsg('Not verified yet. Open the verification email in your inbox and click the link.');
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await resendVerificationEmail(unverifiedUser);
      setInfoMsg(`Verification email resent to ${unverifiedUser.email}.`);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen lg:h-dvh lg:overflow-hidden bg-carrom-dots flex flex-col items-center justify-center p-4 sm:p-6 lg:px-10 lg:py-4">
      <div className="w-full max-w-md lg:max-w-5xl xl:max-w-6xl grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-10 xl:gap-14 lg:items-center">
        {/* Arcade Title Crest */}
        <div className="text-center space-y-2.5 lg:space-y-4">
          <div className="inline-flex items-center justify-center w-24 h-24 sm:w-28 sm:h-28 lg:w-36 lg:h-36 xl:w-44 xl:h-44 rounded-[28px] lg:rounded-[34px] border-[3.5px] border-[#18192B] bg-[#18192B] shadow-[0_6px_0_#18192B] overflow-hidden">
            <img
              src={strikerLogoImg}
              alt="Striker Khan blazing 3D carrom striker emblem with Rabab and Pagrri"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <h1 className="font-arcade text-4xl sm:text-5xl lg:text-6xl xl:text-7xl tracking-wider uppercase leading-none select-none">
            <span className="arcade-word-striker block">STRIKER</span>
            <span className="arcade-word-khan block mt-0.5">KHAN</span>
          </h1>
          <p className="text-xs sm:text-sm lg:text-base xl:text-lg font-bold text-[#3B3C4E] max-w-sm lg:max-w-md mx-auto">
            Carrom Scoreboard, Bobbleheads &amp; Custom Sound FX
          </p>
        </div>

        {/* Main Login Card */}
        <div className="comic-card rounded-[30px] p-5 sm:p-7 lg:p-6 xl:p-7 space-y-5 lg:space-y-3.5 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
          {unverifiedUser ? (
            <div className="space-y-4 text-center">
              <div className="w-12 h-12 rounded-2xl border-2 border-[#18192B] bg-[#F6CA38] flex items-center justify-center mx-auto">
                <Mail className="w-6 h-6 text-[#18192B]" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold text-[#18192B]">
                  Verify Your Email
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm text-[#4B4D63]">
                  We sent a verification link to{' '}
                  <span className="font-bold text-[#18192B]">{unverifiedUser.email}</span>. Click it
                  to unlock your private cloud sounds and match records.
                </p>
              </div>

              {errorMsg && (
                <p className="text-xs font-bold text-[#E12D39] bg-[#FEE2E2] rounded-xl px-3 py-2">
                  {errorMsg}
                </p>
              )}
              {infoMsg && (
                <p className="text-xs font-bold text-[#1D56E2] bg-[#E0ECFF] rounded-xl px-3 py-2">
                  {infoMsg}
                </p>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCheckVerified()}
                  className="comic-btn w-full bg-[#1D56E2] text-white py-3 px-5 rounded-full text-sm font-bold flex items-center justify-center gap-2 min-h-[48px]"
                >
                  <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                  I&apos;ve Verified — Enter App
                </button>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleResendVerification()}
                    className="text-xs font-bold text-[#1D56E2] hover:underline"
                  >
                    Resend email
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void signOutFirebase()}
                    className="text-xs font-bold text-[#4B4D63] hover:text-[#18192B]"
                  >
                    Use another account
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="text-center space-y-1.5">
                <h2 className="font-display text-2xl font-bold text-[#18192B]">
                  Sign in to Continue
                </h2>
                <p className="text-xs sm:text-sm text-[#4B4D63] leading-relaxed">
                  Keep your uploaded sounds, winning songs, selfies, and match records saved
                  privately so only you can access them on any login.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl border-2 border-[#E12D39] bg-[#FFF0F1] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]"
                >
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div
                  role="status"
                  className="rounded-2xl border-2 border-[#1D56E2] bg-[#EEF5FF] px-3.5 py-2.5 text-xs font-bold text-[#1D56E2]"
                >
                  {infoMsg}
                </div>
              )}

              {/* Primary Google Login */}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleLogin()}
                style={{ backgroundColor: '#FFFFFF', backgroundImage: 'linear-gradient(#FFFFFF, #FFFFFF)', color: '#18192B' }}
                className="comic-btn w-full bg-white text-[#18192B] hover:bg-[#FAF7EB] py-3.5 lg:py-3 px-5 rounded-full text-sm sm:text-base font-bold flex items-center justify-center gap-3 min-h-[52px] lg:min-h-[48px]"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.14H1.02v3.14C3.03 21.14 7.19 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.03 14.01c-.25-.73-.39-1.51-.39-2.31s.14-1.58.39-2.31V6.25H1.02A11.98 11.98 0 0 0 0 11.7c0 1.94.46 3.77 1.02 5.45l4.01-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.03 2.86 1.02 6.25l4.01 3.14C6.01 6.44 8.76 4.75 12 4.75Z"
                  />
                </svg>
                <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
              </button>

              {/* Divider + Other Way to Sign In */}
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t-2 border-[#E5DEC9]" />
                <button
                  type="button"
                  onClick={() => {
                    setShowEmailForm((v) => !v);
                    setErrorMsg(null);
                  }}
                  className="mx-3 text-xs font-bold text-[#4B4D63] hover:text-[#18192B] flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {showEmailForm ? 'Hide Email Login' : 'Or sign in with Email'}
                </button>
                <div className="flex-grow border-t-2 border-[#E5DEC9]" />
              </div>

              {showEmailForm && (
                <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-[#18192B] bg-[#F7F3E3] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('signin');
                        setErrorMsg(null);
                      }}
                      className={`py-2 rounded-xl text-xs font-bold transition-colors ${
                        authMode === 'signin'
                          ? 'bg-[#18192B] text-white'
                          : 'text-[#18192B] hover:bg-white/60'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('signup');
                        setErrorMsg(null);
                      }}
                      className={`py-2 rounded-xl text-xs font-bold transition-colors ${
                        authMode === 'signup'
                          ? 'bg-[#18192B] text-white'
                          : 'text-[#18192B] hover:bg-white/60'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>

                  {authMode === 'signup' && (
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-[#585A70] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        maxLength={60}
                        placeholder="Your Name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full rounded-2xl border-2 border-[#18192B] bg-white pl-10 pr-3.5 py-2.5 text-sm font-semibold text-[#18192B] focus:outline-none focus:ring-2 focus:ring-[#F6CA38]"
                      />
                    </div>
                  )}

                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#585A70] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      placeholder="Email address"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-2xl border-2 border-[#18192B] bg-white pl-10 pr-3.5 py-2.5 text-sm font-semibold text-[#18192B] focus:outline-none focus:ring-2 focus:ring-[#F6CA38]"
                    />
                  </div>

                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#585A70] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Password (min 6 chars)"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-2xl border-2 border-[#18192B] bg-white pl-10 pr-3.5 py-2.5 text-sm font-semibold text-[#18192B] focus:outline-none focus:ring-2 focus:ring-[#F6CA38]"
                    />
                  </div>

                  {authMode === 'signin' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleForgotPassword()}
                        className="text-xs font-bold text-[#1D56E2] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="comic-btn w-full bg-[#F6CA38] text-[#18192B] py-3 px-5 rounded-full text-sm font-bold flex items-center justify-center gap-2 min-h-[48px]"
                  >
                    <span>
                      {busy
                        ? 'Please wait...'
                        : authMode === 'signup'
                        ? 'Create Account'
                        : 'Sign In with Email'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {/* Guest Mode */}
              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onContinueAsGuest}
                  style={{ backgroundColor: '#FAF7EB', backgroundImage: 'linear-gradient(#FAF7EB, #FAF7EB)', color: '#18192B' }}
                  className="comic-btn w-full bg-[#FAF7EB] text-[#18192B] hover:bg-[#F6CA38]/30 py-3 lg:py-2.5 px-5 rounded-full text-sm sm:text-base font-bold flex items-center justify-center gap-2.5 min-h-[48px] lg:min-h-[44px]"
                >
                  <UserRoundCheck className="w-4 h-4 text-[#E12D39] shrink-0" />
                  <span>Continue as Guest</span>
                </button>
                <p className="text-center text-[11px] font-medium text-[#585A70] px-2">
                  Default sounds work, but scores, characters, and added music will not be saved after you leave.
                </p>
              </div>

              <div className="flex items-center justify-center gap-2 pt-1 text-[11px] font-semibold text-[#585A70]">
                <ShieldCheck className="w-4 h-4 text-[#1D56E2] shrink-0" />
                <span>Sign in for private cloud storage • Only you can see saved data</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
