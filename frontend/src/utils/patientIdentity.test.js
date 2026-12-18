import { test } from "node:test";
import assert from "node:assert/strict";
import { localDateString, ageFromBirthDate, patientIdentityPayload, patientContactChanges } from "./patientIdentity.js";

test("edad sin desplazar la fecha local, cumpleaños, bisiesto y fechas inválidas", () => {
  assert.equal(localDateString(new Date("2026-12-19T00:30:00Z")), "2026-12-18");
  assert.equal(ageFromBirthDate("2000-12-18", "2026-12-18"), 26);
  assert.equal(ageFromBirthDate("2000-12-19", "2026-12-18"), 25);
  assert.equal(ageFromBirthDate("2026-12-18", "2026-12-18"), 0);
  assert.equal(ageFromBirthDate("2001-02-29", "2026-12-18"), null);
  assert.equal(ageFromBirthDate("2027-01-01", "2026-12-18"), null);
});

test("corregir identidad conserva ceros, normaliza separadores y valida los cambios", () => {
  const original = { dni: "123" }; // ficha anterior: no se fuerza el cambio del DNI si no se tocó
  const today = "2026-12-18";
  assert.deepEqual(patientIdentityPayload({ full_name: " Persona de prueba ", dni: "01.234.567", birth_date: "1990-05-01" }, original, today),
    { full_name: "Persona de prueba", dni: "01234567", birth_date: "1990-05-01" });
  assert.equal(patientIdentityPayload({ full_name: "Persona de prueba", dni: "123", birth_date: "" }, original, today).dni, "123");
  assert.throws(() => patientIdentityPayload({ full_name: "Persona de prueba", dni: "ABC", birth_date: "" }, original, today), /DNI/);
});

test("contacto modifica solo lo editado y permite limpiar datos opcionales", () => {
  assert.deepEqual(patientContactChanges({ phone: "  ", email: "Dato antiguo" },{phone: "+54 000",email: "Dato antiguo"}),{phone:null});
  assert.deepEqual(patientContactChanges({ phone: "+54 000 111", email: " prueba@example.invalid " },{phone:null,email:null}),{phone:"+54 000 111",email:"prueba@example.invalid"});
  assert.throws(() => patientContactChanges({phone:"",email:"sin arroba"},{}),/correo/);
  assert.deepEqual(patientContactChanges({phone:"",email:""},{}),{});
});
