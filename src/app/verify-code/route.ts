import { verifyOtpCopyToken } from "@/lib/auth/otp-copy-token";

/**
 * Lightweight HTML endpoint opened from the OTP email "Open copy page" link.
 * Clipboard write requires a user gesture in modern browsers, so the page:
 * 1) tries once on load (may fail after email-client navigation)
 * 2) always offers an explicit Copy button that works on click
 * 3) pre-selects a readonly input so mobile users can use the system copy UI
 *
 * Script nonce: `src/proxy.ts` forwards the per-request CSP nonce as `x-nonce`.
 * Without stamping it on this inline script, production `script-src` (nonce +
 * strict-dynamic, no unsafe-inline) blocks the copy UX.
 */
function resolveRequestScriptNonce(request: Request): string {
  const raw = request.headers.get("x-nonce")?.trim() ?? "";
  // Nonces are base64 from createCspNonce(); reject anything that cannot be
  // safely embedded in an HTML attribute.
  if (!raw || !/^[A-Za-z0-9+/=_-]+$/.test(raw)) return "";
  return raw;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("t")?.trim() || "";
  const legacyCode = (url.searchParams.get("code") || "").replace(/\D/g, "").slice(0, 6);
  const scriptNonce = resolveRequestScriptNonce(request);
  const scriptNonceAttr = scriptNonce ? ` nonce="${scriptNonce}"` : "";

  let code: string | null = null;
  let error: string | null = null;

  if (token) {
    const result = verifyOtpCopyToken(token);
    if (result.ok) code = result.code;
    else error = result.error;
  } else if (/^\d{6}$/.test(legacyCode)) {
    code = legacyCode;
  } else {
    error = "Open the copy link from your security email.";
  }

  const safeCode = code ?? "";
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="color-scheme" content="light" />
  <title>Copy verification code</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body{margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;background:#f8fafc;color:#0f172a}
    .wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
    .card{width:100%;max-width:420px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;box-shadow:0 1px 2px rgba(15,23,42,.06)}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0 0 12px;color:#64748b;font-size:14px;line-height:1.5}
    .code-wrap{margin:16px 0;padding:14px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe}
    #codeInput{
      display:block;width:100%;border:0;outline:0;background:transparent;
      text-align:center;font-size:32px;font-weight:700;letter-spacing:.28em;
      font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#0f172a;
      padding:4px 0;caret-color:transparent;
    }
    .status{margin:12px 0;padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;text-align:center}
    .ok{background:#ecfdf5;border:1px solid #a7f3d0;color:#047857}
    .bad{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412}
    .muted{background:#f1f5f9;border:1px solid #e2e8f0;color:#475569}
    button,.btn{display:flex;width:100%;height:48px;align-items:center;justify-content:center;border-radius:10px;border:0;font-size:15px;font-weight:700;cursor:pointer;text-decoration:none;box-sizing:border-box}
    .primary{background:#2563eb;color:#fff;margin-top:8px}
    .primary:active{background:#1d4ed8}
    .secondary{background:#fff;color:#0f172a;border:1px solid #cbd5e1;margin-top:10px}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Copy verification code</h1>
      <p>Paste this code on the CMS sign-in screen.</p>
      ${
        code
          ? `<div class="code-wrap">
               <input id="codeInput" type="text" readonly inputmode="numeric" value="${safeCode}" aria-label="Verification code" />
             </div>
             <div class="status muted" id="status">Tap Copy code</div>
             <button class="primary" id="copyBtn" type="button">Copy code</button>
             <a class="btn secondary" id="continueBtn" href="/cmsadmin">Continue to CMS sign-in</a>`
          : `<div class="status bad" id="status">${error}</div>
             <a class="btn primary" href="/cmsadmin">Back to CMS login</a>`
      }
    </div>
  </div>
  <script${scriptNonceAttr}>
(function () {
  var code = ${JSON.stringify(safeCode)};
  if (!code) return;

  var statusEl = document.getElementById('status');
  var btn = document.getElementById('copyBtn');
  var input = document.getElementById('codeInput');

  function setStatus(kind, message) {
    if (!statusEl) return;
    statusEl.className = 'status ' + kind;
    statusEl.textContent = message;
  }

  function selectCode() {
    if (!input) return;
    try {
      input.focus();
      input.select();
      input.setSelectionRange(0, code.length);
    } catch (e) {}
  }

  function legacyCopy() {
    selectCode();
    try {
      return document.execCommand('copy');
    } catch (e) {
      return false;
    }
  }

  function writeClipboard(value) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(value).then(function () { return true; });
    }
    return Promise.resolve(legacyCopy());
  }

  function onCopied() {
    try { sessionStorage.setItem('ngk_pending_otp', code); } catch (e) {}
    setStatus('ok', 'Code copied!');
    if (btn) btn.textContent = 'Copied';
  }

  function copyNow(fromClick) {
    selectCode();
    return writeClipboard(code).then(function (ok) {
      if (ok === false) throw new Error('copy failed');
      onCopied();
      return true;
    }).catch(function () {
      if (legacyCopy()) {
        onCopied();
        return true;
      }
      selectCode();
      setStatus('bad', fromClick
        ? 'Could not copy automatically. The code is selected — press Ctrl/Cmd+C, or copy it manually.'
        : 'Tap Copy code below.');
      return false;
    });
  }

  // Pre-select so mobile share sheets / long-press copy are easy.
  selectCode();

  // Best-effort auto-copy (often blocked after email-app navigation).
  copyNow(false);

  if (btn) {
    btn.addEventListener('click', function (event) {
      event.preventDefault();
      copyNow(true);
    });
  }

  // First tap anywhere on the card also copies (helps stubborn mobile WebViews).
  var card = document.querySelector('.card');
  var armed = true;
  if (card) {
    card.addEventListener('pointerdown', function (event) {
      if (!armed) return;
      if (event.target && event.target.closest && event.target.closest('a')) return;
      armed = false;
      copyNow(true);
    }, { once: true });
  }
})();
  </script>
</body>
</html>`;

  return new Response(html, {
    status: code ? 200 : 400,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
