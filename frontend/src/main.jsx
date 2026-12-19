import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link
} from "react-router-dom";
import {
  CheckCircle,
  ShieldCheck,
  QrCode,
  FileCheck,
  Building2,
  CreditCard,
  Mail,
  XCircle,
  Loader2,
  ExternalLink,
  RotateCcw,
  BadgeCheck
} from "lucide-react";
import "./styles.css";
import { takeQrAccessCode } from "./printed-access.js";
import DocumentPage from "./pages/DocumentPage";
import DocumentTemplate from "./components/DocumentTemplate";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./contexts/AuthContext";
import Profile from "./pages/Profile";
import Patients from "./pages/patients/Patients";
import Patient from "./pages/patients/Patient";
import NewPatient from "./pages/patients/NewPatient";
import NewDocument from "./pages/documents/NewDocument";
import Documents from "./pages/documents/Documents";
import Document from "./pages/documents/Document";
import EditDocument from "./pages/documents/EditDocument";


const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
const WHATSAPP = import.meta.env.VITE_WHATSAPP_NUMBER || "5491124028499";
const CONTACT_EMAIL = "sve.atencion@outlook.com";
const PUBLIC_CODE_PATTERN = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function normalizeCode(value) {
  const clean = value.trim().toUpperCase().replace(/\s+/g, "-");

  // Nuevo formato
  if (PUBLIC_CODE_PATTERN.test(clean)) {
    return clean;
  }

  // Permite escribir el código sin guiones
  const compact = clean.replace(/-/g, "");

  if (/^[A-Z0-9]{16}$/.test(compact)) {
    return compact.match(/.{4}/g).join("-");
  }

  // Compatibilidad con certificados existentes
  const certMatch = clean.match(/^CERT[\s-]?(\d{4})[\s-]?(\d{3})$/);

  if (certMatch) {
    return `CERT-${certMatch[1]}-${certMatch[2]}`;
  }

  return null;
}

function formatValidationDate() {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short"
  }).format(new Date());
}

function formatPortalDate() {
  const value = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date());

  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatDate(date) {
  if (!date) return "-";

  return new Date(date).toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
}

function formatIssuer(issuer) {
  const name = String(issuer || "").trim();
  if (!name) return "-";
  return /^(dr\.?|dra\.?)\s/i.test(name) ? name : `Dr. ${name}`;
}

let pendingQrCode = takeQrAccessCode(window.location, window.history);

