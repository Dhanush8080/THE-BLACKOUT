import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Dashboard view error:", error, info.componentStack);
  }

  handleReset = (): void => {
    this.setState({ hasError: false, message: "" });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <section className="panel error-boundary-card" role="alert">
          <div className="error-icon-wrap" aria-hidden="true">
            <AlertCircle size={22} />
          </div>
          <div>
            <span className="eyebrow">SECTION RENDER ERROR</span>
            <h2>Unable to display this view</h2>
            <p className="error-lead">{this.state.message}</p>
            <div className="error-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={this.handleReset}
              >
                <RefreshCw size={14} /> Try again
              </button>
            </div>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
