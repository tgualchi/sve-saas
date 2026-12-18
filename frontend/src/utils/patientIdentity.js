export function localDateString(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(now);
  const date = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${date.year}-${date.month}-${date.day}`;
}

export function ageFromBirthDate(value, today = localDateString()) {
  const date = String(value || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date.slice(0, 4) === "0000") return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  return Number(today.slice(0, 4)) - Number(date.slice(0, 4)) - (today.slice(5) < date.slice(5) ? 1 : 0);
}

export function formatBirthDate(value) {
  const date = String(value || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "–";
  return date.split("-").reverse().join("/");
}

export function patientIdentityPayload(form, original, today = localDateString()) {
  const full_name = form.full_name.trim();
  const currentDni = String(original.dni ?? "");
  const typedDni = form.dni.trim();
  const dni = typedDni === currentDni ? currentDni : typedDni.replace(/[.\s]/g, "");
  const birth_date = form.birth_date || null;

  if (!full_name) throw new Error("Ingresá el nombre y apellido.");
  if (typedDni !== currentDni && !/^\d{7,8}$/.test(dni)) {
    throw new Error("El DNI debe tener 7 u 8 dígitos.");
  }
  if (birth_date && ageFromBirthDate(birth_date, today) === null) {
    throw new Error("Ingresá una fecha de nacimiento válida y no futura.");
  }
  return { full_name, dni: dni || null, birth_date };
}

export function patientContactChanges(form, original) {
  const phone = form.phone.trim();
  const email = form.email.trim();
  const changed = {};
  if (phone !== String(original.phone ?? "").trim()) changed.phone = phone || null;
  if (email !== String(original.email ?? "").trim()) {
    if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error("Ingresá un correo electrónico válido.");
    changed.email = email || null;
  }
  return changed;
}
