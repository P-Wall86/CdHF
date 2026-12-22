import { useCallback, useEffect, useMemo, useState } from "react";
import type { Appointment } from "@/types/appointment";

const STORAGE_KEY = "fs-agenda-posadas";
const ARCHIVE_KEY = "fs-agenda-posadas-archive";

export function currentMonthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthKeyFromDate(date: string): string {
  return date.slice(0, 7);
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  const names = [
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
  ];
  const idx = Number(m) - 1;
  return `${names[idx] ?? m} ${y}`;
}

function readArray(key: string): Appointment[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Appointment[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeArray(key: string, value: Appointment[]) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota errors */
  }
}

export function useAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    readArray(STORAGE_KEY)
  );
  const [archive, setArchive] = useState<Appointment[]>(() =>
    readArray(ARCHIVE_KEY)
  );
  const [activeMonth, setActiveMonth] = useState<string>(() =>
    currentMonthKey()
  );

  useEffect(() => {
    writeArray(STORAGE_KEY, appointments);
  }, [appointments]);

  useEffect(() => {
    writeArray(ARCHIVE_KEY, archive);
  }, [archive]);

  const addAppointment = useCallback(
    (data: Omit<Appointment, "id" | "status" | "createdAt">) => {
      const appointment: Appointment = {
        ...data,
        id:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        status: "pendiente",
        createdAt: Date.now(),
      };
      setAppointments((prev) => [appointment, ...prev]);
      return appointment;
    },
    []
  );

  const updateAppointment = useCallback(
    (id: string, patch: Partial<Appointment>) => {
      setAppointments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
      );
    },
    []
  );

  const removeAppointment = useCallback((id: string) => {
    setAppointments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const closeMonth = useCallback(() => {
    setAppointments((prev) => {
      const toArchive = prev.filter(
        (a) => monthKeyFromDate(a.date) === activeMonth
      );
      const remaining = prev.filter(
        (a) => monthKeyFromDate(a.date) !== activeMonth
      );
      if (toArchive.length > 0) {
        setArchive((arch) => [...toArchive, ...arch]);
      }
      return remaining;
    });
    setActiveMonth(currentMonthKey());
  }, [activeMonth]);

  const months = useMemo(() => {
    const set = new Set<string>();
    appointments.forEach((a) => set.add(monthKeyFromDate(a.date)));
    set.add(activeMonth);
    return Array.from(set).sort();
  }, [appointments, activeMonth]);

  const archiveMonths = useMemo(() => {
    const set = new Set<string>();
    archive.forEach((a) => set.add(monthKeyFromDate(a.date)));
    return Array.from(set).sort().reverse();
  }, [archive]);

  const activeAppointments = useMemo(
    () => appointments.filter((a) => monthKeyFromDate(a.date) === activeMonth),
    [appointments, activeMonth]
  );

  return {
    appointments: activeAppointments,
    allAppointments: appointments,
    archive,
    archiveMonths,
    activeMonth,
    setActiveMonth,
    months,
    addAppointment,
    updateAppointment,
    removeAppointment,
    closeMonth,
  };
}