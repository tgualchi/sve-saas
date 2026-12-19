import React, { useEffect, useId, useState } from "react";

const api = import.meta.env.VITE_API_URL || "http://localhost:4000";

export default function DocumentAccess({ code, token, onIssue }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(null);
  const [grants, setGrants] = useState([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `${api}/api/documents/private/${encodeURIComponent(code)}/access`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  async function refresh(signal) {
    const response = await fetch(url, { headers, signal, cache: "no-store" });
    if (!response.ok) throw Error("No se pudieron consultar las autorizaciones.");
    const result = await response.json();
    if (!signal?.aborted) setGrants(result.grants || []);
  }

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    refresh(controller.signal).catch((error) => {
      if (!controller.signal.aborted) setMessage(error.message);
    });
    return () => controller.abort();
  }, [url, token, open]);

  async function change(method, id) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, { method, headers, body: JSON.stringify(id ? {id} : {}) });
      if (!response.ok) throw Error("No se pudo guardar el cambio.");
      if (method === "POST") {
        const access = await response.json();
        setCurrent(access);
        onIssue(access);
      } else if (current?.id === id) {
        setCurrent(null);
        onIssue(null);
      }
      setMessage(method === "POST" ? "Código generado. Usá «Imprimir o guardar como PDF» en la ficha." : "Código revocado.");
      await refresh();
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  return <>
    <button
      type="button"
      className="sveDocButton primary"
      aria-expanded={open}
      aria-controls={panelId}
      onClick={() => setOpen(value => !value)}
    >
      Preparar copia para el destinatario
    </button>
    <section id={panelId} className="sveDocCard sveDocAccessPanel" aria-label="Copia para el destinatario" hidden={!open}>
      <p>El código se imprime en la copia, dura 30 días y se puede revocar. Quien tenga una copia puede abrir la ficha hasta que venza. No se envía nada al generarlo.</p>
      <button type="button" className="sveDocButton" onClick={() => change("POST")} disabled={busy}>Generar código de 30 días</button>
      {current && <button type="button" className="sveDocButton" disabled={busy} onClick={() => {setCurrent(null); onIssue(null);}}>Volver a la copia con código público</button>}
      <p role="status">{message}</p>
      <ul>{grants.map(item => <li key={item.id}>Vence {new Date(item.expires_at).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})}{" "}<button type="button" className="sveDocButton" disabled={busy} onClick={() => change("DELETE", item.id)}>Revocar código</button></li>)}</ul>
    </section>
  </>;
}
