// Types matching supabase/schema.sql

export type ProfileRole = "admin" | "thf_leader";
export type Season = "summer" | "winter" | "all_year";
export type AppointmentKind = "cdhf" | "itinerant";
export type BlockedScope = "cdhf" | "itinerant" | "both";
export type Modality = "in_person" | "online";
export type AppointmentStatus = "pending" | "confirmed" | "cancelled";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  unit: string | null;
  role: ProfileRole;
  created_at: string;
}

export interface ScheduleConfig {
  id: string;
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
  day_of_week: number;
  season: Season;
  appointment_type: AppointmentKind;
  start_time: string;
  end_time: string;
  host_name: string | null;
  is_active: boolean;
}

export interface BlockedDate {
  id: string;
  date: string;
  scope: BlockedScope;
  reason: string | null;
}

export interface CdhfAppointment {
  id: string;
  date: string;
  time: string;
  modality: Modality;
  full_name: string;
  phone: string;
  has_lds_account: boolean;
  calling: string;
  people_count: number;
  status: AppointmentStatus;
  management_code: string;
  cancellation_reason: string | null;
  created_at: string;
}

export interface ItinerantAppointment {
  id: string;
  date: string;
  time: string;
  user_id: string;
  full_name: string;
  calling: string;
  unit: string;
  phone: string;
  status: AppointmentStatus;
  cancellation_reason: string | null;
  created_at: string;
}

export interface TempleTrip {
  id: string;
  title: string;
  description: string | null;
  date: string;
  time_range: string | null;
  is_active: boolean;
  created_at: string;
}

type TableDefinition<
  Row,
  Insert,
  Update = Partial<Insert>,
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      profiles: TableDefinition<
        Profile,
        {
          id: string;
          email: string;
          full_name?: string | null;
          unit?: string | null;
          role?: ProfileRole;
          created_at?: string;
        }
      >;
      schedule_configs: TableDefinition<
        ScheduleConfig,
        {
          id?: string;
          day_of_week: number;
          season: Season;
          appointment_type: AppointmentKind;
          start_time: string;
          end_time: string;
          host_name?: string | null;
          is_active?: boolean;
        }
      >;
      blocked_dates: TableDefinition<
        BlockedDate,
        {
          id?: string;
          date: string;
          scope?: BlockedScope;
          reason?: string | null;
        }
      >;
      cdhf_appointments: TableDefinition<
        CdhfAppointment,
        {
          id?: string;
          date: string;
          time: string;
          modality: Modality;
          full_name: string;
          phone: string;
          has_lds_account?: boolean;
          calling: string;
          people_count?: number;
          status?: AppointmentStatus;
          management_code?: string;
          cancellation_reason?: string | null;
          created_at?: string;
        }
      >;
      itinerant_appointments: TableDefinition<
        ItinerantAppointment,
        {
          id?: string;
          date: string;
          time: string;
          user_id: string;
          full_name: string;
          calling: string;
          unit: string;
          phone: string;
          status?: AppointmentStatus;
          cancellation_reason?: string | null;
          created_at?: string;
        }
      >;
      temple_trips: TableDefinition<
        TempleTrip,
        {
          id?: string;
          title: string;
          description?: string | null;
          date: string;
          time_range?: string | null;
          is_active?: boolean;
          created_at?: string;
        }
      >;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_thf_leader: {
        Args: Record<string, never>;
        Returns: boolean;
      };
    };
    Enums: {
      profile_role: ProfileRole;
      season_type: Season;
      appointment_kind: AppointmentKind;
      blocked_scope: BlockedScope;
      modality_type: Modality;
      appointment_status: AppointmentStatus;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
