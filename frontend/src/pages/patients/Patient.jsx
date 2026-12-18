import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../services/supabase";
import { useAuth } from "../../contexts/AuthContext";
import { ageFromBirthDate, formatBirthDate, localDateString, patientIdentityPayload, patientContactChanges } from "../../utils/patientIdentity";

function editableData(patient = {}) {
  return {
    full_name: patient.full_name || "",
    dni: String(patient.dni ?? ""),
    birth_date: String(patient.birth_date ?? "").slice(0, 10),
    phone: patient.phone || "",
    email: patient.email || "",
    sex: patient.sex || "",
    health_coverage: patient.health_coverage || "",
    health_plan: patient.health_plan || "",
    credential_number: patient.credential_number || ""
  };
}

export default function Patient() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(editableData);
  const [errorMessage, setErrorMessage] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadPatient() {
      setLoading(true);
      setPatient(null);
      setEditing(false);
      setSaved(false);
      setErrorMessage("");
      try {
        if (!user?.id) return;
        const { data: owner, error: ownerError } = await supabase.from("professionals")
          .select("id").eq("auth_user_id", user.id).single();
        if (ownerError || !owner) throw new Error("Perfil no disponible");
        const { data, error } = await supabase.from("patients")
          .select("id, professional_id, full_name, dni, birth_date, phone, email, sex, health_coverage, health_plan, credential_number")
          .eq("id", id).eq("professional_id", owner.id).single();
        if (error || !data) throw new Error("Ficha no disponible");
        if (!cancelled) {
          setPatient(data);
          setForm(editableData(data));
        }
      } catch {
        if (!cancelled) setErrorMessage("No se pudo abrir la ficha del paciente.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadPatient();
    return () => { cancelled = true; };
  }, [id, user?.id]);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function savePatient(event) {
    event.preventDefault();
    if (!patient || saving || !user?.id) return;
    setErrorMessage("");
    setSaved(false);
    let editedFields;
    try {
      editedFields = { ...patientIdentityPayload(form, patient), ...patientContactChanges(form, patient) };
    } catch (error) {
      setErrorMessage(error.message);
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.from("patients")
        .update({
          ...editedFields,
          sex: form.sex || null,
          health_coverage: form.health_coverage.trim() || null,
          health_plan: form.health_plan.trim() || null,
          credential_number: form.credential_number.trim() || null
        })
        .eq("id", id).eq("professional_id", patient.professional_id)
        .select("id, professional_id, full_name, dni, birth_date, phone, email, sex, health_coverage, health_plan, credential_number")
        .single();
      if (error || !data) {
        setErrorMessage(error?.code === "23505"
          ? "Ya existe un registro con ese DNI."
          : "No se pudieron guardar los cambios. La ficha no se actualizó.");
        return;
      }
      setPatient(data);
      setForm(editableData(data));
      setEditing(false);
      setSaved(true);
    } catch {
      setErrorMessage("No se pudo confirmar el guardado. Revisá la ficha antes de volver a intentar.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div
        style={{
          padding: 60,
          textAlign: "center",
          fontFamily: "Arial"
        }}
      >
        Cargando paciente...
      </div>
    );
  }

  if (!patient) {
    return <main style={{ padding: 28 }}><p role="alert">{errorMessage}</p><button onClick={() => navigate("/patients")}>Volver a pacientes</button></main>;
  }
  const currentAge = ageFromBirthDate(patient.birth_date);
  const editedAge = ageFromBirthDate(form.birth_date);

  return (
    <div
      style={{
        maxWidth: "900px",
        margin: "40px auto",
        fontFamily: "Arial"
      }}
    >
      <button
        onClick={() => navigate("/patients")}
        style={{
          marginBottom: 25,
          padding: "10px 18px",
          cursor: "pointer"
        }}
      >
        ← Volver
      </button>

      <div
        style={{
          background: "#fff",
          borderRadius: "12px",
          padding: "30px",
          boxShadow: "0 3px 12px rgba(0,0,0,.08)"
        }}
      >
        <h1 style={{ marginTop: 0 }}>
          {patient.full_name}
        </h1>

        {!editing && <button onClick={() => { setForm(editableData(patient)); setSaved(false); setErrorMessage(""); setEditing(true); }} style={{ marginTop: 24, padding: "11px 18px", background: "#087f8c", color: "#fff", border: 0, borderRadius: 6, cursor: "pointer", fontWeight: "bold" }}>
            Editar datos del paciente
          </button>}

        <hr />

        {!editing && <>
        <Info
          title="DNI"
          value={patient.dni}
        />

        <Info
          title="Fecha de nacimiento"
          value={formatBirthDate(patient.birth_date)}
        />

        <Info
          title="Edad"
          value={currentAge === null ? "–" : `${currentAge} años`}
        />

        <Info
          title="Teléfono"
          value={patient.phone || "-"}
        />

        <Info
          title="Email"
          value={patient.email || "-"}
        />

        <Info title="Sexo" value={patient.sex || "-"} />
        <Info title="Cobertura" value={patient.health_coverage || "-"} />
        <Info title="Plan" value={patient.health_plan || "-"} />
        <Info title="N° de credencial" value={patient.credential_number || "-"} />
        </>}

        {errorMessage && <p role="alert">{errorMessage}</p>}
        {saved && <p role="status">Cambios guardados en la ficha del paciente.</p>}
        {editing && (
          <form onSubmit={savePatient} style={{ marginTop: 25, paddingTop: 22, borderTop: "1px solid #e5e7eb" }}>
            <EditField label="Nombre y apellido" name="full_name" autoComplete="off" required value={form.full_name} onChange={handleChange} />
            <EditField label="DNI" name="dni" inputMode="numeric" autoComplete="off" value={form.dni} onChange={handleChange} />
            <EditField label="Fecha de nacimiento" name="birth_date" type="date" max={localDateString()} value={form.birth_date} onChange={handleChange} />
            <p aria-live="polite">Edad calculada: {editedAge === null ? "–" : `${editedAge} años`}</p>
            <p>Los datos nuevos se usan en próximas emisiones. No reemplazan la identidad guardada en documentos ya emitidos.</p>
            <EditField label="Teléfono" name="phone" type="tel" autoComplete="off" value={form.phone} onChange={handleChange} />
            <EditField label="Correo electrónico" name="email" inputMode="email" autoComplete="off" value={form.email} onChange={handleChange} />
            <EditSelect label="Sexo" name="sex" value={form.sex} onChange={handleChange} />
            <EditField label="Cobertura de salud" name="health_coverage" value={form.health_coverage} onChange={handleChange} />
            <EditField label="Plan" name="health_plan" value={form.health_plan} onChange={handleChange} />
            <EditField label="Número de credencial" name="credential_number" value={form.credential_number} onChange={handleChange} />
            <div style={{ display: "flex", gap: 12, marginTop: 18 }}>
              <button type="submit" disabled={saving} style={{ padding: "11px 18px", background: "#087f8c", color: "#fff", border: 0, borderRadius: 6, fontWeight: "bold", cursor: "pointer" }}>{saving ? "Guardando..." : "Guardar"}</button>
              <button type="button" onClick={() => { setForm(editableData(patient)); setErrorMessage(""); setEditing(false); }} disabled={saving} style={{ padding: "11px 18px", background: "#fff", border: "1px solid #cbd5e1", borderRadius: 6, cursor: "pointer" }}>Cancelar</button>
            </div>
          </form>
        )}

      </div>

      <div
        style={{
          marginTop: 30,
          background: "#fff",
          borderRadius: "12px",
          padding: "30px",
          boxShadow: "0 3px 12px rgba(0,0,0,.08)"
        }}
      >
        <h2>Documentos</h2>

        <p style={{ color: "#6b7280" }}>
          Podés consultar los informes y certificados emitidos en el listado de documentos.
        </p>

        <button
          onClick={() => navigate(`/documents/new/${patient.id}`)}
          style={{
            marginTop: 20,
            padding: "12px 20px",
            background: "#2563eb",
            color: "#fff",
            border: 0,
            borderRadius: "8px",
            cursor: "pointer",
            fontWeight: "bold"
          }}
        >
          + Nuevo Documento
        </button>
      </div>
    </div>
  );
}

function Info({ title, value }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: "14px 0",
        borderBottom: "1px solid #ececec"
      }}
    >
      <strong>{title}</strong>

      <span>{value}</span>
    </div>
  );
}

function EditField({ label, ...props }) {
  return <label style={{ display: "block", marginBottom: 15 }}><strong style={{ display: "block", marginBottom: 7 }}>{label}</strong><input {...props} style={{ width: "100%", padding: 11, border: "1px solid #cbd5e1", borderRadius: 6, boxSizing: "border-box" }} /></label>;
}

function EditSelect(props) {
  const { label, ...selectProps } = props;
  return <label style={{ display: "block", marginBottom: 15 }}><strong style={{ display: "block", marginBottom: 7 }}>{label}</strong><select {...selectProps} style={{ width: "100%", padding: 11, border: "1px solid #cbd5e1", borderRadius: 6, background: "#fff" }}><option value="">Seleccionar</option><option>Femenino</option><option>Masculino</option><option>No binario</option><option>Prefiere no informar</option></select></label>;
}
