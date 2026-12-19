import React, { useEffect, useState } from "react";

const api = import.meta.env.VITE_API_URL || "http://localhost:4000";

export default function DocumentAccess({ code, token }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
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

  async function change(method, address) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, { method, headers, body: JSON.stringify({ email: address }) });
      if (!response.ok) throw Error("No se pudo guardar el cambio.");
      if (method === "POST") setEmail("");
      setMessage(method === "POST" ? "Acceso autorizado por 7 días." : "Acceso retirado.");
      await refresh();
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  return <section className="sveDocumentAccess" style={{ padding: "1rem max(1rem, 5vw)" }}>
    <style>{`@media print { .sveDocumentAccess { display: none !important; } }`}</style>
    <details open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Autorizar acceso a «Ver más»</summary>
      <p>Usá el correo verificado con el que el paciente o destinatario ingresa a SVE. El acceso es para este certificado, dura 7 días y se puede retirar. No se envía ningún mensaje al guardar.</p>
      <form onSubmit={e => { e.preventDefault(); if (!busy) change("POST", email); }}>
        <label>Correo autorizado <input type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={254} required /></label>
        <button type="submit" disabled={busy}>Autorizar por 7 días</button>
      </form>
      <p role="status">{message}</p>
      <ul>{grants.map(item => <li key={item.recipient_email}>{item.recipient_email}{" "}<button type="button" disabled={busy} onClick={() => change("DELETE", item.recipient_email)}>Retirar acceso</button></li>)}</ul>
    </details>
  </section>;
}
