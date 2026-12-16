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
      message: error?.message || 'Unexpected error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application error:', error, info);
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-carrom-dots flex items-center justify-center p-6">
          <div className="comic-card max-w-md w-full rounded-3xl p-6 text-center space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#18192B]">
              Something went wrong
            </h1>
            <p className="text-sm text-[#4B4D63]">
              Please reload the page to continue your Striker Khan match.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="comic-btn bg-[#F6CA38] text-[#18192B] px-6 py-2.5 rounded-full text-sm font-bold min-h-[44px]"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
