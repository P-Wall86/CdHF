import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import ErrorScreen from "@/components/ErrorScreen";
import "./index.css";

interface ErrorBoundaryState {
  hasError: boolean;
  detail: string;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, detail: "" };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      detail:
        error instanceof Error
          ? error.message
          : "Ocurrió un error desconocido durante el inicio de la aplicación.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Error no controlado en la aplicación:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorScreen
          title="No se pudo mostrar la aplicación"
          message="Ocurrió un error inesperado al iniciar la agenda. Revise la consola del navegador para más detalles o vuelva a intentarlo."
          detail={this.state.detail}
        />
      );
    }

    return this.props.children;
  }
}

const rootElement = document.getElementById("root");

if (!rootElement) {
  document.body.innerHTML =
    '<div style="padding:2rem;font-family:sans-serif;color:#9f1239">No se encontró el elemento raíz de la aplicación.</div>';
} else {
  createRoot(rootElement).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>
  );
}