function App() {
  const [code, setCode] = useState(() => {
    const scanned = pendingQrCode;
    pendingQrCode = "";
    return scanned;
  });
  const [validation, setValidation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [opened, setOpened] = useState(null);
  const [openError, setOpenError] = useState("");
  const [opening, setOpening] = useState(false);
  const isAccessCode = /^SVE(?:-[A-F0-9]{4}){8}$/i.test(code.trim());
  useEffect(() => {
    if (!code) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById("validation-form")?.scrollIntoView();
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const clear = () => { setCode(""); setOpened(null); setValidation(null); };
    window.addEventListener("pagehide",clear);
    return () => window.removeEventListener("pagehide",clear);
  }, []);

  async function openReport() {
    if (opening || !validation?.accessCode) return;
    setOpening(true);
    setOpenError("");
    try {
      const response = await fetch(`${API_URL}/api/document-access/open`, {
        method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({code:validation.accessCode})
      });
      if (!response.ok) throw Error(response.status === 404 ? "Este código venció o fue revocado." : "No se pudo abrir el certificado.");
      const data = await response.json();
      if (!data.document) throw Error("No se pudo abrir el certificado.");
      setOpened(data);
    } catch (error) { setOpenError(error.message); }
    finally { setOpening(false); }
  }

 async function validateDocument(e) {
  e.preventDefault();

  const printed = code.trim().toUpperCase();
  const accessCode = /^SVE(?:-[A-F0-9]{4}){8}$/.test(printed) ? printed : null;
  const normalized = accessCode || normalizeCode(code);
  if (opening) return;
  setOpenError("");

  if (!normalized) {
    setValidation({
      type: "error",
      title: "Documento no encontrado",
      message: "El código ingresado no corresponde a un documento válido.",
      code: /^SVE/i.test(printed) ? "Código de acceso" : (code.trim() || "-"),
      validatedAt: formatValidationDate()
    });
    return;
  }

  setLoading(true);
  setValidation(null);

  try {
    const response = await fetch(`${API_URL}${accessCode ? "/api/document-access/verify" : "/api/validate"}`, {
      cache: "no-store",
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        code: normalized
      })
    });

    const data = await response.json();

    if (response.ok && data.found && !data.valid) {
      setValidation({
        type: "special",
        certificate: {
          code: data.code,
          status: data.status,
          issuer: data.issuer,
          licenseNumber: data.licenseNumber,
          verifiedBy: "Registro de SVE",
          validatedAt: formatValidationDate(),
          documentUrl: data.documentUrl
        }
      });
      return;
    }

    if (!response.ok || !data.valid) {
      setValidation({
        type: "error",
        title: response.status >= 500 ? "No se pudo consultar el registro" : "Documento no encontrado",
        message:
          data.error || data.message ||
          "El documento no existe o fue eliminado del sistema.",
        code: accessCode ? "Código de acceso" : normalized,
        validatedAt: formatValidationDate()
      });

      return;
    }

    setValidation({
      type: "success",
      title: "Documento auténtico",
      accessCode,
      certificate: {
        code: data.code,
        status: data.status,
        issuer: data.issuer,
        licenseNumber: data.licenseNumber,
        verifiedBy: "Registro de SVE",
        validatedAt: formatValidationDate(),
        documentUrl: data.documentUrl
      }
    });
  } catch (error) {
    setValidation({
      type: "error",
      title: "Error de conexión",
      message:
        "No fue posible comunicarse con el servidor de validación.",
      code: accessCode ? "Código de acceso" : normalized,
      validatedAt: formatValidationDate()
    });
  } finally {
    setLoading(false);
  }
}

  function resetValidation() {
    if (opening) return;
    setOpenError("");
    setCode("");
    setValidation(null);
    setLoading(false);
  }

  async function createCheckout(planId) {
    try {
      const res = await fetch(`${API_URL}/api/payments/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId })
      });

      const data = await res.json();

      if (!res.ok || !data.init_point) {
        alert(data.error || "El checkout aún no está configurado.");
        return;
      }

      window.location.href = data.init_point;
    } catch {
      alert("No se pudo iniciar el pago. Verifique la configuración del backend.");
    }
  }

  if (opened) return <main><button type="button" className="sveCloseAccess" onClick={() => { setOpened(null); resetValidation(); }}>Cerrar certificado</button><style>{`@media print { .sveCloseAccess { display:none !important; } }`}</style><DocumentTemplate documentData={opened} /></main>;

  return (
    <>
      <header className="header">
        <div className="portalBar">
          <div className="container portalBarContent">
            <span>Portal de validación documental profesional</span>
            <span>{formatPortalDate()}</span>
          </div>
        </div>
        <div className="container nav">
          <a href="#inicio" className="brand">
            <div className="logo">SVE</div>
            <div>
              <strong>SVE</strong>
              <span>Sistema de Validación Electrónica</span>
            </div>
          </a>

         <nav>
  <a href="#inicio">INICIO</a>
  <a href="#validar">VALIDADOR</a>
  <a href="#seguridad">SEGURIDAD</a>
  <a href="#planes">SERVICIOS</a>
  <a href="#contacto">SOPORTE</a>

  <Link
    to="/login"
    style={{
      marginLeft: 20,
      color: "#2563eb",
      fontWeight: "bold",
      textDecoration: "none"
    }}
  >
    Iniciar sesión
  </Link>
</nav>
        </div>
      </header>

      <main id="inicio">
        <section className="hero">
          <div className="container heroGrid">
            <div>
              <div className="badge">
                <span></span>
                Plataforma SaaS de verificación documental
              </div>

              <h1>Validación electrónica profesional para documentos digitales.</h1>

              <p className="lead">
                SVE permite verificar certificados, informes y constancias mediante
                código QR o código único registrado en SVE, sin exponer datos sensibles del titular ni
                datos profesionales en la validación pública-
              </p>

              <div className="actions">
                <a className="btn primary" href="#validar">
                  Validar documento
                </a>
                <a className="btn secondary" href="#planes">
                  Ver planes
                </a>
              </div>

              <div className="institutionalNotice">
                <strong>Validación pública disponible</strong>
                <span>
                  Consulte el estado, profesional emisor y matrícula mediante el
                  código único incorporado en cada documento.
                </span>
              </div>
            </div>

            <div className="mock">
              <div className="qr">
                <QrCode size={110} />
              </div>

              <div className="verified">
                <CheckCircle />
                Documento auténtico
              </div>

              <div className="dataRows">
                <div>
                  <span>Código</span>
                  <strong>A7KF-93XD-LP4Q-82WM</strong>
                </div>

                <div>
                  <span>Estado</span>
                  <strong className="ok">Válido</strong>
                </div>

                <div>
                  <span>Verificado por</span>
                  <strong>Sistema de Validación Electrónica (SVE)</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="validar" className="section validatorSection">
          <div className="container validator">
            <div className="validatorIntro">
              <p className="kicker">Validación pública</p>
              <h2>Ingrese el código del documento</h2>
              <p className="muted">
                La validación pública confirma la autenticidad del documento sin
                mostrar nombre del paciente, DNI, diagnóstico ni contenido clínico.
                Solo identifica al profesional emisor y su matrícula.
              </p>
            </div>

            <form id="validation-form" onSubmit={validateDocument} className="formCard">
              <div id="validation-guide" className="validationGuide">
                <h3>{isAccessCode ? "Cómo abrir tu informe" : "Cómo validar un documento"}</h3>
                <ol>
                  <li>{isAccessCode ? "Tu código ya está cargado." : "Ingresá el código que figura en el documento."}</li>
                  <li>Tocá <strong>Validar</strong>.</li>
                  <li>
                    Cuando el código sea válido, tocá <strong>Ver comprobante de validación</strong>
                    {isAccessCode ? " para abrir el informe completo. No necesitás una cuenta." : " para consultar el resultado."}
                  </li>
                </ol>
                {!isAccessCode && <p>Para abrir el informe completo, usá el QR de la copia para el destinatario.</p>}
              </div>
              <label htmlFor="validation-code">Código de validación</label>

              <div className="inputRow">
                <input
                  id="validation-code"
                  aria-describedby="validation-guide"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="A7KF-93XD-LP4Q-82WM"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={loading || opening}
                />

                <button className="btn primary" disabled={loading || opening}>
                  {loading ? (
                    <>
                      <Loader2 className="spin" size={18} />
                      Validando
                    </>
                  ) : (
                    <>
                      <BadgeCheck size={18} />
                      Validar
                    </>
                  )}
                </button>
              </div>

              {loading && (
                <div className="professionalLoader">
                  <div className="loaderRing">
                    <Loader2 className="spin" />
                  </div>
                  <div>
                    <strong>Consultando registro documental</strong>
                    <p>Verificando código público, estado y entidad emisora.</p>
                  </div>
                </div>
              )}

              {validation?.type === "success" && (
                <VerifiedDocumentCard
                  certificate={validation.certificate}
                  onReset={resetValidation}
                  onOpen={validation.accessCode ? openReport : undefined}
                  openError={openError}
                  opening={opening}
                />
              )}

              {validation?.type === "special" && (
                <SpecialStatusDocumentCard
                  certificate={validation.certificate}
                  onReset={resetValidation}
                />
              )}

              {validation?.type === "error" && (
                <InvalidDocumentCard validation={validation} onReset={resetValidation} />
              )}
            </form>
          </div>
        </section>

        <section id="seguridad" className="section dark">
          <div className="container">
            <p className="kicker">Seguridad</p>
            <h2>Diseñado para verificar documentos y proteger datos sensibles.</h2>

            <div className="featureGrid">
              <Feature
                icon={<ShieldCheck />}
                title="Validación pública segura"
                text="La consulta pública confirma autenticidad sin exponer datos personales ni profesionales."
              />

              <Feature
                icon={<FileCheck />}
                title="Código no correlativo"
                text="Cada documento usa un código público aleatorio, difícil de adivinar o enumerar."
              />

              <Feature
                icon={<Building2 />}
                title="Documento separado"
                text="El contenido completo se visualiza únicamente desde el documento original validado."
              />
            </div>
          </div>
        </section>

        <section id="planes" className="section">
          <div className="container center">
            <p className="kicker">Planes</p>
            <h2>Planes comerciales sugeridos</h2>
            <p className="muted">
              Los precios pueden modificarse luego. El botón llama al backend para
              crear el checkout de Mercado Pago.
            </p>

            <div className="pricing">
              <Plan
                name="Profesional"
                price="$19.900/mes"
                planId="professional"
                items={[
                  "50 documentos/mes",
                  "QR y código único",
                  "Soporte por email"
                ]}
                onCheckout={createCheckout}
              />

              <Plan
                featured
                name="Consultorio"
                price="$39.900/mes"
                planId="clinic"
                items={[
                  "200 documentos/mes",
                  "Personalización institucional",
                  "Soporte por WhatsApp"
                ]}
                onCheckout={createCheckout}
              />

              <Plan
                name="Institucional"
                price="$89.900/mes"
                planId="enterprise"
                items={[
                  "1.000 documentos/mes",
                  "Usuarios y roles",
                  "Implementación asistida"
                ]}
                onCheckout={createCheckout}
              />
            </div>
          </div>
        </section>

        <section id="contacto" className="section">
          <div className="container contact">
            <div>
              <p className="kicker">Contacto</p>
              <h2>Implementar SVE</h2>
              <p className="muted">
                Para consultas comerciales o soporte, comuníquese por email o WhatsApp.
              </p>
            </div>

            <div className="contactLinks">
              <a href={`mailto:${CONTACT_EMAIL}`}>
                <Mail />
                {CONTACT_EMAIL}
              </a>

              <a
                href={`https://wa.me/${WHATSAPP}`}
                aria-label="Contactar por WhatsApp"
                target="_blank"
                rel="noreferrer"
              >
                <svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.47 14.38c-.3-.15-1.77-.87-2.05-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.17.2-.35.23-.65.08-.3-.15-1.27-.47-2.42-1.49-.89-.8-1.5-1.78-1.67-2.08-.18-.3-.02-.46.13-.61.13-.13.3-.35.45-.53.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49 0 1.47 1.07 2.89 1.22 3.09.15.2 2.11 3.22 5.12 4.52.71.31 1.27.49 1.71.63.72.23 1.37.2 1.89.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.13-.27-.2-.57-.35M12.04 21.79h-.01a9.82 9.82 0 0 1-5.01-1.37l-.36-.21-3.73.98 1-3.63-.24-.37a9.8 9.8 0 1 1 8.35 4.6M20.38 3.57A11.77 11.77 0 0 0 12.04.12 11.79 11.79 0 0 0 1.83 17.81L.16 23.9l6.23-1.64a11.78 11.78 0 0 0 5.64 1.44h.01A11.79 11.79 0 0 0 20.38 3.57" />
                </svg>
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="container footer">
          © 2026 SVE · Sistema de Validación Electrónica · v1.2.6
        </div>
      </footer>
    </>
  );
}

function VerifiedDocumentCard({ certificate, onReset, onOpen, opening, openError }) {
  return (
    <article className="verificationCard verifiedCard">
      <div className="verificationHeader">
        <div className="verificationIcon successIcon">
          <CheckCircle />
        </div>

        <div>
          <p className="eyebrow">Documento auténtico</p>
          <h3>El código corresponde a un documento válido en el registro de SVE.</h3>
        </div>
      </div>

      {onOpen && (
        <div className="verificationActions recipientAction">
          <p>Ya validaste el código. Tocá el botón para abrir el informe completo.</p>
          <button type="button" className="btn primary" onClick={onOpen} disabled={opening}>
            <ExternalLink size={18} />
            {opening ? "Abriendo…" : "Ver comprobante de validación"}
          </button>
          {openError && <p role="alert">{openError}</p>}
        </div>
      )}

      <div className="verificationGrid">
        <ValidationRow label="Código" value={certificate.code} />
        <ValidationRow label="Estado" value={certificate.status} highlight />
        <ValidationRow label="Emitido por" value={formatIssuer(certificate.issuer)} />
        <ValidationRow label="Matrícula" value={certificate.licenseNumber || "-"} />
        <ValidationRow label="Verificado por" value={certificate.verifiedBy} />
        <ValidationRow
          label="Fecha y hora de validación"
          value={certificate.validatedAt}
        />
      </div>

      {!onOpen && (
        <div className="privacyNotice">
          La validación pública identifica al profesional emisor y su matrícula,
          sin mostrar datos del paciente, diagnóstico ni contenido clínico.
        </div>
      )}

      <div className="verificationActions">
        {!onOpen && certificate.documentUrl ? (
          <a
            className="btn primary"
           href={`/d/${certificate.code}`}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={18} />
            Ver comprobante de validación
          </a>
        ) : null}
        <button type="button" className="btn secondary" onClick={onReset} disabled={opening}>
          <RotateCcw size={18} />
          Validar otro documento
        </button>
      </div>
    </article>
  );
}

function SpecialStatusDocumentCard({ certificate, onReset }) {
  const isRevoked = String(certificate.status).toLowerCase() === "revoked";
  const isReplaced = certificate.status === "reemplazado";
  const statusLabel = isReplaced ? "REEMPLAZADO" : isRevoked ? "REVOCADO" : certificate.status === "anulado" ? "ANULADO" : "NO VIGENTE";

  return (
    <article className="verificationCard invalidCard">
      <div className="verificationHeader">
        <div className="verificationIcon errorIcon">
          <XCircle />
        </div>

        <div>
          <p className="eyebrow">Documento registrado con estado especial</p>
          <h3>Este documento no se encuentra válido ni vigente.</h3>
        </div>
      </div>

      <div className="verificationGrid">
        <ValidationRow label="Código" value={certificate.code} />
        <ValidationRow label="Estado" value={statusLabel} danger />
        <ValidationRow label="Emitido por" value={formatIssuer(certificate.issuer)} />
        <ValidationRow label="Matrícula" value={certificate.licenseNumber || "-"} />
        <ValidationRow label="Verificado por" value={certificate.verifiedBy} />
        <ValidationRow label="Fecha y hora de validación" value={certificate.validatedAt} />
      </div>

      <p className="invalidMessage">
        {isReplaced ? "Este documento fue reemplazado. Solicitá la nueva versión al profesional emisor." : "El documento está registrado, pero no debe aceptarse como válido."}
      </p>

      <div className="privacyNotice">
        La validación pública identifica al profesional emisor y su matrícula,
        sin mostrar datos del paciente, diagnóstico ni contenido clínico.
      </div>

      <div className="verificationActions">
        {certificate.documentUrl && (
          <a className="btn secondary" href={`/d/${certificate.code}`} target="_blank" rel="noreferrer">
            <ExternalLink size={18} />
            Ver estado del documento
          </a>
        )}

        <button type="button" className="btn secondary" onClick={onReset}>
          <RotateCcw size={18} />
          Validar otro documento
        </button>
      </div>
    </article>
  );
}

function InvalidDocumentCard({ validation, onReset }) {
  return (
    <article className="verificationCard invalidCard">
      <div className="verificationHeader">
        <div className="verificationIcon errorIcon">
          <XCircle />
        </div>

        <div>
          <p className="eyebrow">Documento no validado</p>
          <h3>No fue posible validar el documento.</h3>
        </div>
      </div>

      <div className="verificationGrid">
        <ValidationRow label="Código ingresado" value={validation.code} />
        <ValidationRow label="Estado" value="NO VALIDADO" danger />
        <ValidationRow
          label="Fecha y hora de validación"
          value={validation.validatedAt}
        />
      </div>

      <p className="invalidMessage">{validation.message}</p>

      <div className="verificationActions">
        <button type="button" className="btn secondary" onClick={onReset}>
          <RotateCcw size={18} />
          Validar otro documento
        </button>
      </div>
    </article>
  );
}

function ValidationRow({ label, value, highlight, danger }) {
  return (
    <div className="validationRow">
      <span>{label}</span>
      <strong className={highlight ? "validText" : danger ? "dangerText" : ""}>
        {value}
      </strong>
    </div>
  );
}

function Feature({ icon, title, text }) {
  return (
    <article className="feature">
      {icon}
      <h3>{title}</h3>
      <p>{text}</p>
    </article>
  );
}

function Plan({ name, price, items, planId, onCheckout, featured }) {
  return (
    <article className={`plan ${featured ? "featured" : ""}`}>
      {featured && <div className="popular">Recomendado</div>}

      <h3>{name}</h3>
      <p className="price">{price}</p>

      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <button className="btn primary" onClick={() => onCheckout(planId)}>
        <CreditCard size={18} />
        Contratar
      </button>
    </article>
  );
}

createRoot(document.getElementById("root")).render(
  <AuthProvider>
    <BrowserRouter>
      <Routes>

        {/* Sitio público */}
        <Route path="/" element={<App />} />

        {/* Documento público */}
        <Route path="/d/:code" element={<DocumentPage />} />
        <Route path="/documents/preview/:code" element={<ProtectedRoute><DocumentPage privateView /></ProtectedRoute>} />

        {/* Login */}
        <Route path="/login" element={<Login />} />

         {/* Perfil Profesional */}
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />

        {/* Dashboard */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />

        {/* Pacientes */}
<Route
  path="/patients"
  element={
    <ProtectedRoute>
      <Patients />
    </ProtectedRoute>
  }
/>

<Route
  path="/patients/new"
  element={
    <ProtectedRoute>
      <NewPatient />
    </ProtectedRoute>
  }
/>

<Route
  path="/documents"
  element={
    <ProtectedRoute>
      <Documents />
    </ProtectedRoute>
  }
/>

<Route
  path="/documents/:id"
  element={
    <ProtectedRoute>
      <Document />
    </ProtectedRoute>
  }
/>

<Route
  path="/documents/:id/edit"
  element={
    <ProtectedRoute>
      <EditDocument />
    </ProtectedRoute>
  }
/>

<Route
  path="/patients/:id"
  element={
    <ProtectedRoute>
      <Patient />
    </ProtectedRoute>
  }
/>


<Route
  path="/documents/:originalId/replace"
  element={<ProtectedRoute><NewDocument /></ProtectedRoute>}
/>

<Route
  path="/documents/new/:patientId"
  element={
    <ProtectedRoute>
      <NewDocument />
    </ProtectedRoute>
  }
/>

      </Routes>
    </BrowserRouter>
  </AuthProvider>
);
