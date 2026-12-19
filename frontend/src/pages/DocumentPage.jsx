import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import DocumentTemplate from "../components/DocumentTemplate";
import { useAuth } from "../contexts/AuthContext";
import Login from "./Login";
import DocumentAccess from "./DocumentAccess";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
const STATUS = {
  valid: "Válido",
  revoked: "Revocado",
  anulado: "Anulado",
  reemplazado: "Reemplazado"
};

export default function DocumentPage({ privateView = false, sharedView = false }) {
  const { code } = useParams();
  const { session, signOut, loading: authLoading } = useAuth();
  const needsSession = privateView || sharedView;
  const token = needsSession ? session?.access_token : null;
  const [result, setResult] = useState({ loading: true });
  const viewKey = privateView ? "private" : sharedView ? "shared" : "public";
  const viewer = needsSession ? session?.user?.id : null;

  useEffect(() => {
    const controller = new AbortController();
    setResult({ loading: true, code, viewKey, viewer });
    if (needsSession && !token) {
      setResult({ error: "Iniciá sesión para ver el documento.", code, viewKey, viewer });
      return () => controller.abort();
    }

    async function loadDocument() {
      try {
        // The public screen only calls the metadata endpoint, including when
        // this frontend is previewed against the currently deployed backend.
        const response = needsSession
          ? await fetch(`${API_URL}/api/documents/${viewKey}/${encodeURIComponent(code)}`, {
              signal: controller.signal, headers: { Authorization: `Bearer ${token}` }
            })
          : await fetch(`${API_URL}/api/validate`, {
              signal: controller.signal, method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ code })
            });
        if (response.ok) {
          const data = await response.json();
          if (!needsSession && !data.found) {
            if (!controller.signal.aborted) setResult({ error: "Documento no encontrado.", code, viewKey, viewer });
            return;
          }
          if (!controller.signal.aborted) setResult({ data, code, viewKey, viewer });
        } else {
          const error = response.status === 404 ? (sharedView ? "Esta cuenta no tiene acceso al certificado o el acceso venció. Consultá al profesional emisor." : "Documento no encontrado.")
            : response.status === 400 ? "Código de verificación inválido."
            : response.status === 401 ? "Iniciá sesión para ver el documento."
            : "No se pudo consultar el registro. Probá nuevamente más tarde.";
          if (!controller.signal.aborted) setResult({ error, code, viewKey, viewer });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({ error: "No se pudo consultar el registro. Probá nuevamente más tarde.", code, viewKey, viewer });
        }
      }
    }
    loadDocument();
    return () => controller.abort();
  }, [code, needsSession, sharedView, token, viewKey, viewer]);

  if (sharedView && authLoading) return <main role="status">Verificando sesión…</main>;
  if (sharedView && !token) return <main><Login embedded /><Link to="/#validar">Volver al validador</Link></main>;

  const { data, error, loading } = result;
  if (loading || result.code !== code || result.viewKey !== viewKey || result.viewer !== viewer) {
    return <main style={{ padding: 32 }} role="status">Consultando el documento…</main>;
  }
  if (error) {
    return <main style={{ padding: 32 }} role="alert"><p>{error}</p>{sharedView && token && <p><button type="button" onClick={signOut}>Ingresar con otra cuenta</button></p>}<Link to="/#validar">Volver al validador</Link></main>;
  }

  if (needsSession) {
    return data?.document ? <>{privateView && !data.legacyCode && data.status === "valid" && <DocumentAccess key={`${viewer}:${code}`} code={code} token={token} /> }<DocumentTemplate documentData={data} /></>
      : <main style={{ padding: 32 }} role="alert">La vista privada no está disponible.</main>;
  }

  return (
    <main style={{ maxWidth: 640, margin: "3rem auto", padding: "0 1.25rem" }}>
      <h1>Verificación de documento</h1>
      <dl>
        <dt>Código</dt><dd>{data.code}</dd>
        <dt>Estado</dt><dd>{STATUS[data.status] || "No válido o estado no confirmado"}</dd>
        <dt>Emisor</dt><dd>{data.issuer || "No informado"}</dd>
        {data.licenseNumber && <><dt>Matrícula</dt><dd>{data.licenseNumber}</dd></>}
      </dl>
      {data.status === "reemplazado" && <p>Este documento ya no es válido. Solicitá la nueva versión al profesional emisor.</p>}
      {data.status === "valid" && <p><Link to={`/d/${encodeURIComponent(code)}/acceso`}>Ver más</Link></p>}
      <p>Esta vista no muestra el contenido del informe ni datos del paciente.</p>
      <Link to="/#validar">Volver al validador</Link>
    </main>
  );
}
