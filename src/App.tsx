import { useEffect, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Loader2,
  LogOut,
  MapPin,
  Sparkles,
} from "lucide-react";
import RequestForm from "@/components/RequestForm";
import AdminPanel from "@/components/AdminPanel";
import AdminLogin from "@/components/AdminLogin";
import ItinerantPanel from "@/components/ItinerantPanel";
import ErrorScreen from "@/components/ErrorScreen";
import { supabaseConfigError } from "@/lib/supabase";
import { profileRoleLabels } from "@/utils/roles";
import { monthKeyFromDate } from "@/utils/dates";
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
    scheduleConfigs,
    error: scheduleError,
  } = useScheduleData();

  const {
    appointments: cdhfAppointments,
    activeMonth: cdhfActiveMonth,
    setActiveMonth: setCdhfActiveMonth,
    loading: cdhfLoading,
    error: cdhfError,
    refresh: refreshCdhfAppointments,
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

  useEffect(() => {
    if (isAdmin) {
      void refreshCdhfAppointments();
    }
  }, [isAdmin, refreshCdhfAppointments]);

  const userId = user?.id ?? null;
  const showItinerantTab = Boolean(user && (canRequestItinerant || isAdmin));
  const showAdminTab = !showItinerantTab || isAdmin;

  // Consultant / THF leader roles land on the Itinerantes tab after signing in.
  // Also leave the Itinerantes tab on sign-out so it is never left selected
  // when the trigger is hidden.
  const prevUserIdRef = useRef<string | null>(null);
  useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    prevUserIdRef.current = userId;
    if (userId && userId !== prevUserId && !isAdmin && canRequestItinerant) {
      setTab("itinerantes");
    } else if (!userId && tab === "itinerantes") {
      setTab("solicitar");
    }
  }, [userId, isAdmin, canRequestItinerant, tab]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-emerald-50 via-slate-50 to-slate-100">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-900/10 bg-white px-8 py-6 shadow-md">
          <Loader2 className="h-8 w-8 animate-spin text-emerald-700" />
          <p className="text-sm font-medium text-slate-600">
            Cargando sesión...
          </p>
        </div>
      </div>
    );
  }

  const monthItinerantAppointments = itinerantAppointments.filter(
    (appointment) => monthKeyFromDate(appointment.date) === cdhfActiveMonth
  );
  const totalMonthlyAppointments =
    cdhfAppointments.length + monthItinerantAppointments.length;
  const pendingCount =
    cdhfAppointments.filter((appointment) => appointment.status === "pending")
      .length +
    monthItinerantAppointments.filter(
      (appointment) => appointment.status === "pending"
    ).length;

  const handleMonthChange = (month: string) => {
    setCdhfActiveMonth(month);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-slate-50 to-slate-100">
      <header className="border-b border-emerald-900/10 bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-700 text-white shadow-lg">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
              <Sparkles className="h-7 w-7 text-amber-300" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-200">
                FamilySearch · Estaca Posadas
              </p>
              <h1 className="font-serif text-2xl font-bold leading-tight sm:text-3xl">
                Agenda del Centro de Atención
              </h1>
              <p className="text-sm text-emerald-100/90">
                Citas de Itinerante y Atención Personalizada
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-5 py-3 ring-1 ring-white/20">
            {isAdmin ? (
              <>
                <CalendarCheck className="h-5 w-5 text-amber-300" />
                <div className="leading-tight">
                  <p className="text-2xl font-bold">
                    {totalMonthlyAppointments}
                  </p>
                  <p className="text-xs text-emerald-100/90">citas este mes</p>
                </div>
              </>
            ) : (
              <>
                <MapPin className="h-5 w-5 text-amber-300" />
                <div className="leading-tight">
                  <p className="text-2xl font-bold">{templeTrips.length}</p>
                  <p className="text-xs text-emerald-100/90">
                    viajes al templo
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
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
          <TabsList className="mb-6 h-12 rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
            <TabsTrigger
              value="solicitar"
              className="h-10 gap-2 rounded-lg px-5 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
            >
              <Sparkles className="h-4 w-4" />
              Solicitar cita
            </TabsTrigger>
            {showItinerantTab && (
              <TabsTrigger
                value="itinerantes"
                className="h-10 gap-2 rounded-lg px-5 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
              >
                <CalendarClock className="h-4 w-4" />
                Itinerantes
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                  {itinerantAppointments.length}
                </span>
              </TabsTrigger>
            )}
            {showAdminTab && (
              <TabsTrigger
                value="admin"
                className="h-10 gap-2 rounded-lg px-5 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
              >
                <ClipboardList className="h-4 w-4" />
                Administración
                {isAdmin && pendingCount > 0 && (
                  <span className="ml-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-emerald-950">
                    {pendingCount}
                  </span>
                )}
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="solicitar">
            <RequestForm
              onCreateCdhf={createCdhfAppointment}
              onLookupCdhf={lookupByPhone}
              onUpdateCdhf={updateByPhone}
              onCancelCdhf={cancelByPhone}
            />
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
                  onCreateUser={createManagedUser}
                />
              ) : user ? (
                <div className="mx-auto max-w-md rounded-2xl border border-emerald-900/10 bg-white p-8 text-center shadow-md">
                  <h2 className="font-serif text-xl font-bold text-emerald-900">
                    Acceso restringido
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    {profile?.full_name
                      ? `La cuenta de ${profile.full_name} no tiene permisos de administración.`
                      : "Su cuenta no tiene permisos de administración."}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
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
                <AdminLogin onSignIn={signIn} />
              )}
            </TabsContent>
          )}
        </Tabs>
      </main>

      <footer className="border-t border-slate-200 bg-white/60 py-6 text-center text-xs text-slate-500">
        Centro de Atención FamilySearch · Estaca Posadas · Sistema interno de
        agenda
      </footer>
    </div>
  );
}
