// Admin-only account creation.
//
// Deploy with Supabase Edge Functions. The function expects the standard
// injected secrets SUPABASE_URL, SUPABASE_ANON_KEY (or
// SUPABASE_PUBLISHABLE_KEY) and SUPABASE_SERVICE_ROLE_KEY. Never expose the
// service role key to the browser; it is only used inside this function.
//
// Security flow:
// 1. Verify the caller's Supabase access token.
// 2. Confirm the caller's profiles.role is exactly "admin".
// 3. Only then create the auth user with the service-role client and write
//    the requested profile data.
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function getErrorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
  ) {
    return (error as { message: string }).message;
  }
  return "";
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Método no permitido." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
      return jsonResponse({ error: "Debe iniciar sesión para continuar." }, 401);
    }

    const token = authHeader.slice(7).trim();
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey =
      Deno.env.get("SUPABASE_ANON_KEY") ??
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
      "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      console.error("Faltan variables de entorno de Supabase en la Edge Function.");
      return jsonResponse(
        { error: "La configuración del servidor está incompleta." },
        500
      );
    }

    if (!token) {
      return jsonResponse({ error: "Debe iniciar sesión para continuar." }, 401);
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const {
      data: { user: caller },
      error: callerError,
    } = await callerClient.auth.getUser(token);

    if (callerError || !caller) {
      return jsonResponse(
        { error: "La sesión no es válida o ha expirado. Inicie sesión nuevamente." },
        401
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: callerProfile, error: profileError } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", caller.id)
      .maybeSingle();

    if (profileError) {
      console.error("No se pudo verificar el rol del solicitante:", profileError);
      return jsonResponse(
        { error: "No se pudo verificar el rol del usuario." },
        500
      );
    }

    if (callerProfile?.role !== "admin") {
      return jsonResponse(
        { error: "Solo la administración puede crear usuarios." },
        403
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return jsonResponse({ error: "La solicitud no es válida." }, 400);
    }

    if (!rawBody || typeof rawBody !== "object") {
      return jsonResponse({ error: "La solicitud no es válida." }, 400);
    }

    const body = rawBody as Record<string, unknown>;
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const fullName =
      typeof body.full_name === "string" ? body.full_name.trim() : "";
    const unit =
      typeof body.unit === "string" && body.unit.trim()
        ? body.unit.trim()
        : null;
    const role = body.role;

    if (!email || !password || !fullName) {
      return jsonResponse(
        { error: "Complete el correo, la contraseña y el nombre completo." },
        400
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: "El correo electrónico no es válido." }, 400);
    }

    if (password.length < 6) {
      return jsonResponse(
        { error: "La contraseña debe tener al menos 6 caracteres." },
        400
      );
    }

    if (role !== "admin" && role !== "thf_leader") {
      return jsonResponse({ error: "Seleccione un rol válido." }, 400);
    }

    const { data: created, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          unit,
        },
      });

    if (createError || !created.user) {
      console.error("Error al crear el usuario de Auth:", createError);
      const message = getErrorMessage(createError).toLowerCase();
      if (
        message.includes("already") ||
        message.includes("registered") ||
        message.includes("exists")
      ) {
        return jsonResponse(
          { error: "Ya existe una cuenta con este correo electrónico." },
          409
        );
      }
      if (message.includes("password")) {
        return jsonResponse(
          { error: "La contraseña no cumple los requisitos de seguridad." },
          400
        );
      }
      if (message.includes("email")) {
        return jsonResponse(
          { error: "El correo electrónico no es válido." },
          400
        );
      }
      return jsonResponse({ error: "No se pudo crear el usuario." }, 500);
    }

    // The on_auth_user_created trigger creates a profile with the default
    // role. Upsert the complete profile so the admin-selected role is applied.
    const { error: upsertError } = await adminClient.from("profiles").upsert(
      {
        id: created.user.id,
        email,
        full_name: fullName,
        unit,
        role,
      },
      { onConflict: "id" }
    );

    if (upsertError) {
      console.error("No se pudo guardar el perfil del usuario:", upsertError);
      const { error: rollbackError } =
        await adminClient.auth.admin.deleteUser(created.user.id);
      if (rollbackError) {
        console.error("No se pudo revertir el usuario de Auth:", rollbackError);
      }
      return jsonResponse(
        { error: "No se pudo guardar el perfil del usuario." },
        500
      );
    }

    return jsonResponse(
      {
        user: {
          id: created.user.id,
          email,
          full_name: fullName,
          unit,
          role,
        },
      },
      200
    );
  } catch (error) {
    console.error("Error inesperado en admin-create-user:", error);
    return jsonResponse(
      { error: "Ocurrió un error inesperado. Intente nuevamente." },
      500
    );
  }
});
