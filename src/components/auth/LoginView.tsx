import React, { useState } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const LoginView: React.FC = () => {
  const { login, loginWithGoogle } = useApp();
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [showSupportInfo, setShowSupportInfo] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanAcc = account.trim();
    if (!cleanAcc) {
      setErrorMessage('Vui lòng nhập email hoặc tên đăng nhập.');
      return;
    }
    if (!password) {
      setErrorMessage('Vui lòng nhập mật khẩu.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login(cleanAcc, password, rememberMe);
      setIsLoading(false);
      if (!res.success) {
        setErrorMessage(res.message || 'Tài khoản hoặc mật khẩu không chính xác.');
      }
    } catch (e: any) {
      setIsLoading(false);
      setErrorMessage(e?.message || 'Lỗi kết nối máy chủ.');
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setIsGoogleLoading(true);
    try {
      const res = await loginWithGoogle(rememberMe);
      setIsGoogleLoading(false);
      if (!res.success) {
        setErrorMessage(res.message || 'Đăng nhập bằng Gmail thất bại.');
      }
    } catch (e: any) {
      setIsGoogleLoading(false);
      setErrorMessage(e?.message || 'Lỗi kết nối khi đăng nhập bằng Gmail.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6 font-sans text-slate-900">
      <div className="w-full max-w-[420px] space-y-6">
        {/* Main Login Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 sm:p-8 space-y-6">
          {/* Clean Brand Header */}
          <div className="text-center space-y-3">
            <img
              src="/assets/aistudio/Logo_TH-THCS_NDA_83dbe655.png"
              alt="Logo Trường TH&THCS Nguyễn Đình Anh"
              className="w-20 h-20 object-contain mx-auto select-none"
            />
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight text-balance">
                Sổ Chủ Nhiệm Điện Tử
              </h1>
              <p className="text-xs text-slate-500">
                Trường TH&amp;THCS Nguyễn Đình Anh <span aria-hidden="true">·</span> Năm học 2026–2027
              </p>
            </div>
          </div>

          {/* Error Alert */}
          {errorMessage && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMessage}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="login-account"
                className="block text-xs font-semibold text-slate-700"
              >
                Email hoặc tên đăng nhập
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  id="login-account"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="ten@gmail.com"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  className="w-full h-11 pl-10 pr-3.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:ring-2 focus:ring-sky-600/15 focus:outline-hidden transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="Nhập mật khẩu"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 pl-10 pr-10 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:ring-2 focus:ring-sky-600/15 focus:outline-hidden transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="p-2 absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sky-600 rounded-lg cursor-pointer"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Utility Row */}
            <div className="flex items-center justify-between text-xs pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 text-sky-700 rounded-sm border-slate-300 focus:ring-sky-600 cursor-pointer"
                />
                <span className="text-slate-600">Ghi nhớ đăng nhập</span>
              </label>

              <button
                type="button"
                onClick={() => setShowSupportInfo((v) => !v)}
                className="text-slate-500 hover:text-sky-700 hover:underline cursor-pointer font-medium whitespace-nowrap shrink-0"
              >
                Quên mật khẩu?
              </button>
            </div>

            {showSupportInfo && (
              <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 leading-relaxed space-y-1">
                <p>
                  Thầy/Cô có thể dùng nút <strong>Đăng nhập bằng Gmail</strong> với đúng email đã đăng ký, hoặc liên hệ Ban Giám Hiệu / Quản trị viên nhà trường để đặt lại mật khẩu.
                </p>
              </div>
            )}

            {/* Primary Submit */}
            <button
              type="submit"
              disabled={isLoading || isGoogleLoading}
              className="w-full h-11 px-4 bg-sky-700 hover:bg-sky-800 active:bg-sky-900 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {isLoading && (
                <span className="inline-block animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              )}
              <span>{isLoading ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
            </button>

            {/* Clean Divider */}
            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-3 bg-white text-slate-400">hoặc</span>
              </div>
            </div>

            {/* Google / Gmail Sign-In */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isLoading || isGoogleLoading}
              className="w-full h-11 px-4 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {isGoogleLoading ? (
                <span className="inline-block animate-spin w-4 h-4 border-2 border-sky-700 border-t-transparent rounded-full" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
              )}
              <span>{isGoogleLoading ? 'Đang xác thực...' : 'Đăng nhập bằng Gmail'}</span>
            </button>
          </form>
        </div>

        {/* Quiet Footer */}
        <p className="text-center text-xs text-slate-400">
          Trường TH&amp;THCS Nguyễn Đình Anh
        </p>
      </div>
    </div>
  );
};

export default LoginView;
