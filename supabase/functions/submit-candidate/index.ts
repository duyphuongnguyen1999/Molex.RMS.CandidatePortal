import { createClient } from "npm:@supabase/supabase-js@2";
import {
  createRemoteJWKSet,
  errors as joseErrors,
  jwtVerify,
} from "npm:jose@6";

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_PATTERN = /^(?:\+[1-9]\d{8,14}|0\d{9,10})$/;
const CURRENT_ID_PATTERN = /^\d{12}$/;
const OLD_ID_PATTERN = /^\d{9,12}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type JsonRecord = Record<string, unknown>;

class ValidationError extends Error {}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(
  record: JsonRecord,
  key: string,
  maxLength = 500,
): string {
  const value = record[key];
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new ValidationError(`Trường ${key} không hợp lệ.`);
  }
  return value.trim();
}

function optionalString(
  record: JsonRecord,
  key: string,
  maxLength = 100,
): string {
  const value = record[key];
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" || value.length > maxLength) {
    throw new ValidationError(`Trường ${key} không hợp lệ.`);
  }
  return value.trim();
}

function validIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function getAllowedOrigins(): Set<string> {
  const configured = Deno.env.get("ALLOWED_ORIGINS") ?? "http://localhost:4200";
  return new Set(
    configured
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
}

function corsHeaders(origin: string): HeadersInit {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  origin: string,
  status: number,
  body: JsonRecord,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

Deno.serve(async (request: Request): Promise<Response> => {
  const origin = request.headers.get("Origin") ?? "";
  const allowedOrigins = getAllowedOrigins();

  if (!origin || !allowedOrigins.has(origin)) {
    return new Response(JSON.stringify({ error: "Origin không được phép." }), {
      status: 403,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Vary: "Origin",
      },
    });
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== "POST") {
    return jsonResponse(origin, 405, {
      error: "Phương thức không được hỗ trợ.",
    });
  }

  const googleClientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const expectedConsentVersion = Deno.env.get("CONSENT_VERSION");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (
    !googleClientId ||
    !expectedConsentVersion ||
    !supabaseUrl ||
    !serviceRoleKey
  ) {
    console.error("Missing required function secrets.");
    return jsonResponse(origin, 500, {
      error: "Máy chủ chưa được cấu hình đầy đủ.",
    });
  }

  try {
    const body: unknown = await request.json();
    if (!isRecord(body))
      throw new ValidationError("Dữ liệu gửi lên không hợp lệ.");

    const requestId = requiredString(body, "requestId", 36);
    const idToken = requiredString(body, "idToken", 8192);
    const phone = requiredString(body, "phone", 16);
    if (!UUID_PATTERN.test(requestId))
      throw new ValidationError("requestId không hợp lệ.");
    if (!PHONE_PATTERN.test(phone))
      throw new ValidationError("Số điện thoại không hợp lệ.");

    if (!isRecord(body["consent"]))
      throw new ValidationError("Thông tin đồng ý không hợp lệ.");
    const consent = body["consent"];
    const submittedVersion = requiredString(consent, "version", 50);
    const acceptedAt = requiredString(consent, "acceptedAt", 40);
    if (submittedVersion !== expectedConsentVersion) {
      throw new ValidationError(
        "Thông báo quyền riêng tư đã được cập nhật. Vui lòng tải lại trang và xác nhận lại.",
      );
    }
    const acceptedDate = new Date(acceptedAt);
    if (Number.isNaN(acceptedDate.getTime()))
      throw new ValidationError("Thời điểm đồng ý không hợp lệ.");

    if (!isRecord(body["citizen"]))
      throw new ValidationError("Thông tin CCCD không hợp lệ.");
    const citizen = body["citizen"];
    const citizenId = requiredString(citizen, "citizenId", 12);
    const oldCitizenId = optionalString(citizen, "oldCitizenId", 12);
    const fullName = requiredString(citizen, "fullName", 200);
    const dateOfBirth = requiredString(citizen, "dateOfBirth", 10);
    const gender = requiredString(citizen, "gender", 30);
    const address = requiredString(citizen, "address", 500);
    const issuedDate = requiredString(citizen, "issuedDate", 10);

    if (!CURRENT_ID_PATTERN.test(citizenId))
      throw new ValidationError("Số CCCD không hợp lệ.");
    if (oldCitizenId && !OLD_ID_PATTERN.test(oldCitizenId))
      throw new ValidationError("Số giấy tờ cũ không hợp lệ.");
    if (!validIsoDate(dateOfBirth) || !validIsoDate(issuedDate))
      throw new ValidationError("Ngày trong thông tin CCCD không hợp lệ.");

    const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
      issuer: GOOGLE_ISSUERS,
      audience: googleClientId,
      algorithms: ["RS256"],
    });

    const email =
      typeof payload.email === "string"
        ? payload.email.trim().toLowerCase()
        : "";
    if (!EMAIL_PATTERN.test(email) || payload.email_verified !== true) {
      throw new ValidationError("Email Google chưa được xác minh.");
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error } = await supabase.from("candidate_submissions").insert({
      id: requestId,
      email,
      phone,
      citizen_id: citizenId,
      old_citizen_id: oldCitizenId || null,
      full_name: fullName,
      date_of_birth: dateOfBirth,
      gender,
      address,
      issued_date: issuedDate,
      consent_version: submittedVersion,
      consent_at: new Date().toISOString(),
    });

    if (error?.code === "23505") {
      return jsonResponse(origin, 200, { ok: true, requestId });
    }
    if (error) {
      console.error("Database insert failed", { code: error.code, requestId });
      return jsonResponse(origin, 500, {
        error: "Chưa thể lưu thông tin. Vui lòng thử lại.",
      });
    }

    return jsonResponse(origin, 201, { ok: true, requestId });
  } catch (error: unknown) {
    if (error instanceof ValidationError) {
      return jsonResponse(origin, 400, { error: error.message });
    }
    if (error instanceof joseErrors.JOSEError) {
      return jsonResponse(origin, 401, {
        error: "Phiên xác thực Google không hợp lệ hoặc đã hết hạn.",
      });
    }
    console.error("Unhandled submit-candidate error", error);
    return jsonResponse(origin, 500, { error: "Đã xảy ra lỗi máy chủ." });
  }
});
