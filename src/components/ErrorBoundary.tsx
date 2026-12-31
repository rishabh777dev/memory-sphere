import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  fullScreen?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught an error:', error, info);
  }

  private handleReload = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const containerClass = this.props.fullScreen
        ? 'min-h-screen bg-art-bg text-art-text flex items-center justify-center p-6'
        : 'w-full h-full flex items-center justify-center p-6 bg-art-bg/90 text-art-text';

      return (
        <div className={containerClass} role="alert">
          <div className="max-w-md w-full p-8 warm-glass rounded-[2.5rem] text-center space-y-5 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center">
              <AlertTriangle size={28} />
            </div>
            <h2 className="text-xl font-black uppercase tracking-[0.2em]">
              {this.props.fallbackTitle || 'Something Went Wrong'}
            </h2>
            <p className="text-sm text-art-text-dim leading-relaxed">
              {this.props.fallbackMessage || 'An unexpected rendering error occurred. Reload to restore the view.'}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-art-text text-art-bg text-[11px] font-black uppercase tracking-widest hover:bg-art-accent hover:text-white transition-all"
            >
              <RotateCcw size={14} /> Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
