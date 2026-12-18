import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../services/supabase";
import { ageFromBirthDate } from "../../utils/patientIdentity";
import { generatePublicCode } from "../../utils/generatePublicCode";

export default function NewDocument() {
  const { patientId, originalId } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [originalCode, setOriginalCode] = useState(null);

  const [patient, setPatient] = useState(null);

  const [form, setForm] = useState({
    document_type: "Certificado Médico",
    diagnosis: "",
    treatment: "",
    observations: "",
    license_from: "",
    license_to: ""
  });

  useEffect(() => {
    let current = true;
    async function loadPatient() {
      setLoading(true);
      setOriginalCode(null);
      let id = patientId;
      if (originalId) {
        const { data: original, error } = await supabase.from("documents")
          .select("patient_id,public_code,status,voided_at,document_type,diagnosis,treatment,observations,license_from,license_to")
          .eq("id", originalId).maybeSingle();
        if (!current) return;
        if (error || !original || original.voided_at ||
            !["valid", "validado", "válido", "valido", "active", "activo"].includes(String(original.status).trim().toLowerCase())) {
          alert("El documento no está disponible para reemplazar.");
          navigate("/documents", { replace: true });
          return;
        }
        id = original.patient_id;
        setOriginalCode(original.public_code);
        setForm((prev) => ({
          document_type: original.document_type || prev.document_type,
          diagnosis: original.diagnosis || "", treatment: original.treatment || "",
          observations: original.observations || "",
          license_from: original.license_from || "", license_to: original.license_to || ""
        }));
      }
      const { data, error } = await supabase
        .from("patients")
        .select("*")
        .eq("id", id)
        .single();

      if (!current) return;
      if (error) {
        alert("Paciente no encontrado.");
        navigate("/patients");
        return;
      }

      setPatient(data);
      setLoading(false);
    }
    loadPatient();
    return () => { current = false; };
  }, [patientId, originalId, navigate]);

  function handleChange(e) {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();

    if (submitting.current) return;
    if (form.license_from && form.license_to && form.license_to < form.license_from) {
      alert("La fecha de fin de licencia debe ser igual o posterior a la de inicio.");
      return;
    }
    if (originalId && !window.confirm("¿Emitir el reemplazo? Se generará un QR nuevo. El QR anterior dejará de ser válido.")) return;
    submitting.current = true;
    setSaving(true);

    try {
      if (originalId) {
        const { data, error } = await supabase.rpc("sve_replace_document", {
          original_id: originalId, replacement_code: generatePublicCode(),
          new_type: form.document_type, new_diagnosis: form.diagnosis, new_treatment: form.treatment,
          new_observations: form.observations, new_license_from: form.license_from || null, new_license_to: form.license_to || null
        });
        if (error || !data) {
          alert("No se pudo confirmar el reemplazo. Revisá el listado antes de volver a intentarlo.");
          return;
        }
        navigate(`/documents/preview/${data}`, { replace: true });
        return;
      }

      const {
        data: { user }
      } = await supabase.auth.getUser();

      if (!user) { alert("Iniciá sesión para emitir un documento."); return; }

      const {
        data: professional,
        error: professionalError
      } = await supabase
        .from("professionals")
        .select("id")
        .eq("auth_user_id", user.id)
        .single();

      if (professionalError || !professional) {
        alert("No se encontró el profesional.");
        setSaving(false);
        return;
      }

      const publicCode = generatePublicCode();

      const { error } = await supabase
        .from("documents")
        .insert({
          professional_id: professional.id,
          patient_id: patient.id,
          public_code: publicCode,
          document_type: form.document_type,
          diagnosis: form.diagnosis,
          treatment: form.treatment,
          observations: form.observations,
          license_from: form.license_from || null,
          license_to: form.license_to || null
        });

      if (error) {
        alert(error.message);
        setSaving(false);
        return;
      }

      navigate(`/documents/preview/${publicCode}`);

    } catch (err) {

      alert(originalId ? "No se pudo confirmar el reemplazo. Revisá el listado antes de volver a intentarlo." : "Error al emitir el documento.");
    } finally {
      submitting.current = false;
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

  return (
    <div
      style={{
        maxWidth: "900px",
        margin: "40px auto",
        fontFamily: "Arial"
      }}
    >
      <button
        onClick={() => navigate(-1)}
        style={{
          marginBottom: 25
        }}
      >
        ← Volver
      </button>

      <div
        style={{
          background: "#fff",
          borderRadius: 12,
          padding: 30,
          boxShadow: "0 3px 12px rgba(0,0,0,.08)"
        }}
      >
        <h1>{originalId ? "Corregir y reemplazar" : "Nuevo Documento"}</h1>
        {originalId && <p>Original: {originalCode}. Solo al emitir se invalida su QR. El reemplazo toma el nombre, DNI y nacimiento actuales de la ficha.</p>}

        <hr />

        <h2>Paciente</h2>

        <p>

          <strong>{patient.full_name}</strong>

          <br />

          DNI: {patient.dni}

          <br />

          Edad: {ageFromBirthDate(patient.birth_date) ?? "-"} años

        </p>

      </div>

      <form
        onSubmit={handleSubmit}
        style={{
          marginTop: 25,
          background: "#fff",
          borderRadius: 12,
          padding: 30,
          boxShadow: "0 3px 12px rgba(0,0,0,.08)"
        }}
      >        <FieldSelect
          label="Tipo de documento"
          name="document_type"
          value={form.document_type}
          onChange={handleChange}
          options={[
            "Certificado Médico",
            "Informe",
            "Constancia",
            "Psicodiagnóstico"
          ]}
        />

        <FieldArea
          label="Diagnóstico"
          name="diagnosis"
          value={form.diagnosis}
          onChange={handleChange}
        />

        <FieldArea
          label="Tratamiento"
          name="treatment"
          value={form.treatment}
          onChange={handleChange}
        />

        <FieldArea
          label="Indicaciones del profesional"
          name="observations"
          value={form.observations}
          onChange={handleChange}
        />

        <div
          style={{
            display: "flex",
            gap: 20
          }}
        >
          <Field
            label="Licencia desde"
            type="date"
            name="license_from"
            value={form.license_from}
            onChange={handleChange}
          />

          <Field
            label="Licencia hasta"
            type="date"
            name="license_to"
            value={form.license_to}
            onChange={handleChange}
          />
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: 30
          }}
        >
          <button
            type="button"
            onClick={() => navigate(-1)}
            style={{
              padding: "12px 22px",
              borderRadius: 8,
              border: "1px solid #d1d5db",
              background: "#fff",
              cursor: "pointer"
            }}
          >
            Cancelar
          </button>

          <button
            type="submit"
            disabled={saving}
            style={{
              padding: "12px 22px",
              borderRadius: 8,
              border: 0,
              background: "#2563eb",
              color: "#fff",
              cursor: "pointer",
              fontWeight: "bold"
            }}
          >
            {saving
              ? "Emitiendo..."
              : originalId ? "Emitir reemplazo" : "Emitir Documento"}
          </button>
        </div>

      </form>

    </div>
  );
}

