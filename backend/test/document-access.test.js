import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

const publicCode = "T3ST-ABCD-2345-ZYXW";
const revokedCode = "T3ST-REVK-2345-ZYXW";
const replacedCode = "T3ST-REPL-2345-ZYXW";
const voidedCode = "T3ST-VOID-2345-ZYXW";
const brokenCode = "T3ST-FAIL-2345-ZYXW";
const missingCode = "T3ST-NONE-2345-ZYXW";
const otherPatientsCode = "T3ST-LINK-2345-ZYXW";
const legacyCode = "CERT-2099-123";
const future = "2099-01-01";
const prof = { id: "prof-1", auth_user_id: "user-1", full_name: "Profesional ficticio", license_number: "TEST-1", phone: "SYNTHETIC-PHONE", cuil: "PRIVATE-CUIL", professional_code: "PRIVATE-CODE", email: "private@example.invalid" };
const second = { id: "prof-2", auth_user_id: "user-2", full_name: "Otra profesional ficticia" };
const patients = [
  { id: "patient-1", professional_id: "prof-1", full_name: "Paciente ficticio", dni: "FICTICIO" },
  { id: "patient-2", professional_id: "prof-2", full_name: "No corresponde", dni: "NO COMPARTIR" }
];
const docs = [publicCode, revokedCode, otherPatientsCode, voidedCode, replacedCode].map((code) => ({
  id: `doc-${code}`,
  public_code: code,
  status: code === revokedCode ? "revocado" : "valido",
  issued_at: future,
  professional_id: prof.id,
  patient_id: code === otherPatientsCode ? "patient-2" : "patient-1",
  patient_identity_snapshot: { full_name: "Identidad ficticia emitida", dni: "FICTICIO EMITIDO", birth_date: "2000-01-02" },
  voided_at: [voidedCode, replacedCode].includes(code) ? future : null,
  replaced_by_code: code === replacedCode ? publicCode : null,
  diagnosis: "dato clínico simulado",
  treatment: "Medicación ficticia", license_to: "2099-01-31",
  document_url: "https://example.invalid/original-privado.pdf"
}));
const legacy = { code: legacyCode, public_code: null, status: "valid", issued_at: future, issuer: "Emisor ficticio", professional_id: prof.id, holder_name: "Titular ficticio" };
const ownHeader = { Authorization: "Bearer test-owner" };
const wrongHeader = { Authorization: "Bearer test-other" };

