import { Component, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ViewErrorBoundaryProps {
  viewKey: string;
  onResetView?: () => void;
  children: ReactNode;
}

interface ViewErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  retryNonce: number;
}

export class ViewErrorBoundary extends Component<
  ViewErrorBoundaryProps,
  ViewErrorBoundaryState
> {
  declare props: Readonly<ViewErrorBoundaryProps>;
  declare setState: (
    state:
      | Partial<ViewErrorBoundaryState>
      | ((prevState: Readonly<ViewErrorBoundaryState>) => Partial<ViewErrorBoundaryState> | null)
  ) => void;

  public state: ViewErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    retryNonce: 0,
  };

  static getDerivedStateFromError(error: unknown): Partial<ViewErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Error inesperado al renderizar la vista',
    };
  }

  componentDidUpdate(prevProps: ViewErrorBoundaryProps) {
    if (prevProps.viewKey !== this.props.viewKey && this.state.hasError) {
      this.setState(prev => ({
        hasError: false,
        errorMessage: '',
        retryNonce: prev.retryNonce + 1,
      }));
    }
  }

  componentDidCatch(error: unknown) {
    console.error('ViewErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 max-w-lg mx-auto my-12 bg-white rounded-2xl border border-slate-200 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Se actualizó la vista de datos</h2>
            <p className="text-xs text-slate-500 mt-1">
              <span>Ocurrió un inconveniente temporal al mostrar algunos registros (</span>
              <span>{this.state.errorMessage}</span>
              <span>).</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              this.setState(prev => ({
                hasError: false,
                errorMessage: '',
                retryNonce: prev.retryNonce + 1,
              }));
              if (this.props.onResetView) this.props.onResetView();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            <RotateCcw size={14} />
            <span>Recargar vista</span>
          </button>
        </div>
      );
    }

    return <div key={`${this.props.viewKey}-${this.state.retryNonce}`} className="contents">{this.props.children}</div>;
  }
}

interface RootErrorBoundaryProps {
  children: ReactNode;
}

interface RootErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  retryCount: number;
}

export class RootErrorBoundary extends Component<
  RootErrorBoundaryProps,
  RootErrorBoundaryState
> {
  declare props: Readonly<RootErrorBoundaryProps>;
  declare setState: (
    state:
      | Partial<RootErrorBoundaryState>
      | ((prevState: Readonly<RootErrorBoundaryState>) => Partial<RootErrorBoundaryState> | null)
  ) => void;

  public state: RootErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    retryCount: 0,
  };

  static getDerivedStateFromError(error: unknown): Partial<RootErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Error inesperado en la interfaz',
    };
  }

  componentDidCatch(error: unknown) {
    console.error('RootErrorBoundary caught error:', error);
    // Clear potentially stale local data caches while keeping user session intact
    try {
      localStorage.removeItem('nexus_cached_tasks');
      localStorage.removeItem('nexus_cached_leads');
    } catch {}
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-slate-50 flex items-center justify-center p-4">
          <div className="p-8 max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-lg text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
              <AlertTriangle size={24} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Sincronizando interfaz</h2>
              <p className="text-xs text-slate-500 mt-1">
                <span>Se detectó una interrupción visual temporal y tus datos están seguros en la nube.</span>
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  this.setState(prev => ({
                    hasError: false,
                    errorMessage: '',
                    retryCount: prev.retryCount + 1,
                  }));
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <RotateCcw size={14} />
                <span>Continuar al CRM</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <span>Recargar página</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return <div key={this.state.retryCount} className="contents">{this.props.children}</div>;
  }
}
