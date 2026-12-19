import assert from "node:assert/strict";
import { test } from "node:test";
import { validatorQrUrl, takeQrAccessCode } from "../src/printed-access.js";

const validator = "https://sve.informespsicologicos.com/";
const code = "SVE-" + Array(8).fill("ABCD").join("-");
function historyOf() {
  const history = { state: {idx: 3}, calls: [] };
  history.replaceState = (...args) => history.calls.push(args);
  return history;
}
test("a recipient QR preloads only the printed access credential and clears it from the current URL", () => {
  const url = new URL(validatorQrUrl(validator, code));
  const history = historyOf();
  assert.equal(url.search, "?qr=1");
  assert.equal(takeQrAccessCode(url, history), code);
  assert.deepEqual(history.calls, [[history.state, "", "/#validar"]]);
});
test("public QR and navigation stay unchanged, and malformed QR never enters the form", () => {
  const history = historyOf();
  assert.equal(validatorQrUrl(validator), validator + "#validar");
  assert.equal(validatorQrUrl(validator, "A7KF-93XD-LP4Q-82WM"), validator + "#validar");
  assert.equal(takeQrAccessCode(new URL(validator + "#validar"), history), "");
  assert.equal(takeQrAccessCode(new URL(validator + "documents/#validar?acceso=" + code), history), "");
  assert.equal(history.calls.length, 0);
  assert.equal(takeQrAccessCode(new URL(validator + "?qr=1#validar?acceso=invalid"), history), "");
  assert.equal(history.calls[0][2], "/#validar");
});
