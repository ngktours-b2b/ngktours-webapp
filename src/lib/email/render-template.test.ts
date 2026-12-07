import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { BRAND_SITE_URL } from "@/lib/brand";
import { buildLoginOtpEmailContent } from "@/lib/email/login-otp-content";
import { buildOutboundEmailContent } from "@/lib/email/outbound-content";
import {
  EMAIL_URL_VARIABLE_KEYS,
  escapeHtml,
  getApprovedEmailLinkOrigins,
  getApprovedEmailMediaOrigins,
  renderEmailContent,
  renderEmailTemplate,
  renderTemplateString,
  sanitizeEmailHtml,
  sanitizeEmailSubjectPart,
  sanitizeEmailText,
  sanitizeRenderedEmailHtml,
  validateEmailLinkUrl,
} from "@/lib/email/render-template";
import {
  buildSampleVariables,
  EMAIL_TEMPLATE_CATALOG,
} from "@/types/email-templates";

const APPROVED = [
  "https://ngktours.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
] as const;

const MEDIA = [...APPROVED, "https://media.ngktours.com"] as const;
const opts = {
  approvedOrigins: APPROVED,
  approvedMediaOrigins: MEDIA,
  nodeEnv: "test",
};

function hasActiveJavascriptHref(html: string): boolean {
  return /href\s*=\s*(["'])?\s*javascript:/i.test(html);
}

describe("escapeHtml / sanitize helpers", () => {
  it("escapes ampersands, quotes, apostrophes and angle brackets", () => {
    assert.equal(
      escapeHtml(`A & B <tag> "x" 'y'`),
      "A &amp; B &lt;tag&gt; &quot;x&quot; &#39;y&#39;",
    );
  });

  it("preserves Unicode in plain text and strips control characters", () => {
    assert.equal(sanitizeEmailText("Café — 日本語\u0000\u0007"), "Café — 日本語");
  });

  it("strips CR/LF and Unicode line separators from subjects", () => {
    assert.equal(
      sanitizeEmailSubjectPart("Hello\r\nBcc: evil@example.com"),
      "HelloBcc: evil@example.com",
    );
    assert.equal(sanitizeEmailSubjectPart("Hello\u2028World\u2029!"), "HelloWorld!");
  });
});

describe("validateEmailLinkUrl", () => {
  it("accepts legitimate NGK links and rejects userinfo / dangerous schemes", () => {
    assert.equal(
      validateEmailLinkUrl(`${BRAND_SITE_URL}/login`, APPROVED),
      `${BRAND_SITE_URL}/login`,
    );
    assert.equal(
      validateEmailLinkUrl("https://evil.com@ngktours.com/login", APPROVED),
      null,
    );
    assert.equal(validateEmailLinkUrl("javascript:alert(1)", APPROVED), null);
    assert.equal(validateEmailLinkUrl("data:text/html,hi", APPROVED), null);
    assert.equal(validateEmailLinkUrl("vbscript:msgbox(1)", APPROVED), null);
    assert.equal(validateEmailLinkUrl("//evil.example/x", APPROVED), null);
  });
});

describe("origin allowlists", () => {
  it("keeps localhost out of production", () => {
    const prod = getApprovedEmailLinkOrigins("production");
    assert.equal(prod.includes("http://localhost:3000"), false);
    assert.ok(prod.includes(new URL(BRAND_SITE_URL).origin));
    const media = getApprovedEmailMediaOrigins("test");
    assert.ok(media.includes(new URL(BRAND_SITE_URL).origin));
  });
});

describe("critical HTML5 recovery vectors", () => {
  it("neutralizes empty-comment javascript href", () => {
    const html = sanitizeEmailHtml(
      `<!--><a href="javascript:alert(1)">x</a>`,
      opts,
    );
    assert.equal(hasActiveJavascriptHref(html), false);
    assert.equal(html.toLowerCase().includes("javascript:"), false);
    assert.equal(html.includes("x"), true);
  });

  it("neutralizes comment end-bang javascript href", () => {
    const html = sanitizeEmailHtml(
      `<!-- --!><a href="javascript:alert(1)">x</a>`,
      opts,
    );
    assert.equal(hasActiveJavascriptHref(html), false);
    assert.equal(html.toLowerCase().includes("javascript:"), false);
    assert.equal(html.includes("x"), true);
  });

  it("handles solidus-style tags without hanging and strips javascript", () => {
    const started = Date.now();
    const html = sanitizeEmailHtml(`<a/href="javascript:alert(1)">x</a>`, opts);
    assert.ok(Date.now() - started < 2000);
    assert.equal(hasActiveJavascriptHref(html), false);
    assert.equal(html.toLowerCase().includes("javascript:"), false);
    assert.equal(html.includes("x"), true);
  });
});

describe("audit bypass coverage", () => {
  it("rejects javascript assembled with placeholders", () => {
    const html = renderEmailTemplate(
      `<a href="javascript:{{payload}}">Open</a>`,
      { payload: "alert(1)" },
      "html",
      opts,
    );
    assert.equal(hasActiveJavascriptHref(html), false);
    assert.equal(html, "Open");
  });

  it("rejects entity-encoded javascript with placeholders", () => {
    const html = renderEmailTemplate(
      `<a href="&#106;avascript:{{payload}}">Open</a>`,
      { payload: "alert(1)" },
      "html",
      opts,
    );
    assert.equal(html.toLowerCase().includes("javascript:"), false);
    assert.equal(html, "Open");
  });

  it("rejects data and vbscript schemes", () => {
    assert.equal(
      renderEmailTemplate(
        `<a href="data:{{payload}}">X</a>`,
        { payload: "text/html,hi" },
        "html",
        opts,
      ),
      "X",
    );
    assert.equal(
      renderEmailTemplate(
        `<a href="vbscript:{{payload}}">X</a>`,
        { payload: "msgbox(1)" },
        "html",
        opts,
      ),
      "X",
    );
  });

  it("strips form action, poster, object data, cite, ping, srcset, meta refresh", () => {
    const form = renderEmailTemplate(
      `<form action="javascript:{{p}}"><p>x</p></form>`,
      { p: "alert(1)" },
      "html",
      opts,
    );
    assert.equal(form.includes("action="), false);
    assert.equal(form.toLowerCase().includes("javascript:"), false);

    const poster = renderEmailTemplate(
      `<video poster="javascript:{{p}}"></video><p>ok</p>`,
      { p: "alert(1)" },
      "html",
      opts,
    );
    assert.equal(poster.includes("poster"), false);

    const object = renderEmailTemplate(
      `<object data="javascript:{{p}}"></object><p>ok</p>`,
      { p: "alert(1)" },
      "html",
      opts,
    );
    assert.equal(object.includes("data="), false);

    const cite = renderEmailTemplate(
      `<blockquote cite="javascript:{{p}}">q</blockquote>`,
      { p: "alert(1)" },
      "html",
      opts,
    );
    assert.equal(cite.includes("cite="), false);

    const ping = renderEmailTemplate(
      `<a href="https://ngktours.com" ping="https://evil.example/p">x</a>`,
      {},
      "html",
      opts,
    );
    assert.equal(ping.includes("ping="), false);
    assert.match(ping, /href="https:\/\/ngktours\.com\/?"/);

    const srcset = renderEmailTemplate(
      `<img srcset="https://evil.example/a.gif 1x" src="https://media.ngktours.com/x.png" alt="x">`,
      {},
      "html",
      opts,
    );
    assert.equal(srcset.includes("srcset"), false);
    assert.match(srcset, /src="https:\/\/media\.ngktours\.com\/x\.png"/);

    const meta = renderEmailTemplate(
      `<meta http-equiv="refresh" content="0;url=https://evil.example/"><p>x</p>`,
      {},
      "html",
      opts,
    );
    assert.equal(meta.toLowerCase().includes("refresh"), false);
    assert.equal(meta.includes("evil.example"), false);
  });

  it("removes scripts, event handlers, svg, iframe, embed, style urls", () => {
    assert.equal(
      renderEmailTemplate(
        `<img src="https://media.ngktours.com/x.png" onerror="alert(1)" alt="x">`,
        {},
        "html",
        opts,
      ).includes("onerror"),
      false,
    );
    assert.equal(
      renderEmailTemplate(`<svg onload="alert(1)"></svg><p>x</p>`, {}, "html", opts).includes(
        "svg",
      ),
      false,
    );
    assert.equal(
      renderEmailTemplate(`<script>alert(1)</script><p>x</p>`, {}, "html", opts).includes(
        "script",
      ),
      false,
    );
    assert.equal(
      renderEmailTemplate(
        `<div style="background:url(javascript:alert(1))">x</div>`,
        {},
        "html",
        opts,
      ).toLowerCase().includes("javascript:"),
      false,
    );
    assert.equal(
      renderEmailTemplate(
        `<iframe src="javascript:{{p}}"></iframe><p>x</p>`,
        { p: "alert(1)" },
        "html",
        opts,
      ).includes("iframe"),
      false,
    );
  });

  it("unwraps invalid anchors and removes invalid images", () => {
    assert.equal(
      renderEmailTemplate(
        `<a href="javascript:{{p}}"><strong>Go</strong></a>`,
        { p: "alert(1)" },
        "html",
        opts,
      ),
      "<strong>Go</strong>",
    );
    assert.equal(
      renderEmailTemplate(
        `<img src="https://evil.example/x.gif" alt="x">`,
        {},
        "html",
        opts,
      ),
      "",
    );
  });

  it("preserves legitimate NGK links and approved media images", () => {
    const link = renderEmailTemplate(
      `<a href="{{login_url}}" style="color:#0b3a6e;font-weight:600;">Sign in</a>`,
      { login_url: "https://ngktours.com/login" },
      "html",
      opts,
    );
    assert.match(link, /href="https:\/\/ngktours\.com\/login"/);

    const img = renderEmailTemplate(
      `<img src="{{logo}}" alt="NGK">`,
      { logo: "https://media.ngktours.com/branding/logos/logo.png" },
      "html",
      opts,
    );
    assert.match(
      img,
      /src="https:\/\/media\.ngktours\.com\/branding\/logos\/logo\.png"/,
    );
  });

  it("escapes text placeholders via sanitizer", () => {
    const html = renderEmailTemplate(
      `<p>Hi {{guest_name}}</p>`,
      { guest_name: `Alex <script>alert(1)</script>` },
      "html",
      opts,
    );
    assert.ok(html.includes("Alex"));
    assert.equal(html.includes("<script>"), false);
  });
});

describe("outbound / already-rendered / OTP", () => {
  it("sanitizes outbound content and matches renderEmailContent", () => {
    const input = {
      subject: "Hi {{guest_name}}",
      html: `<p>{{guest_name}}</p><a href="javascript:{{payload}}">Open</a><a href="{{verify_url}}">Verify</a>`,
      text: "Hi {{guest_name}}",
      variables: {
        guest_name: `Alex <script>`,
        payload: "alert(1)",
        verify_url: "https://ngktours.com/verify-code?t=ok",
      },
    };
    const outbound = buildOutboundEmailContent({
      ...input,
    });
    assert.equal(outbound.ok, true);
    if (!outbound.ok) return;
    const direct = renderEmailContent(
      { subject: input.subject, html: input.html, text: input.text },
      input.variables,
    );
    assert.equal(outbound.html, direct.html);
    assert.equal(outbound.html.toLowerCase().includes("javascript:"), false);
    assert.ok(outbound.html.includes("Alex &lt;script&gt;"));
    assert.match(
      outbound.html,
      /href="https:\/\/ngktours\.com\/verify-code\?t=ok"/,
    );
  });

  it("sanitizes contentAlreadyRendered without re-interpolating", () => {
    const first = buildOutboundEmailContent({
      subject: "Hi {{agent_name}}",
      html: `<p>{{agent_name}}</p><a href="javascript:alert(1)">x</a>`,
      text: "Hi {{agent_name}}",
      variables: { agent_name: "A & B <x>" },
    });
    assert.equal(first.ok, true);
    if (!first.ok) return;

    const second = buildOutboundEmailContent({
      subject: first.subject,
      html: `${first.html}<a href="javascript:alert(2)">y</a>`,
      text: first.text,
      contentAlreadyRendered: true,
      variables: { agent_name: "<script>second</script>" },
    });
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.html.includes("{{agent_name}}"), false);
    assert.equal(second.html.includes("<script>second"), false);
    assert.equal(second.html.toLowerCase().includes("javascript:"), false);
    assert.equal(second.html.includes("&amp;amp;"), false);
  });

  it("keeps login OTP verify links and drops unapproved ones after sanitize", () => {
    const ok = buildLoginOtpEmailContent({
      guestName: `Alex <b>`,
      otpCode: "123456",
      expiresMinutes: 10,
      verifyUrl: "https://ngktours.com/verify-code?t=token",
    });
    const sanitized = sanitizeRenderedEmailHtml(ok.html, opts);
    assert.ok(sanitized.includes("Alex &lt;b&gt;") || sanitized.includes("Alex"));
    assert.match(
      sanitized,
      /href="https:\/\/ngktours\.com\/verify-code\?t=token"/,
    );

    const bad = buildLoginOtpEmailContent({
      guestName: "Alex",
      otpCode: "123456",
      expiresMinutes: 10,
      verifyUrl: "https://evil.example/steal",
    });
    const badOut = buildOutboundEmailContent({
      subject: bad.subject,
      html: bad.html,
      text: bad.text,
      contentAlreadyRendered: true,
    });
    assert.equal(badOut.ok, true);
    if (!badOut.ok) return;
    assert.equal(badOut.html.includes("Open copy page"), false);
  });
});

describe("catalog compatibility (23 templates)", () => {
  it("renders every catalog template and preserves sample content markers", () => {
    const digests: string[] = [];
    for (const definition of EMAIL_TEMPLATE_CATALOG) {
      const vars = buildSampleVariables(definition);
      const rendered = renderEmailContent(
        {
          subject: definition.defaultSubject,
          html: definition.defaultHtml,
          text: definition.defaultText,
        },
        vars,
        opts,
      );
      assert.ok(rendered.html.length > 0, definition.templateKey);
      assert.equal(
        rendered.html.toLowerCase().includes("javascript:"),
        false,
        definition.templateKey,
      );
      assert.equal(rendered.html.includes("<script"), false, definition.templateKey);

      for (const variable of definition.variables) {
        if (variable.kind === "url") continue;
        const sample = variable.sample;
        // Sanitizer escapes text; accept raw sample or escaped form.
        const escaped = escapeHtml(sample);
        assert.ok(
          rendered.html.includes(sample) || rendered.html.includes(escaped),
          `${definition.templateKey} missing ${variable.key}`,
        );
      }

      // Idempotent sanitization snapshot marker
      const again = sanitizeRenderedEmailHtml(rendered.html, opts);
      assert.equal(again, rendered.html, `${definition.templateKey} not idempotent`);
      digests.push(
        `${definition.templateKey}:${createHash("sha256").update(rendered.html).digest("hex").slice(0, 16)}`,
      );
    }
    assert.equal(EMAIL_TEMPLATE_CATALOG.length, 23);
    assert.equal(digests.length, 23);
  });

  it("keeps renderTemplateString aligned with html context", () => {
    assert.equal(
      renderTemplateString(`<p>{{guest_name}}</p>`, { guest_name: `<b>x</b>` }),
      renderEmailTemplate(`<p>{{guest_name}}</p>`, { guest_name: `<b>x</b>` }, "html"),
    );
  });

  it("keeps _url catalog variables marked as kind url", () => {
    for (const definition of EMAIL_TEMPLATE_CATALOG) {
      for (const variable of definition.variables) {
        if (variable.key.endsWith("_url")) {
          assert.equal(variable.kind, "url");
          assert.ok(EMAIL_URL_VARIABLE_KEYS.has(variable.key));
        }
      }
    }
  });
});
