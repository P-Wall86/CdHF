import { useEffect, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  CalendarClock,
  ClipboardList,
  Loader2,
  LogIn,
  LogOut,
  Sparkles,
} from "lucide-react";
import RequestForm from "@/components/RequestForm";
import AdminPanel from "@/components/AdminPanel";
import AdminLogin from "@/components/AdminLogin";
import ItinerantPanel from "@/components/ItinerantPanel";
import TempleTripsCarousel from "@/components/TempleTripsCarousel";
import ErrorScreen from "@/components/ErrorScreen";
import { supabaseConfigError } from "@/lib/supabase";
import { profileRoleLabels } from "@/utils/roles";
import { getUpcomingCdhfDates, toLocalDateKey } from "@/utils/dates";
import { useAuth } from "@/hooks/useAuth";
import { useScheduleData } from "@/hooks/useScheduleData";
import { useCdhfAppointments } from "@/hooks/useCdhfAppointments";
import { useItinerantAppointments } from "@/hooks/useItinerantAppointments";

export default function App() {
  if (supabaseConfigError) {
    return (
      <ErrorScreen
        title="Configuración de Supabase incompleta"
        message={supabaseConfigError}
      />
    );
  }

  return <AgendaApp />;
}

function AgendaApp() {
  const {
    user,
    profile,
    profileError,
    role,
    isAdmin,
    canRequestItinerant,
    loading: authLoading,
    signIn,
    signOut,
    createManagedUser,
    refreshProfile,
  } = useAuth();

  const {
    templeTrips,
    blockedDates,
    error: scheduleError,
    createTempleTrip,
    updateTempleTrip,
    deleteTempleTrip,
    uploadTempleTripFlyer,
  } = useScheduleData();

  const {
    appointments: cdhfAppointments,
    occupiedSlots: cdhfOccupiedSlots,
    activeMonth: cdhfActiveMonth,
    setActiveMonth: setCdhfActiveMonth,
    loading: cdhfLoading,
    error: cdhfError,
    refresh: refreshCdhfAppointments,
    fetchOccupiedSlots: fetchCdhfOccupiedSlots,
    refreshOccupiedSlots: refreshCdhfOccupiedSlots,
    createAppointment: createCdhfAppointment,
    lookupByPhone,
    updateByPhone,
    cancelByPhone,
    updateAppointment: updateCdhfAppointment,
    cancelAppointment: cancelCdhfAppointment,
  } = useCdhfAppointments({ isAdmin });

  const {
    appointments: itinerantAppointments,
    loading: itinerantLoading,
    error: itinerantError,
    refresh: refreshItinerantAppointments,
    fetchTakenItinerantDates,
    createAppointment: createItinerantAppointment,
    updateAppointment: updateItinerantAppointment,
    cancelAppointment: cancelItinerantAppointment,
  } = useItinerantAppointments({
    user,
    isAdmin,
    canRequestItinerant,
    authLoading,
  });

  const [tab, setTab] = useState("solicitar");
  const leadersLoginRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (authLoading) return;
    const todayKey = toLocalDateKey(new Date());
    const upcomingDates = getUpcomingCdhfDates(12, todayKey);
    const rangeEnd = upcomingDates[upcomingDates.length - 1] ?? todayKey;
    // Occupancy across every date shown in the booking cards (not just the
    // admin's active month). Public visitors receive safe rows only if the
    // read-only availability RPC is deployed.
    void refreshCdhfOccupiedSlots(todayKey, rangeEnd);
    if (isAdmin) {
      void refreshCdhfAppointments();
    }
  }, [
    authLoading,
    isAdmin,
    refreshCdhfAppointments,
    refreshCdhfOccupiedSlots,
  ]);

  const userId = user?.id ?? null;
  const showItinerantTab = Boolean(user && (canRequestItinerant || isAdmin));
  const showAdminTab = !showItinerantTab || isAdmin;

  // After signing in, admins land on the Administración tab and
  // leaders/consultants land on the appointment request form. Wait until the
  // profile (or its error fallback) is resolved before choosing the default
  // tab so admins are never sent to the request form while their role loads.
  // On sign-out always return to the public appointment booking flow.
  const lastHandledUserIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (authLoading) return;
    if (userId && !profile && !profileError) return;
    if (userId && lastHandledUserIdRef.current !== userId) {
      lastHandledUserIdRef.current = userId;
      setTab(isAdmin ? "admin" : "solicitar");
    } else if (!userId && lastHandledUserIdRef.current) {
      lastHandledUserIdRef.current = null;
      setTab("solicitar");
    }
  }, [authLoading, userId, profile, profileError, isAdmin]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-white px-8 py-6 shadow-md">
          <Loader2 className="h-8 w-8 animate-spin text-emerald-700" />
          <p className="text-sm font-medium text-slate-600">
            Cargando sesión...
          </p>
        </div>
      </div>
    );
  }

  const pendingCount =
    cdhfAppointments.filter((appointment) => appointment.status === "pending")
      .length +
    itinerantAppointments.filter(
      (appointment) => appointment.status === "pending"
    ).length;

  const handleMonthChange = (month: string) => {
    setCdhfActiveMonth(month);
  };

  const openLeadersPanel = () => {
    if (!user) {
      setTab("admin");
      requestAnimationFrame(() => {
        const loginCard = leadersLoginRef.current;
        if (!loginCard) return;
        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        loginCard.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      });
      return;
    }
    if (isAdmin) {
      setTab("admin");
    } else if (showItinerantTab) {
      setTab("itinerantes");
    } else {
      setTab("solicitar");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="border-b border-forest-hover bg-forest text-white shadow-md">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
          <div className="flex flex-col items-center justify-center gap-2 text-center sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:text-left">
            <div className="min-w-0 max-w-full">
              <h1 className="break-words font-serif text-xl font-bold leading-snug tracking-tight text-balance text-white sm:text-2xl md:text-3xl">
                <span className="block">Centro de Historia Familiar</span>
                <span className="block whitespace-nowrap">Estaca Posadas</span>
              </h1>
              <p className="mt-1 text-sm font-medium leading-snug tracking-wide text-[#E6EFEA]">
                Gestión de turnos
              </p>
            </div>
            {!user && (
              <div className="flex w-full justify-center sm:w-auto sm:shrink-0 sm:justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-11 w-full max-w-[16rem] gap-2 rounded-xl border border-white/40 bg-white/10 px-5 py-2 text-sm font-semibold leading-snug text-white hover:bg-white/20 hover:text-white focus-visible:ring-white focus-visible:ring-offset-forest sm:w-auto"
                  onClick={openLeadersPanel}
                >
                  <LogIn className="h-4 w-4 shrink-0" />
                  Panel de líderes
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {(scheduleError || cdhfError || itinerantError) && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {scheduleError ?? cdhfError ?? itinerantError}
          </div>
        )}

        {user && profileError && (
          <div className="mb-6 flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <span>
              No se pudo cargar el perfil completo ({profileError}). Los permisos
              se verifican también contra la base de datos.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
              onClick={() => void refreshProfile()}
            >
              Reintentar perfil
            </Button>
          </div>
        )}

        <Tabs value={tab} onValueChange={setTab} className="w-full">
          {user && (
            <div className="mb-6 flex justify-center">
              <TabsList className="flex h-auto w-full flex-col items-stretch gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-line sm:h-12 sm:w-auto sm:flex-row sm:items-center sm:justify-center">
                <TabsTrigger
                  value="solicitar"
                  className="h-11 w-full min-w-0 justify-center gap-2 rounded-lg px-3 text-sm font-semibold data-[state=active]:bg-forest data-[state=active]:text-white sm:h-10 sm:w-auto sm:px-5"
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  Solicitar cita
                </TabsTrigger>
                {showItinerantTab && (
                  <TabsTrigger
                    value="itinerantes"
                    className="h-11 w-full min-w-0 justify-center gap-2 rounded-lg px-3 text-sm font-semibold data-[state=active]:bg-forest data-[state=active]:text-white sm:h-10 sm:w-auto sm:px-5"
                  >
                    <CalendarClock className="h-4 w-4 shrink-0" />
                    Itinerantes
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                      {itinerantAppointments.length}
                    </span>
                  </TabsTrigger>
                )}
                {showAdminTab && (
                  <TabsTrigger
                    value="admin"
                    className="h-11 w-full min-w-0 justify-center gap-2 rounded-lg px-3 text-sm font-semibold data-[state=active]:bg-forest data-[state=active]:text-white sm:h-10 sm:w-auto sm:px-5"
                  >
                    <ClipboardList className="h-4 w-4 shrink-0" />
                    Panel de Líderes
                    {isAdmin && pendingCount > 0 && (
                      <span className="ml-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-emerald-950">
                        {pendingCount}
                      </span>
                    )}
                  </TabsTrigger>
                )}
              </TabsList>
            </div>
          )}

          <TabsContent value="solicitar">
            <RequestForm
              onCreateCdhf={createCdhfAppointment}
              onLookupCdhf={lookupByPhone}
              onUpdateCdhf={updateByPhone}
              onCancelCdhf={cancelByPhone}
              bookedAppointments={cdhfOccupiedSlots}
              blockedDates={blockedDates}
              onFetchOccupiedSlots={fetchCdhfOccupiedSlots}
            />
            <TempleTripsCarousel trips={templeTrips} />
          </TabsContent>

          {showItinerantTab && (
            <TabsContent value="itinerantes">
              <ItinerantPanel
                profile={profile}
                role={role}
                isAdmin={isAdmin}
                appointments={itinerantAppointments}
                loading={itinerantLoading}
                onRefresh={refreshItinerantAppointments}
                onCreateItinerant={createItinerantAppointment}
                onFetchTakenItinerantDates={fetchTakenItinerantDates}
                onUpdateItinerant={updateItinerantAppointment}
                onCancelItinerant={cancelItinerantAppointment}
                canRequestItinerant={canRequestItinerant || isAdmin}
                onLogout={async () => {
                  await signOut();
                }}
              />
            </TabsContent>
          )}

          {showAdminTab && (
            <TabsContent value="admin">
              {isAdmin ? (
                <AdminPanel
                  cdhfAppointments={cdhfAppointments}
                  cdhfOccupiedSlots={cdhfOccupiedSlots}
                  onFetchCdhfOccupiedSlots={fetchCdhfOccupiedSlots}
                  itinerantAppointments={itinerantAppointments}
                  activeMonth={cdhfActiveMonth}
                  setActiveMonth={handleMonthChange}
                  loading={cdhfLoading || itinerantLoading}
                  onUpdateCdhf={updateCdhfAppointment}
                  onCancelCdhf={cancelCdhfAppointment}
                  onUpdateItinerant={updateItinerantAppointment}
                  onCancelItinerant={cancelItinerantAppointment}
                  onLogout={async () => {
                    await signOut();
                  }}
                  isAdmin={isAdmin}
                  profile={profile}
                  role={role}
                  onCreateUser={createManagedUser}
                  templeTrips={templeTrips}
                  onCreateTempleTrip={createTempleTrip}
                  onUpdateTempleTrip={updateTempleTrip}
                  onDeleteTempleTrip={deleteTempleTrip}
                  onUploadTempleTripFlyer={uploadTempleTripFlyer}
                />
              ) : user ? (
                <div className="mx-auto max-w-md rounded-2xl border border-line bg-white p-8 text-center shadow-md">
                  <h2 className="font-serif text-xl font-bold text-emerald-900">
                    Acceso restringido
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    {profile?.full_name
                      ? `La cuenta de ${profile.full_name} no tiene permisos de administración.`
                      : "Su cuenta no tiene permisos de administración."}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Rol actual: {role ? profileRoleLabels[role] : "Sin rol"}
                  </p>
                  <Button
                    variant="outline"
                    className="mt-5 gap-2 border-rose-300 text-rose-700 hover:bg-rose-50"
                    onClick={() => void signOut()}
                  >
                    <LogOut className="h-4 w-4" />
                    Cerrar sesión
                  </Button>
                </div>
              ) : (
                <div ref={leadersLoginRef} className="scroll-mt-6">
                  <AdminLogin onSignIn={signIn} />
                  <p className="mt-6 text-center text-sm text-slate-600">
                    <button
                      type="button"
                      onClick={() => setTab("solicitar")}
                      className="inline-flex min-h-11 items-center rounded-md px-2 py-1 text-sm font-semibold text-emerald-800 underline underline-offset-4 transition hover:text-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2"
                    >
                      Volver a solicitar una cita
                    </button>
                  </p>
                </div>
              )}
            </TabsContent>
          )}
        </Tabs>
      </main>

      <footer className="border-t border-line bg-white/80 pb-3 pt-4 text-center text-sm text-slate-500 sm:py-6">
        <div className="mx-auto flex max-w-4xl flex-col items-center gap-0.5 px-4 text-center sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-2 sm:px-6">
          <span className="break-words">
            © {new Date().getFullYear()} Centro de Historia Familiar · Estaca
            Posadas
          </span>
          <span className="hidden sm:inline" aria-hidden="true">
            —
          </span>
          <span className="break-words">
            Desarrollado por Tecnología Estaca Posadas
          </span>
        </div>
      </footer>
    </div>
  );
}
