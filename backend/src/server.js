import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import express from "express";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";
import { MercadoPagoConfig, Preference } from "mercadopago";

const app = express();
const PORT = process.env.PORT || 4000;

const allowedOrigins = [
  "http://localhost:5173",
  "https://urban-tribble-q5vqxgjqgv6h94x7-5173.app.github.dev",
  "https://sve-saas.vercel.app",
  "https://sve.informespsicologicos.com"
];

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Not allowed by CORS"));
    }
  })
);

app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL || "",
  process.env.SUPABASE_SERVICE_ROLE_KEY || ""
);

const mpClient = process.env.MERCADOPAGO_ACCESS_TOKEN
  ? new MercadoPagoConfig({
      accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN
    })
  : null;

const plans = {
  professional: {
    title: "SVE Plan Profesional",
    price: 19900,
    description: "Hasta 50 documentos mensuales"
  },
  clinic: {
    title: "SVE Plan Consultorio",
    price: 39900,
    description: "Hasta 200 documentos mensuales"
  },
  enterprise: {
    title: "SVE Plan Institucional",
    price: 89900,
    description: "Hasta 1000 documentos mensuales"
  }
};

function calculateAge(birthDate, asOf) {
  const birth = String(birthDate || "").slice(0, 10);
  const date = String(asOf || new Date().toISOString()).slice(0, 10);
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoDate.test(birth) || !isoDate.test(date) || birth > date) return "";
  return Number(date.slice(0, 4)) - Number(birth.slice(0, 4)) - (date.slice(5) < birth.slice(5) ? 1 : 0);
}

function normalizeStatus(status) {
  const normalized = String(status || "").trim().toLowerCase();

  if (["valid", "validado", "válido", "valido", "active", "activo"].includes(normalized)) {
    return "valid";
  }

  if (["revoked", "revocado", "revocada"].includes(normalized)) {
    return "revoked";
  }

  if (["annulled", "canceled", "cancelled", "anulado", "anulada"].includes(normalized)) {
    return "anulado";
  }

  return normalized || "unknown";
}

function isValidStatus(status) {
  return normalizeStatus(status) === "valid";
}

function publicValidationResponse({
  code,
  legacyCode = null,
  status,
  issuer,
  licenseNumber = null,
  issuedAt
}) {
  const normalizedStatus = normalizeStatus(status);

  return {
    found: true,
    valid: isValidStatus(normalizedStatus),
    code,
    legacyCode,
    status: normalizedStatus,
    issuer: issuer || "InformesPsicologicos.com",
    licenseNumber: licenseNumber || null,
    issuedAt: issuedAt || null,
    documentUrl: `/d/${encodeURIComponent(code)}`
  };
}

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "SVE API"
  });
});

const PUBLIC_CODE = /^(?:[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}|CERT-\d{4}-\d{3})$/;

function readPublicCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return PUBLIC_CODE.test(code) ? code : null;
}

function lookupUnavailable(res, stage, error) {
  // Do not log document codes, names, query strings or provider messages.
  const code = typeof error?.code === "string" && /^[A-Z0-9]{1,16}$/.test(error.code)
    ? error.code : "UNKNOWN";
  console.error("SVE document lookup failed", { stage, code });
  return res.status(503).json({ error: "No se pudo consultar el registro en este momento." });
}

async function findPublicDocument(req, res) {
  const code = readPublicCode(req.params.code ?? req.body?.code);
  res.set("Cache-Control", "no-store");
  if (!code) {
    return res.status(400).json({ error: "Formato de código inválido." });
  }

  try {
    const modern = await supabase.from("documents")
      .select("public_code,status,issued_at,professional_id,voided_at,replaced_by_code")
      .eq("public_code", code)
      .maybeSingle();
    if (modern.error) return lookupUnavailable(res, "public-document", modern.error);

    let row = modern.data;
    if (!row) {
      const legacy = await supabase.from("certificates")
        .select("public_code,code,status,issuer,issued_at,professional_id")
        .eq(code.startsWith("CERT-") ? "code" : "public_code", code)
        .maybeSingle();
      if (legacy.error) return lookupUnavailable(res, "public-certificate", legacy.error);
      row = legacy.data;
    }

    if (!row) {
      return res.status(404).json({ found: false, valid: false, error: "Documento no encontrado." });
    }

    let professional;
    if (row.professional_id) {
      const issuer = await supabase.from("professionals")
        .select("full_name,license_number").eq("id", row.professional_id).maybeSingle();
      if (issuer.error) return lookupUnavailable(res, "public-issuer", issuer.error);
      professional = issuer.data;
    }

    return res.json(publicValidationResponse({
      code: row.public_code || row.code,
      status: row.replaced_by_code && row.voided_at ? "reemplazado" : row.voided_at ? "anulado" : row.status,
      issuer: professional?.full_name || row.issuer,
      licenseNumber: professional?.license_number,
      issuedAt: row.issued_at
    }));
  } catch (error) {
    return lookupUnavailable(res, "public-lookup", error);
  }
}

