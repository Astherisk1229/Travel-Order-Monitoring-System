import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && typeof parsed.error === 'string') {
          friendly = `Database error (${parsed.operationType ?? 'operation'}): ${parsed.error}`;
        }
      } catch {
        // Not JSON; render message as-is
      }

      return (
        <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-8 shadow-sm space-y-4">
            <h1 className="text-xl font-bold text-slate-800">Something went wrong</h1>
            <p className="text-[15px] text-slate-600 leading-relaxed break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] px-5 py-2 text-[14px] font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66]"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
