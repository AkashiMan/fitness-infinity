import { useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom";
import { awaitingSignupCode, supabase } from "./lib/supabase";
import { ApiError, api, ensureSession } from "./lib/api";
import { applyColorScheme, clearColorScheme } from "./lib/scheme";
import { AuthPage } from "./pages/AuthPage";
import { LandingPage } from "./pages/LandingPage";
import { AboutPage, ContactPage, FacilitiesPage, MembershipPage, ProgramsPage, TrainersPage } from "./pages/PublicPages";
import { PrivacyPage } from "./pages/PrivacyPage";
import { TermsPage } from "./pages/TermsPage";
import { AppShell } from "./components/AppShell";
import { ConfirmProvider } from "./components/ui";
import { AdminAttendance } from "./pages/admin/AdminAttendance";
import { AdminHome } from "./pages/admin/AdminHome";
import { AdminMembers } from "./pages/admin/AdminMembers";
import { AdminTrainers } from "./pages/admin/AdminTrainers";
import { AdminPayments } from "./pages/admin/AdminPayments";
import { AdminPackages } from "./pages/admin/AdminPackages";
import { AdminSettings } from "./pages/admin/AdminSettings";
import { AdminAnnouncements } from "./pages/admin/AdminAnnouncements";
import { AdminWebsite } from "./pages/admin/AdminWebsite";
import { AdminReports } from "./pages/admin/AdminReports";
import { AdminRoles } from "./pages/admin/AdminRoles";
import { AdminCertificates } from "./pages/admin/AdminCertificates";
import { ProfilePage } from "./pages/ProfilePage";
import { MemberAttendance } from "./pages/member/MemberAttendance";
import { MemberHome } from "./pages/member/MemberHome";
import { MemberBook } from "./pages/member/MemberBook";
import { MemberPackages } from "./pages/member/MemberPackages";
import { MemberFood } from "./pages/member/MemberFood";
import { TrainerHome } from "./pages/trainer/TrainerHome";
import { TrainerAvailability } from "./pages/trainer/TrainerAvailability";
import { TrainerAppointments } from "./pages/trainer/TrainerAppointments";
import { TrainerMemberDetail, TrainerMembers } from "./pages/trainer/TrainerMembers";
import { TrainerCertificates } from "./pages/trainer/TrainerCertificates";
import { MessagesPage } from "./pages/MessagesPage";
import { CheckInPage } from "./pages/CheckInPage";
import { workspacePath } from "./lib/roles";

export type Me = {
  id: string;
  email: string;
  role: "admin" | "member" | "trainer" | "super_admin";
  fullName: string | null;
  avatarUrl?: string | null;
  phone: string | null;
  address: string | null;
  goal: string;
  darkMode: boolean;
  chosenTrainerId?: string | null;
  trainer?: {
    id: string;
    bio: string | null;
    specialization: string;
    shiftStart: string;
    shiftEnd: string;
    qrUrl: string | null;
  } | null;
};

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const navigate = useNavigate();

  useEffect(() => {
    if (me === undefined) return;
    if (me) applyColorScheme(me.darkMode);
    else clearColorScheme();
  }, [me]);

  useEffect(() => {
    let running: Promise<void> | null = null;
    const boot = () => {
      if (running) return running;
      running = (async () => {
        if (awaitingSignupCode()) {
          const pending = await ensureSession();
          if (pending) await supabase.auth.signOut();
          setMe(null);
          return;
        }
        const session = await ensureSession();
        if (!session) {
          setMe(null);
          return;
        }
        try {
          setMe(await api<Me>("/me"));
        } catch (error) {
          if (error instanceof ApiError && error.status === 403 && /deactivated/i.test(error.message)) {
            await supabase.auth.signOut();
          }
          setMe(null);
        }
      })().finally(() => {
        running = null;
      });
      return running;
    };
    void boot();
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      void boot();
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (me === undefined) {
    return (
      <div className="boot-screen" role="status">
        <div className="boot-spinner" aria-hidden="true" />
        Loading Fitness Infinity…
      </div>
    );
  }

  return (
    <ConfirmProvider>
    <Routes>
      <Route path="/" element={<LandingPage me={me} />} />
      <Route path="/about" element={<AboutPage me={me} />} />
      <Route path="/programs" element={<ProgramsPage me={me} />} />
      <Route path="/trainers" element={<TrainersPage me={me} />} />
      <Route path="/facilities" element={<FacilitiesPage me={me} />} />
      <Route path="/membership" element={<MembershipPage me={me} />} />
      <Route path="/contact" element={<ContactPage me={me} />} />
      <Route path="/login" element={me ? <RoleRedirect role={me.role} /> : <AuthPage onAuthed={async () => setMe(await api<Me>("/me"))} />} />
      <Route path="/register" element={me ? <RoleRedirect role={me.role} /> : <AuthPage mode="register" onAuthed={async () => setMe(await api<Me>("/me"))} />} />
      <Route path="/privacy" element={<PrivacyPage me={me} />} />
      <Route path="/terms" element={<TermsPage me={me} />} />
      <Route path="/check-in" element={<CheckInPage me={me} />} />

      <Route element={<Require me={me} role="admin" />}>
        <Route path="/admin" element={<AppShell me={me!} area="admin" onUpdated={setMe} onSignOut={() => { setMe(null); navigate("/"); }} />}>
          <Route index element={<AdminHome />} />
          <Route path="members" element={<AdminMembers />} />
          <Route path="attendance" element={<AdminAttendance />} />
          <Route path="trainers" element={<AdminTrainers />} />
          <Route path="packages" element={<AdminPackages />} />
          <Route path="payments" element={<AdminPayments />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="announcements" element={<AdminAnnouncements />} />
          <Route path="website" element={<AdminWebsite />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="certificates" element={<AdminCertificates />} />
          <Route path="roles" element={me?.role === "super_admin" ? <AdminRoles me={me} /> : <section className="page-shell"><p>Only the super admin can change roles.</p></section>} />
          <Route path="profile" element={<ProfilePage me={me!} onUpdated={setMe} />} />
        </Route>
      </Route>

      <Route element={<Require me={me} role="member" />}>
        <Route path="/member" element={<AppShell me={me!} area="member" onUpdated={setMe} onSignOut={() => { setMe(null); navigate("/"); }} />}>
          <Route index element={<MemberHome />} />
          <Route path="attendance" element={<MemberAttendance />} />
          <Route path="packages" element={<MemberPackages />} />
          <Route path="book" element={<MemberBook />} />
          <Route path="calendar" element={<Navigate to="/member/book" replace />} />
          <Route path="bookings" element={<Navigate to="/member/book?tab=bookings" replace />} />
          <Route path="food" element={<MemberFood />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="profile" element={<ProfilePage me={me!} onUpdated={setMe} />} />
        </Route>
      </Route>

      <Route element={<Require me={me} role="trainer" />}>
        <Route path="/trainer" element={<AppShell me={me!} area="trainer" onUpdated={setMe} onSignOut={() => { setMe(null); navigate("/"); }} />}>
          <Route index element={<TrainerHome />} />
          <Route path="availability" element={<TrainerAvailability />} />
          <Route path="appointments" element={<TrainerAppointments />} />
          <Route path="members" element={<TrainerMembers />} />
          <Route path="members/:id" element={<TrainerMemberDetail />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="certificates" element={<TrainerCertificates />} />
          <Route path="profile" element={<ProfilePage me={me!} onUpdated={setMe} />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </ConfirmProvider>
  );
}

function RoleRedirect({ role }: { role: Me["role"] }) {
  return <Navigate to={workspacePath(role)} replace />;
}

function Require({ me, role }: { me: Me | null; role: "admin" | "member" | "trainer" }) {
  if (!me) return <Navigate to="/" replace />;
  const home = workspacePath(me.role);
  if (role === "admin") {
    if (me.role !== "admin" && me.role !== "super_admin") return <Navigate to={home} replace />;
    return <Outlet />;
  }
  if (me.role !== role) return <Navigate to={home} replace />;
  return <Outlet />;
}