app.post("/api/validate", findPublicDocument);
app.get("/api/documents/public/:code", findPublicDocument);
app.get("/api/certificates/:code", findPublicDocument);

function validGrantDocument(document) {
  return document && !document.voided_at && !document.replaced_by_code && isValidStatus(document.status);
}

const accessHash = code => createHash("sha256").update(code, "utf8").digest("hex");
const missingAccess = res => res.status(404).json({found:false,valid:false,error:"Este acceso no está disponible o venció. Pedí otra copia al profesional."});
async function findAccess(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!/^SVE(?:-[A-F0-9]{4}){8}$/.test(code)) return {};
  const grant = await supabase.from("document_access_codes").select("document_id")
    .eq("code_hash", accessHash(code)).gt("expires_at",new Date().toISOString()).is("revoked_at",null).maybeSingle();
  if (grant.error || !grant.data) return {error:grant.error};
  const row = await supabase.from("documents").select("id,public_code,professional_id,status,issued_at,voided_at,replaced_by_code")
    .eq("id",grant.data.document_id).maybeSingle();
  return {error:row.error, data:validGrantDocument(row.data) ? row.data : null};
}

app.post("/api/document-access/verify", async (req,res) => {
  res.set("Cache-Control","private, no-store");
  try {
    const {data,error} = await findAccess(req.body?.code);
    if (error) return lookupUnavailable(res,"access-verify",error);
    if (!data) return missingAccess(res);
    const issuer = await supabase.from("professionals").select("full_name,license_number")
      .eq("id",data.professional_id).maybeSingle();
    if (issuer.error) return lookupUnavailable(res,"access-issuer",issuer.error);
    return res.json(publicValidationResponse({code:data.public_code,status:data.status,issuedAt:data.issued_at,
      issuer:issuer.data?.full_name,licenseNumber:issuer.data?.license_number}));
  } catch (error) { return lookupUnavailable(res,"access-verify",error); }
});

app.all("/api/documents/private/:code/access", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  if (!["GET", "POST", "DELETE"].includes(req.method)) return res.sendStatus(405);
  const code = readPublicCode(req.params.code);
  const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return res.sendStatus(401);
  if (!code) return res.sendStatus(400);
  try {
    const { data: auth, error } = await supabase.auth.getUser(token);
    if (error || !auth?.user) return res.sendStatus(401);
    const owner = await supabase.from("professionals").select("id").eq("auth_user_id", auth.user.id).maybeSingle();
    if (owner.error) return lookupUnavailable(res, "access-owner", owner.error);
    if (!owner.data) return res.sendStatus(404);
    const document = await supabase.from("documents")
      .select("id,status,voided_at,replaced_by_code").eq("public_code", code)
      .eq("professional_id", owner.data.id).maybeSingle();
    if (document.error) return lookupUnavailable(res, "access-document", document.error);
    if (!document.data || (req.method === "POST" && !validGrantDocument(document.data))) return res.sendStatus(404);
    const id = document.data.id;
    if (req.method === "GET") {
      const result = await supabase.from("document_access_codes").select("id,created_at,expires_at")
        .eq("document_id", id).gt("expires_at", new Date().toISOString()).is("revoked_at",null).order("created_at",{ascending:false}).limit(100);
      if (result.error) return lookupUnavailable(res, "access-list", result.error);
      return res.json({ grants: result.data });
    }
    if (req.method === "DELETE") {
      const accessId = req.body?.id;
      if (typeof accessId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(accessId)) return res.sendStatus(400);
      const result = await supabase.from("document_access_codes").update({revoked_at:new Date().toISOString()})
        .eq("document_id",id).eq("id",accessId).is("revoked_at",null);
      if (result.error) return lookupUnavailable(res,"access-revoke",result.error);
      return res.sendStatus(204);
    }
    const printed = "SVE-" + randomBytes(16).toString("hex").toUpperCase().match(/.{4}/g).join("-");
    const expires = new Date(Date.now() + 30*24*60*60*1000).toISOString();
    const result = await supabase.from("document_access_codes").insert({document_id:id,code_hash:accessHash(printed),expires_at:expires})
      .select("id").single();
    if (result.error) return lookupUnavailable(res,"access-create",result.error);
    return res.status(201).json({code:printed,expiresAt:expires,id:result.data.id});
  } catch (error) { return lookupUnavailable(res, "access-operation", error); }
});

