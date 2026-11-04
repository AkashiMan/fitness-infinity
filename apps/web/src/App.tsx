import { useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom";
import { supabase } from "./lib/supabase";
import { api } from "./lib/api";
import { applyTheme, defaultTheme, Theme } from "./lib/theme";
import { AuthPage } from "./pages/AuthPage";
import { AppShell } from "./components/AppShell";
import { AdminHome } from "./pages/admin/AdminHome";
import { AdminMembers } from "./pages/admin/AdminMembers";
import { AdminTrainers } from "./pages/admin/AdminTrainers";
import { AdminPayments } from "./pages/admin/AdminPayments";
import { AdminSettings } from "./pages/admin/AdminSettings";
import { AdminAnnouncements } from "./pages/admin/AdminAnnouncements";
import { AdminReports } from "./pages/admin/AdminReports";
import { AdminTheme } from "./pages/admin/AdminTheme";
import { ProfilePage } from "./pages/ProfilePage";
import { MemberHome } from "./pages/member/MemberHome";
import { MemberCalendar } from "./pages/member/MemberCalendar";
import { MemberBookings } from "./pages/member/MemberBookings";
import { TrainerHome } from "./pages/trainer/TrainerHome";
import { TrainerAvailability } from "./pages/trainer/TrainerAvailability";
import { TrainerAppointments } from "./pages/trainer/TrainerAppointments";

export type Me = {
  id: string;
  email: string;
  role: "admin" | "member" | "trainer";
  fullName: string | null;
  phone: string | null;
  address: string | null;
};

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const navigate = useNavigate();

  useEffect(() => {
    api<Theme>("/theme")
      .then(applyTheme)
      .catch(() => applyTheme(defaultTheme));
  }, []);

  useEffect(() => {
    const boot = async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setMe(null);
        return;
      }
      try {
        setMe(await api<Me>("/me"));
      } catch {
        setMe(null);
      }
    };
    boot();
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      boot();
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (me === undefined) {
    return <div className="auth-wrap muted">Loading Fitness Infinity…</div>;
  }

  return (
    <Routes>
      <Route path="/" element={me ? <RoleRedirect role={me.role} /> : <AuthPage onAuthed={async () => setMe(await api<Me>("/me"))} />} />
      <Route path="/register" element={me ? <RoleRedirect role={me.role} /> : <AuthPage mode="register" onAuthed={async () => setMe(await api<Me>("/me"))} />} />

      <Route element={<Require me={me} role="admin" />}>
        <Route path="/admin" element={<AppShell me={me!} area="admin" onSignOut={() => { setMe(null); navigate("/"); }} />}>
          <Route index element={<AdminHome />} />
          <Route path="members" element={<AdminMembers />} />
          <Route path="trainers" element={<AdminTrainers />} />
          <Route path="payments" element={<AdminPayments />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="announcements" element={<AdminAnnouncements />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="theme" element={<AdminTheme />} />
          <Route path="profile" element={<ProfilePage me={me!} onUpdated={setMe} />} />
        </Route>
      </Route>

      <Route element={<Require me={me} role="member" />}>
        <Route path="/member" element={<AppShell me={me!} area="member" onSignOut={() => { setMe(null); navigate("/"); }} />}>
          <Route index element={<MemberHome />} />
          <Route path="calendar" element={<MemberCalendar />} />
          <Route path="bookings" element={<MemberBookings />} />
          <Route path="profile" element={<ProfilePage me={me!} onUpdated={setMe} />} />
        </Route>
      </Route>

      <Route element={<Require me={me} role="trainer" />}>
        <Route path="/trainer" element={<AppShell me={me!} area="trainer" onSignOut={() => { setMe(null); navigate("/"); }} />}>
          <Route index element={<TrainerHome />} />
          <Route path="availability" element={<TrainerAvailability />} />
          <Route path="appointments" element={<TrainerAppointments />} />
          <Route path="profile" element={<ProfilePage me={me!} onUpdated={setMe} />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function RoleRedirect({ role }: { role: Me["role"] }) {
  return <Navigate to={`/${role}`} replace />;
}

function Require({ me, role }: { me: Me | null; role: Me["role"] }) {
  if (!me) return <Navigate to="/" replace />;
  if (me.role !== role) return <Navigate to={`/${me.role}`} replace />;
  return <Outlet />;
}
