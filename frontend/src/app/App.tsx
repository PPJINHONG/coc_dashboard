import "../shared/styles/base.css";
import ErrorBoundary from "../shared/components/ErrorBoundary";
import { AuthProvider, useAuth } from "../shared/auth/AuthContext";
import LoginPage from "./LoginPage";
import PasswordChangePage from "./PasswordChangePage";
import useThemeToggle from "./useThemeToggle";
import AppShell from "./AppShell";

function Screen() {
  const { status, user } = useAuth();
  if (status === "authed" && !user?.must_change_password) return <AppShell />;
  return <AccessScreen />;
}

function AccessScreen() {
  const { status } = useAuth();
  const themeToggle = useThemeToggle();
  if (status === "loading") {
    return (
      <p role="status" className="loading">
        불러오는 중
      </p>
    );
  }
  return <>
    {themeToggle && <div className="access-theme">{themeToggle}</div>}
    {status === "authed" ? <PasswordChangePage /> : <LoginPage />}
  </>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Screen />
      </AuthProvider>
    </ErrorBoundary>
  );
}