app.get("/api/documents/private/:code", renderDocument);
app.post("/api/document-access/open", renderDocument);

async function renderDocument(req,res) {
  res.set("Cache-Control","private, no-store");
  const code = readPublicCode(req.params.code);
  const shared = req.method === "POST";
  const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  let owner;
  let document;
  if (shared) {
    const candidate = await findAccess(req.body?.code);
    if (candidate.error) return lookupUnavailable(res,"shared-code",candidate.error);
    if (!candidate.data) return missingAccess(res);
    owner = await supabase.from("professionals")
      .select("id,full_name,profession,license_number,specialty,institution,signature_url,phone")
      .eq("id", candidate.data.professional_id).maybeSingle();
    if (owner.error) return lookupUnavailable(res, "shared-issuer", owner.error);
    if (!owner.data) return res.status(404).json({ error: "Acceso no disponible." });
    const result = await supabase.from("documents")
      .select("id,public_code,professional_id,patient_id,patient_identity_snapshot,status,voided_at,replaced_by_code,issued_at,created_at,document_type,diagnosis,treatment,observations,license_from,license_to")
      .eq("id", candidate.data.id).eq("professional_id", owner.data.id).maybeSingle();
    if (result.error) return lookupUnavailable(res, "shared-read", result.error);
    if (!validGrantDocument(result.data)) return res.status(404).json({ error: "Acceso no disponible." });
    document = result.data;
  } else {
    if (!token) return res.status(401).json({error:"Iniciá sesión para ver el documento."});
    if (!code) return res.status(400).json({error:"Formato de código inválido."});
    const {data:auth,error:authError} = await supabase.auth.getUser(token);
    if (authError || !auth?.user) return res.status(401).json({error:"La sesión no es válida o venció."});
    owner = await supabase.from("professionals").select("*").eq("auth_user_id", auth.user.id).maybeSingle();
    if (owner.error) return lookupUnavailable(res, "private-owner", owner.error);
    if (!owner.data) return res.status(404).json({ error: "Documento no encontrado." });
    const result = await supabase.from("documents").select("*")
      .eq("public_code", code).eq("professional_id", owner.data.id).maybeSingle();
    if (result.error) return lookupUnavailable(res, "private-document", result.error);
    document = result.data;
  }
  if (document) {
    const professional = owner.data;
    let patient = null;
    if (document.patient_id) {
      const match = await supabase.from("patients").select(shared ? "full_name,dni,birth_date,sex,health_coverage,health_plan,credential_number" : "*")
        .eq("id", document.patient_id)
        .eq("professional_id", professional.id)
        .maybeSingle();
      if (match.error) return lookupUnavailable(res, "private-patient", match.error);
      if (!match.data) return res.status(404).json({ error: "Documento no encontrado." });
      patient = match.data;
    }

    if (shared) {
      const fresh = await findAccess(req.body?.code);
      if (fresh.error) return lookupUnavailable(res,"shared-recheck",fresh.error);
      if (fresh.data?.id !== document.id) return missingAccess(res);
    }
    const identity = document.patient_identity_snapshot || patient;
    return res.json({
      code: document.public_code,
      legacyCode: null,
      status: document.replaced_by_code && document.voided_at ? "reemplazado" : document.voided_at ? "anulado" : normalizeStatus(document.status),
      issuedAt: document.issued_at,
      createdAt: document.created_at || null,
      pdfUrl: shared ? null : (document.pdf_url || document.document_url || null),
      professional: professional
        ? {
            id: professional.id,
            fullName: professional.full_name,
            profession: professional.profession,
            licenseNumber: professional.license_number,
            specialty: professional.specialty,
            institution: professional.institution,
            ...(shared ? {} : {
              cuil: professional.cuil,
              professionalCode: professional.professional_code,
              email: professional.email,
              website: professional.website,
              logoUrl: professional.logo_url
            }),
            phone: professional.phone,
            signatureUrl: professional.signature_url
          }
        : null,
      patient: patient
        ? {
            fullName: identity.full_name,
            dni: identity.dni,
            birthDate: identity.birth_date,
            age: calculateAge(identity.birth_date, document.issued_at || document.created_at),
            sex: patient.sex || "",
            healthCoverage: patient.health_coverage || "",
            healthPlan: patient.health_plan || "",
            credentialNumber: patient.credential_number || ""
          }
        : null,
      document: {
        type: document.document_type,
        diagnosis: document.diagnosis,
        treatment: document.treatment,
        observations: document.observations,
        licenseFrom: document.license_from,
        licenseTo: document.license_to,
        body: document.document_body || ""
      }
    });
  }

  const { data, error } = await supabase
    .from("certificates")
    .select("*")
    .eq(code.startsWith("CERT-") ? "code" : "public_code", code)
    .eq("professional_id", owner.data.id)
    .maybeSingle();

  if (error) return lookupUnavailable(res, "private-certificate", error);
  if (!data) {
    return res.status(404).json({ error: "Documento no encontrado." });
  }

  return res.json({
    code: data.public_code || data.code,
    legacyCode: data.code,
    status: normalizeStatus(data.status),
    issuedAt: data.issued_at,
    createdAt: data.created_at || null,
    pdfUrl: data.document_url || null,
    documentUrl: data.document_url || null,
    professional: owner.data
      ? {
          id: owner.data.id,
          fullName: owner.data.full_name,
          profession: owner.data.profession,
          licenseNumber: owner.data.license_number,
          specialty: owner.data.specialty,
          institution: owner.data.institution,
          cuil: owner.data.cuil,
          professionalCode: owner.data.professional_code,
          email: owner.data.email,
          phone: owner.data.phone,
          website: owner.data.website,
          logoUrl: owner.data.logo_url,
          signatureUrl: owner.data.signature_url
        }
      : null,
    patient: {
      fullName: data.patient_full_name || data.holder_name || "",
      dni: data.patient_dni || "",
      birthDate: data.patient_birth_date || "",
      age: data.patient_age || "",
      sex: data.patient_sex || "",
      healthCoverage: data.patient_health_coverage || "",
      healthPlan: data.patient_health_plan || "",
      credentialNumber: data.patient_credential_number || ""
    },
    document: {
      type: data.document_type || "",
      diagnosis: data.diagnosis || "",
      treatment: data.treatment || "",
      licenseFrom: data.license_from || "",
      licenseTo: data.license_to || "",
      body: data.document_body || "",
      observations: data.observations || ""
    }
  });
}

app.post("/api/payments/checkout", async (req, res) => {

  const { planId } = req.body;

  const plan = plans[planId];

  if (!plan) {

    return res.status(400).json({
      error: "Plan inválido."
    });

  }

  if (!mpClient) {

    return res.status(501).json({
      error:
        "Mercado Pago no está configurado. Cargue MERCADOPAGO_ACCESS_TOKEN en el backend."
    });

  }

  try {

    const preference = new Preference(mpClient);

    const result = await preference.create({

      body: {

        items: [
          {
            title: plan.title,
            description: plan.description,
            quantity: 1,
            currency_id: "ARS",
            unit_price: plan.price
          }
        ],

        back_urls: {
          success: process.env.MERCADOPAGO_SUCCESS_URL,
          failure: process.env.MERCADOPAGO_FAILURE_URL,
          pending: process.env.MERCADOPAGO_PENDING_URL
        },

        auto_return: "approved",

        metadata: {
          plan_id: planId
        }

      }

    });

    res.json({
      init_point: result.init_point,
      id: result.id
    });

  } catch (err) {

    console.error(err);

    res.status(500).json({
      error: "No se pudo crear el checkout."
    });

  }

});

app.listen(PORT, () => {
  console.log(`SVE API running on port ${PORT}`);
});
