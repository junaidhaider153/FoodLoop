import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { Navbar } from "./components/Navbar";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider } from "./lib/auth";
import { useRealtime } from "./lib/realtime";
import { DonorDashboard } from "./pages/DonorDashboard";
import { DonorListingDetail } from "./pages/DonorListingDetail";
import { Impact } from "./pages/Impact";
import { Landing } from "./pages/Landing";
import { Login } from "./pages/Login";
import { MyReservations } from "./pages/MyReservations";
import { NewListing } from "./pages/NewListing";
import { NgoFeed } from "./pages/NgoFeed";
import { NgoListingDetail } from "./pages/NgoListingDetail";
import { Notifications } from "./pages/Notifications";
import { Register } from "./pages/Register";

function AppShell() {
  useRealtime();

  return (
    <div className="min-h-screen flex flex-col bg-fl-cream dark:bg-fl-dark text-fl-ink dark:text-fl-cream transition-colors">
      <Navbar />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/impact" element={<Impact />} />

          <Route
            path="/donor"
            element={
              <ProtectedRoute roles={["DONOR"]}>
                <DonorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/donor/new"
            element={
              <ProtectedRoute roles={["DONOR"]}>
                <NewListing />
              </ProtectedRoute>
            }
          />
          <Route
            path="/donor/listings/:id"
            element={
              <ProtectedRoute roles={["DONOR"]}>
                <DonorListingDetail />
              </ProtectedRoute>
            }
          />

          <Route
            path="/ngo"
            element={
              <ProtectedRoute roles={["NGO"]}>
                <NgoFeed />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/listings/:id"
            element={
              <ProtectedRoute roles={["NGO"]}>
                <NgoListingDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/reservations"
            element={
              <ProtectedRoute roles={["NGO"]}>
                <MyReservations />
              </ProtectedRoute>
            }
          />

          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <Notifications />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Toaster position="top-right" richColors />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  );
}