function Field({
  label,
  name,
  value,
  onChange,
  type = "text"
}) {
  return (
    <div
      style={{
        flex: 1,
        marginBottom: 20
      }}
    >
      <label
        style={{
          display: "block",
          marginBottom: 8,
          fontWeight: "bold"
        }}
      >
        {label}
      </label>

      <input
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        style={{
          width: "100%",
          padding: 12,
          borderRadius: 8,
          border: "1px solid #ccc",
          boxSizing: "border-box"
        }}
      />
    </div>
  );
}

function FieldArea({
  label,
  name,
  value,
  onChange
}) {
  return (
    <div
      style={{
        marginBottom: 20
      }}
    >
      <label
        style={{
          display: "block",
          marginBottom: 8,
          fontWeight: "bold"
        }}
      >
        {label}
      </label>

      <textarea
        rows={5}
        name={name}
        value={value}
        onChange={onChange}
        style={{
          width: "100%",
          padding: 12,
          borderRadius: 8,
          border: "1px solid #ccc",
          resize: "vertical",
          boxSizing: "border-box"
        }}
      />
    </div>
  );
}function FieldSelect({
  label,
  name,
  value,
  onChange,
  options
}) {
  return (
    <div
      style={{
        marginBottom: 20
      }}
    >
      <label
        style={{
          display: "block",
          marginBottom: 8,
          fontWeight: "bold"
        }}
      >
        {label}
      </label>

      <select
        name={name}
        value={value}
        onChange={onChange}
        style={{
          width: "100%",
          padding: 12,
          borderRadius: 8,
          border: "1px solid #ccc",
          boxSizing: "border-box"
        }}
      >
        {options.map((option) => (
          <option
            key={option}
            value={option}
          >
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}
