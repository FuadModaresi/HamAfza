import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PwaMobileSupport } from './components/PwaMobileSupport.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled application render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center p-6 bg-[#0B1017] text-[#EEF3F9]"
        >
          <div className="max-w-md w-full rounded-2xl border border-white/15 bg-white/5 p-6 text-center space-y-4">
            <h1 className="text-lg font-bold">خطا در بارگذاری صفحه</h1>
            <p className="text-sm text-[#A5B4C7] leading-relaxed">
              مرورگر در اجرای نسخه فعلی با مشکل مواجه شد. لطفاً صفحه را مجدداً بارگذاری کنید یا حافظه موقت مرورگر را پاک نمایید.
            </p>
            <p dir="ltr" className="text-xs text-[#8899AE]">
              Something went wrong while rendering the page. Please reload to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold bg-[#38BDF8] text-[#081018] hover:opacity-90 transition cursor-pointer"
            >
              بارگذاری مجدد / Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
    <PwaMobileSupport />
  </AppErrorBoundary>
);
