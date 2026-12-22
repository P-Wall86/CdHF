export type AppointmentType = "Itinerante" | "Atención Personalizada";

export type AppointmentStatus = "pendiente" | "confirmada" | "cancelada";

export interface Appointment {
  id: string;
  type: AppointmentType;
  date: string;
  time: string;
  place: string;
  requesterName: string;
  calling: string;
  ward: string;
  notes: string;
  status: AppointmentStatus;
  createdAt: number;
}