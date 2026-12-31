// Types matching supabase/schema.sql

export type ProfileRole = "admin" | "consultant" | "thf_leader";
export type Season = "summer" | "winter" | "all_year";
export type AppointmentKind = "cdhf" | "itinerant";
export type BlockedScope = "cdhf" | "itinerant" | "both";
export type Modality = "in_person" | "online";
export type AppointmentStatus = "pending" | "confirmed" | "cancelled";
export type BookingType = "individual" | "group";
export type LdsAccountStatus = "yes" | "no" | "forgot_credentials";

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
  booking_type?: BookingType | null;
  organization?: string | null;
  lds_account_status?: LdsAccountStatus | null;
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
  flyer_url?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_full_name: string | null;
  actor_role: ProfileRole | null;
  action: string;
  target_entity: string;
  target_id: string | null;
  details: Record<string, unknown>;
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
          calling?: string | null;
          people_count?: number;
          booking_type?: BookingType | null;
          organization?: string | null;
          lds_account_status?: LdsAccountStatus | null;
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
          flyer_url?: string | null;
          is_active?: boolean;
          created_at?: string;
        }
      >;
      audit_logs: TableDefinition<
        AuditLog,
        {
          id?: string;
          actor_user_id?: string | null;
          actor_email?: string | null;
          actor_full_name?: string | null;
          actor_role?: ProfileRole | null;
          action: string;
          target_entity: string;
          target_id?: string | null;
          details?: Record<string, unknown>;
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
      can_request_itinerant: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      get_taken_itinerant_dates: {
        Args: {
          p_from: string | null;
          p_to: string | null;
        };
        Returns: string[];
      };
      write_audit_log: {
        Args: {
          p_actor_user_id: string | null;
          p_action: string;
          p_target_entity: string;
          p_target_id?: string | null;
          p_details?: Record<string, unknown>;
        };
        Returns: undefined;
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
