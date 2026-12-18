import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../services/supabase";
import { useAuth } from "../../contexts/AuthContext";
import "./Documents.css";

export default function Documents() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showAnnulled, setShowAnnulled] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null);

  const canReplace = (d) => Object.hasOwn(d, "replaced_by_code") && !d.voided_at && ["valid", "validado", "válido", "valido", "activo", "active"].includes(String(d.status || "").trim().toLowerCase());

  async function annulDocument(document) {
    if (busyId || !document.id || !document.professional_id || document.voided_at) return;
    if (!window.confirm("¿Anular este documento? Su código dejará de ser válido y quedará un registro. Esta acción no se puede deshacer.")) return;
    setBusyId(document.id);
    setNotice(null);
    try {
      const { data, error } = await supabase.from("documents")
        .update({ voided_at: new Date().toISOString() })
        .eq("id", document.id).eq("professional_id", document.professional_id)
        .is("voided_at", null).select("id,voided_at").maybeSingle();
      if (error || !data?.voided_at) {
        setNotice({ error: true, text: "No se pudo confirmar la anulación. Recargá el listado para comprobar el estado." });
        return;
      }
      setDocuments((current) => current.map((row) => row.id === data.id ? { ...row, voided_at: data.voided_at } : row));
      setNotice({ text: "Documento anulado. Podés consultarlo en «Mostrar anulados y reemplazados»." });
    } catch {
      setNotice({ error: true, text: "No se pudo confirmar la anulación. Recargá el listado para comprobar el estado." });
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    if (user) {
      loadDocuments();
    }
  }, [user]);

  async function loadDocuments() {
    try {
      setLoading(true);

      const { data: professional, error: professionalError } = await supabase
        .from("professionals")
        .select("id")
        .eq("auth_user_id", user.id)
        .single();

      if (professionalError || !professional) {
        alert("No se encontró el perfil profesional.");
        return;
      }

      const { data, error } = await supabase
        .from("documents")
        .select(`
          *,
          patients (
            full_name,
            dni
          )
        `)
        .eq("professional_id", professional.id)
        .order("issued_at", { ascending: false });

      if (error) {
        alert(error.message);
        return;
      }

      setDocuments(data || []);
    } catch (error) {
      console.error(error);
      alert("No se pudieron cargar los documentos.");
    } finally {
      setLoading(false);
    }
  }

  const filteredDocuments = useMemo(() => {
    const rows = showAnnulled ? documents : documents.filter((document) => !document.voided_at);
    if (!search.trim()) return rows;

    const text = search.trim().toLowerCase();

    return rows.filter((document) => {
      const publicCode = document.public_code?.toLowerCase() || "";
      const documentType = document.document_type?.toLowerCase() || "";
      const status = document.voided_at ? (document.replaced_by_code ? "reemplazado" : "anulado") : document.status?.toLowerCase() || "";
      const patientName = (document.patient_identity_snapshot || document.patients)?.full_name?.toLowerCase() || "";
      const patientDni = String((document.patient_identity_snapshot || document.patients)?.dni ?? "");

      return (
        publicCode.includes(text) ||
        documentType.includes(text) ||
        status.includes(text) ||
        patientName.includes(text) ||
        patientDni.includes(search.trim())
      );
    });
  }, [documents, search, showAnnulled]);

  function formatDate(date) {
    if (!date) return "-";

    return new Date(date).toLocaleDateString("es-AR");
  }

  if (loading) {
    return (
      <div className="documents-loading">
        Cargando documentos...
      </div>
    );
  }

  return (
    <main className="documents-page">
      <div className="documents-header">

  <div>

    <span
      style={{
        color: "#2563eb",
        fontWeight: 700,
        textTransform: "uppercase",
        letterSpacing: "1px",
        fontSize: "13px"
      }}
    >
      Gestión documental
    </span>

    <h1>Documentos</h1>

    <p>
      Administre todos los certificados e informes emitidos.
      <br />
      <strong>
        {documents.length} documento
        {documents.length !== 1 ? "s" : ""} registrado
        {documents.length !== 1 ? "s" : ""}
      </strong>
    </p>

  </div>

  <button
    type="button"
    className="documents-back-button"
    onClick={() => navigate("/dashboard")}
  >
    ← Dashboard
  </button>

</div>

      <div className="documents-search-wrapper">
        <input
          type="text"
          className="documents-search"
          placeholder="Buscar por código, paciente, DNI, tipo o estado..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <label style={{ display: "inline-flex", gap: 8, margin: "8px 0 18px" }}>
        <input type="checkbox" checked={showAnnulled} onChange={(event) => setShowAnnulled(event.target.checked)} />
        Mostrar anulados y reemplazados
      </label>
      {notice && <p role={notice.error ? "alert" : "status"}>{notice.text}</p>}

      {filteredDocuments.length === 0 ? (
        <div className="documents-empty">
          {documents.length === 0
            ? "No hay documentos emitidos."
            : "No se encontraron documentos con esa búsqueda."}
        </div>
      ) : (
        <div className="documents-table-wrapper">
          <table className="documents-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Paciente</th>
                <th>DNI</th>
                <th>Tipo</th>
                <th>Fecha</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {filteredDocuments.map((document) => (
                <tr
                  key={document.id}
                  onClick={() => navigate(`/documents/preview/${document.public_code}`)}
                >
                  <td className="documents-code">
                    {document.public_code}
                  </td>

                  <td>
                    {(document.patient_identity_snapshot || document.patients)?.full_name || "-"}
                  </td>

                  <td>
                    {(document.patient_identity_snapshot || document.patients)?.dni || "-"}
                  </td>

                  <td>
                    {document.document_type || "-"}
                  </td>

                  <td>
                    {formatDate(document.issued_at)}
                  </td>

                  <td>
                    <span
                      className={
                        !document.voided_at && document.status === "VALIDO"
                          ? "documents-status documents-status-valid"
                          : "documents-status documents-status-invalid"
                      }
                    >
                      {document.voided_at ? (document.replaced_by_code ? "REEMPLAZADO" : "ANULADO") : document.status || "-"}
                    </span>
                  </td>

                  <td>
                    {!document.voided_at && <button
                      type="button"
                      className="documents-edit-button"
                      onClick={(event) => {
                        event.stopPropagation();
                        navigate(`/documents/${document.id}/edit`);
                      }}
                    >
                      Editar
                    </button>}
                    {canReplace(document) && <button type="button"
                      className="documents-edit-button" style={{ marginLeft: 8 }} disabled={Boolean(busyId)}
                      onClick={(event) => { event.stopPropagation(); navigate(`/documents/${document.id}/replace`); }}>
                      Corregir y reemplazar
                    </button>}
                    {document.replaced_by_code && <button type="button"
                      className="documents-edit-button"
                      onClick={(event) => { event.stopPropagation(); navigate(`/documents/preview/${document.replaced_by_code}`); }}>
                      Ver reemplazo
                    </button>}
                    {!document.voided_at && <button type="button"
                      className="documents-edit-button" style={{ marginLeft: 8 }}
                      disabled={Boolean(busyId)}
                      onClick={(event) => { event.stopPropagation(); annulDocument(document); }}>
                      {busyId === document.id ? "Anulando…" : "Anular"}
                    </button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
