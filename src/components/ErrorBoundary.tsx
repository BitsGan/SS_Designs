import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  declare props: ErrorBoundaryProps;
  declare state: ErrorBoundaryState;
  declare setState: (
    state:
      | Partial<ErrorBoundaryState>
      | ((prevState: ErrorBoundaryState) => Partial<ErrorBoundaryState>)
  ) => void;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        readable = parsed.error;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Studio ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-screen bg-[#0d1117] text-slate-100 flex items-center justify-center p-6 font-dm-sans">
          <div className="max-w-md w-full bg-[#111827] ring-1 ring-[#1e3a5f] rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-bebas text-2xl tracking-[1.5px] text-slate-100 leading-none">
                  STUDIO RECOVERY
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  A workspace error interrupted rendering.
                </p>
              </div>
            </div>
            <div className="bg-[#0a0f1d] ring-1 ring-[#1e293b] rounded-xl p-3 text-xs font-dm-mono text-red-300 break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="w-full py-2.5 rounded-xl bg-[#4fc3f7] hover:bg-[#38bdf8] text-[#0d1117] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restore Studio Workspace</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
