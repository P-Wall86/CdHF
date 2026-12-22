import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CalendarCheck, ClipboardList, Sparkles } from "lucide-react";
import RequestForm from "@/components/RequestForm";
import AdminPanel from "@/components/AdminPanel";
import AdminLogin from "@/components/AdminLogin";
import { useAppointments } from "@/hooks/useAppointments";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export default function App() {
  const {
    appointments,
    archive,
    archiveMonths,
    activeMonth,
    setActiveMonth,
    months,
    addAppointment,
    updateAppointment,
    removeAppointment,
    closeMonth,
  } = useAppointments();
  const { isAuthed, login, logout, changePassword } = useAdminAuth();
  const [tab, setTab] = useState("solicitar");

  const pending = appointments.filter((a) => a.status === "pendiente").length;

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
            <CalendarCheck className="h-5 w-5 text-amber-300" />
            <div className="leading-tight">
              <p className="text-2xl font-bold">{appointments.length}</p>
              <p className="text-xs text-emerald-100/90">citas este mes</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <Tabs value={tab} onValueChange={setTab} className="w-full">
          <TabsList className="mb-6 h-12 rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
            <TabsTrigger
              value="solicitar"
              className="h-10 gap-2 rounded-lg px-5 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
            >
              <Sparkles className="h-4 w-4" />
              Solicitar cita
            </TabsTrigger>
            <TabsTrigger
              value="admin"
              className="h-10 gap-2 rounded-lg px-5 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
            >
              <ClipboardList className="h-4 w-4" />
              Administración
              {isAuthed && pending > 0 && (
                <span className="ml-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-emerald-950">
                  {pending}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="solicitar">
            <RequestForm onSubmit={addAppointment} />
          </TabsContent>

          <TabsContent value="admin">
            {isAuthed ? (
              <AdminPanel
                appointments={appointments}
                archive={archive}
                archiveMonths={archiveMonths}
                activeMonth={activeMonth}
                setActiveMonth={setActiveMonth}
                months={months}
                onUpdate={updateAppointment}
                onRemove={removeAppointment}
                onCloseMonth={closeMonth}
                onLogout={logout}
                onChangePassword={changePassword}
              />
            ) : (
              <AdminLogin onLogin={login} />
            )}
          </TabsContent>
        </Tabs>
      </main>

      <footer className="border-t border-slate-200 bg-white/60 py-6 text-center text-xs text-slate-500">
        Centro de Atención FamilySearch · Estaca Posadas · Sistema interno de
        agenda
      </footer>
    </div>
  );
}