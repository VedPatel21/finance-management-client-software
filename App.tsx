import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthWrapper } from '@/components/AuthWrapper';
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Dashboard from "./pages/Dashboard";
import Customers from "./pages/Customers";
import Loans from "./pages/Loans";
import Payments from "./pages/Payments";
import Notifications from "./pages/Notifications";
import Reports from "./pages/Reports";
import AssetInventory from "./pages/AssetInventory";
import AppLayout from "./components/layout/AppLayout";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          {/* Redirect root to dashboard */}
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          
          {/* Public routes - no authentication required */}
          <Route path="/login" element={
            <AuthWrapper requireAuth={false}>
              <Login />
            </AuthWrapper>
          } />
          <Route path="/signup" element={
            <AuthWrapper requireAuth={false}>
              <Signup />
            </AuthWrapper>
          } />
          
          {/* Protected routes - authentication and organization required */}
          <Route path="/dashboard" element={
            <AuthWrapper>
              <AppLayout>
                <Dashboard />
              </AppLayout>
            </AuthWrapper>
          } />
          
          <Route path="/customers" element={
            <AuthWrapper>
              <AppLayout>
                <Customers />
              </AppLayout>
            </AuthWrapper>
          } />
          
          <Route path="/loans" element={
            <AuthWrapper>
              <AppLayout>
                <Loans />
              </AppLayout>
            </AuthWrapper>
          } />
          
          <Route path="/payments" element={
            <AuthWrapper>
              <AppLayout>
                <Payments />
              </AppLayout>
            </AuthWrapper>
          } />
          
          <Route path="/reports" element={
            <AuthWrapper>
              <AppLayout>
                <Reports />
              </AppLayout>
            </AuthWrapper>
          } />
          
          <Route path="/notifications" element={
            <AuthWrapper>
              <AppLayout>
                <Notifications />
              </AppLayout>
            </AuthWrapper>
          } />
          
          <Route path="/assets" element={
            <AuthWrapper>
              <AppLayout>
                <AssetInventory />
              </AppLayout>
            </AuthWrapper>
          } />
          
          {/* Index route - if you still need it */}
          <Route path="/index" element={
            <AuthWrapper>
              <AppLayout>
                <Index />
              </AppLayout>
            </AuthWrapper>
          } />
          
          {/* Catch-all - 404 page (public) */}
          <Route path="*" element={
            <AuthWrapper requireAuth={false}>
              <NotFound />
            </AuthWrapper>
          } />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;