const accessPattern = /^SVE(?:-[A-F0-9]{4}){8}$/;
const privateHash = "#validar?acceso=";

export function validatorQrUrl(validatorUrl, code) {
  const url = new URL(validatorUrl);
  url.hash = "#validar";
  if (typeof code === "string" && accessPattern.test(code)) {
    // A new navigation even if the previous scan used this same browser tab.
    url.searchParams.set("qr", "1");
    // The access code never travels in the HTTP URL or referrer.
    url.hash = privateHash + encodeURIComponent(code);
  }
  return url.href;
}

export function takeQrAccessCode(location, history) {
  if (location.pathname !== "/" || !location.hash.startsWith(privateHash)) return "";
  const value = location.hash.slice(privateHash.length);
  // Erase the share credential before mounting the router and form.
  history.replaceState(history.state, "", "/#validar");
  return accessPattern.test(value) ? value : "";
}