test("public validation, protected preview and revocable printed codes with synthetic records", async (t) => {
  const hash = code => createHash("sha256").update(code).digest("hex");
  const printed = Array.from({length:6}, (_,i)=> "SVE-" + (i+1).toString(16).padStart(4,"0") + "-0000".repeat(7));
  const grants = [publicCode,publicCode,publicCode,replacedCode,voidedCode,otherPatientsCode].map((code,i)=>({
    document_id:`doc-${code}`,code_hash:hash(printed[i]),expires_at:i===1?"2000-01-01":future,revoked_at:i===2?"2000-01-01":null
  }));
  const mock = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const json = (body, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };

    if (url.pathname === "/auth/v1/user") {
      if (req.headers.authorization === "Bearer test-owner") return json({ id: "user-1" });
      if (req.headers.authorization === "Bearer test-other") return json({ id: "user-2" });
      if (req.headers.authorization === "Bearer test-reader") return json({ id: "reader-1", email: "READER@example.invalid", email_confirmed_at: "2026-12-01" });
      if (req.headers.authorization === "Bearer test-unverified") return json({ id: "reader-2", email: "reader@example.invalid" });
      if (req.headers.authorization === "Bearer test-stranger") return json({ id: "reader-3", email: "stranger@example.invalid", email_confirmed_at: "2026-12-01" });
      if (req.headers.authorization === "Bearer test-expired") return json({ id: "reader-4", email: "expired@example.invalid", email_confirmed_at: "2026-12-01" });
      return json({ message: "Invalid credentials" }, 401);
    }

    const table = url.pathname.split("/").at(-1);
    if (url.searchParams.get("public_code") === `eq.${brokenCode}`) {
      return json({ message: "synthetic provider error should not be returned", code: "XX000" }, 500);
    }

    if (table === "document_access_codes" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const row = {...JSON.parse(body), id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", revoked_at: null};
      grants.push(row);
      return json({id:row.id},201);
    }
    if (table === "document_access_codes" && req.method === "PATCH") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const row = grants.find(x => `eq.${x.id}` === url.searchParams.get("id") && `eq.${x.document_id}` === url.searchParams.get("document_id"));
      if (row) Object.assign(row,JSON.parse(body));
      res.writeHead(204);
      return res.end();
    }
    const fixture = { documents: docs, certificates: [legacy], professionals: [prof, second], patients, document_access_codes: grants }[table] || [];
    const filter = [...url.searchParams].filter(([, value]) => /^(eq|gt|is)\./.test(value));
    const rows = fixture.filter(row => filter.every(([key, value]) => value.startsWith("eq.")
      ? String(row[key]) === value.slice(3) : value === "is.null" ? row[key] === null : String(row[key]) > value.slice(3)));
    const selected = url.searchParams.get("select");
    // PostgREST rejects a projection of a column absent from the modern table,
    // even when private previews using select("*") work.
    if (table === "documents" && selected?.split(",").includes("document_body")) {
      return json({code:"42703",message:"column documents.document_body does not exist"}, 400);
    }
    return json(selected === "*" ? rows : rows.map((row) =>
      Object.fromEntries((selected || "").split(",").filter((field) => field in row).map((field) => [field, row[field]]))));
  });

  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  t.after(() => mock.close());

  const reserve = createServer();
  reserve.listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const { port } = reserve.address();
  await new Promise(resolve => reserve.close(resolve));

  const api = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("../", import.meta.url),
    env: { ...process.env, PORT: String(port), SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`, SUPABASE_SERVICE_ROLE_KEY: "mock-service-key", MERCADOPAGO_ACCESS_TOKEN: "" },
    stdio: ["ignore", "ignore", "ignore"]
  });
  t.after(() => api.kill());
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 40 && !ready; attempt++) {
    ready = await fetch(`${base}/health`).then(r => r.ok).catch(() => false);
    if (!ready) await delay(100);
  }
  assert.equal(ready, true, "API must start");

  async function call(path, options = {}) {
    const response = await fetch(base + path, options);
    return { status: response.status, body: await response.json(), headers: response.headers };
  }
  const view = (code) => call("/api/documents/public/" + code);
  const privateView = (code, headers) => call("/api/documents/private/" + code, { headers });

  const origin = "https://sve.informespsicologicos.com";
  const crossOrigin = await call("/api/validate", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ code: publicCode })
  });
  assert.equal(crossOrigin.headers.get("access-control-allow-origin"), origin);
  assert.equal(crossOrigin.body.valid, true);
  const preflight = await fetch(base + "/api/documents/private/" + publicCode, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.match(preflight.headers.get("access-control-allow-headers"), /authorization/i);
  const unavailable = await call("/api/documents/public/" + brokenCode, { headers: { Origin: origin } });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("access-control-allow-origin"), origin);

  const replaced = await view(replacedCode);
  assert.equal(replaced.body.status, "reemplazado");
  assert.equal(replaced.body.valid, false);
  assert.equal(replaced.body.replaced_by_code, undefined);
  assert.equal(JSON.stringify(replaced.body).includes(publicCode), false);
  const good = await view(publicCode.toLowerCase());
  assert.equal(good.status, 200);
  assert.equal(good.body.valid, true);
  assert.deepEqual(Object.keys(good.body).sort(), ["code","documentUrl","found","issuedAt","issuer","legacyCode","licenseNumber","status","valid"].sort());
  assert.equal((await view(revokedCode)).body.valid, false);
  assert.equal((await view(voidedCode)).body.valid, false);
  assert.equal((await view(voidedCode)).body.status, "anulado");
  assert.equal((await view(missingCode)).status, 404);
  const error = await view(brokenCode);
  assert.equal(error.status, 503);
  assert.doesNotMatch(JSON.stringify(error.body), /provider error|XX000/);
  assert.equal((await view("no-es-un-codigo")).status, 400);
  assert.equal((await call("/api/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fullName: "no solicitado", code: publicCode }) })).body.valid, true);
  const old = await call("/api/certificates/" + legacyCode);
  assert.equal(old.body.valid, true);
  assert.doesNotMatch(JSON.stringify(old.body), /Titular|holder_name|pdfUrl/);
  assert.equal((await privateView(publicCode)).status, 401);
  assert.equal((await privateView(publicCode, { Authorization: "Bearer invalid" })).status, 401);
  assert.equal((await privateView(publicCode, wrongHeader)).status, 404);
  assert.equal((await privateView(otherPatientsCode, ownHeader)).status, 404);
  const owned = await privateView(publicCode, ownHeader);
  assert.equal(owned.status, 200);
  assert.equal(owned.body.professional.phone, prof.phone);
  assert.equal(owned.body.professional.professionalCode, prof.professional_code);
  assert.equal(owned.body.patient.fullName, "Identidad ficticia emitida");
  assert.equal(owned.body.patient.age, 98);
  assert.equal(owned.body.document.diagnosis, "dato clínico simulado");
  assert.match(owned.headers.get("cache-control"), /no-store/);
  assert.equal((await privateView(legacyCode, ownHeader)).status, 200);
  const shared = (code, action = "open") => call("/api/document-access/" + action, {
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code})
  });
  assert.equal((await shared(publicCode)).status,404);
  const proof = await shared(printed[0], "verify");
  assert.equal(proof.body.valid,true);
  assert.equal(proof.body.code,publicCode);
  assert.doesNotMatch(JSON.stringify(proof.body), /Identidad|Medicación|SVE-0000/);
  for(const unavailable of printed.slice(1)) assert.equal((await shared(unavailable)).status,404);
  const permitted = await shared(printed[0].toLowerCase());
  assert.equal(permitted.status,200);
  assert.equal(permitted.body.professional.phone, prof.phone);
  for (const field of ["cuil", "professionalCode", "email", "website", "logoUrl"])
    assert.equal(Object.hasOwn(permitted.body.professional, field), false);
  for (const validation of [crossOrigin.body, good.body, proof.body])
    assert.doesNotMatch(JSON.stringify(validation), /SYNTHETIC-PHONE|PRIVATE-CUIL|PRIVATE-CODE/);
  assert.equal(permitted.body.patient.fullName,"Identidad ficticia emitida");
  assert.equal(permitted.body.document.treatment,"Medicación ficticia");
  assert.equal(permitted.body.document.licenseTo,"2099-01-31");
  assert.equal(permitted.body.pdfUrl,null);
  assert.match(permitted.headers.get("cache-control"),/no-store/);
  const issuePath = base + "/api/documents/private/" + publicCode + "/access";
  assert.equal((await fetch(issuePath,{method:"POST",headers:wrongHeader})).status,404);
  const stamp = Date.now();
  const issue = await fetch(issuePath,{method:"POST",headers:ownHeader});
  assert.equal(issue.status,201);
  const created = await issue.json();
  assert.match(created.code,/^SVE(?:-[A-F0-9]{4}){8}$/);
  assert.ok(Math.abs(Date.parse(created.expiresAt)-stamp-30*86400000)<2000);
  const stored = grants.find(g=>g.id===created.id);
  assert.equal(stored.code_hash, hash(created.code));
  assert.ok(!Object.values(stored).includes(created.code));
  assert.equal((await shared(created.code)).status,200);
  const revoke = await fetch(issuePath,{method:"DELETE",headers:{...ownHeader,"Content-Type":"application/json"},body:JSON.stringify({id:created.id})});
  assert.equal(revoke.status,204);
  assert.equal((await shared(created.code)).status,404);
});
