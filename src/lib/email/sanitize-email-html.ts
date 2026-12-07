import "server-only";

import sanitizeHtml from "sanitize-html";
import {
  getApprovedEmailLinkOrigins,
  getApprovedEmailMediaOrigins,
  validateEmailLinkUrl,
} from "@/lib/email/email-url-policy";

/**
 * Strict transactional-email HTML allowlists.
 * Tags/CSS derived from the 23 catalog templates; unsafe CMS markup is rejected.
 */

const EMAIL_ALLOWED_TAGS = [
  "html",
  "head",
  "meta",
  "title",
  "body",
  "div",
  "p",
  "h1",
  "h2",
  "h3",
  "span",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "br",
  "hr",
  "ul",
  "ol",
  "li",
  "a",
  "img",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
] as const;

/** Tags whose entire subtree must never survive into outbound HTML. */
const COMPLETELY_DISCARD_TAGS = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "form",
  "button",
  "input",
  "textarea",
  "select",
  "option",
  "link",
  "base",
  "video",
  "audio",
  "source",
  "canvas",
  "applet",
  "frame",
  "frameset",
  "template",
  "noscript",
] as const;

const LENGTH_VALUE =
  /^(?:0|\d+(?:\.\d+)?(?:px|em|rem|%)?)(?:\s+(?:0|\d+(?:\.\d+)?(?:px|em|rem|%)?)){0,3}$/i;
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const FONT_SIZE = /^\d+(?:\.\d+)?(?:px|em|rem)$/i;
const FONT_WEIGHT = /^(?:normal|bold|[1-9]00)$/i;
const FONT_FAMILY = /^[a-z0-9\s,"'-]+$/i;
const LINE_HEIGHT = /^(?:\d+(?:\.\d+)?(?:px|em|rem)?)$/i;
const LETTER_SPACING = /^(?:0|\d+(?:\.\d+)?(?:px|em))$/i;
const DISPLAY = /^(?:block|inline|inline-block|none|table|table-cell)$/i;
const OVERFLOW = /^(?:hidden|visible|auto)$/i;
const TEXT_DECORATION = /^(?:none|underline)$/i;
const TEXT_TRANSFORM = /^(?:none|uppercase|lowercase|capitalize)$/i;
const BORDER = /^(?:none|\d+(?:px)?\s+solid\s+#(?:[0-9a-f]{3}|[0-9a-f]{6}))$/i;
const BORDER_RADIUS = /^(?:0|\d+(?:\.\d+)?(?:px|em|%)?)$/i;
const MAX_WIDTH = /^(?:0|\d+(?:\.\d+)?(?:px|em|rem|%))$/i;

const EMAIL_ALLOWED_STYLES: Record<string, RegExp[]> = {
  margin: [LENGTH_VALUE],
  "margin-top": [LENGTH_VALUE],
  "margin-right": [LENGTH_VALUE],
  "margin-bottom": [LENGTH_VALUE],
  "margin-left": [LENGTH_VALUE],
  padding: [LENGTH_VALUE],
  "padding-top": [LENGTH_VALUE],
  "padding-right": [LENGTH_VALUE],
  "padding-bottom": [LENGTH_VALUE],
  "padding-left": [LENGTH_VALUE],
  background: [HEX_COLOR],
  "background-color": [HEX_COLOR],
  color: [HEX_COLOR],
  "font-family": [FONT_FAMILY],
  "font-size": [FONT_SIZE],
  "font-weight": [FONT_WEIGHT],
  "line-height": [LINE_HEIGHT],
  "letter-spacing": [LETTER_SPACING],
  "text-decoration": [TEXT_DECORATION],
  "text-transform": [TEXT_TRANSFORM],
  display: [DISPLAY],
  "max-width": [MAX_WIDTH],
  width: [MAX_WIDTH],
  height: [MAX_WIDTH],
  border: [BORDER],
  "border-radius": [BORDER_RADIUS],
  overflow: [OVERFLOW],
};

export type SanitizeEmailHtmlOptions = {
  approvedOrigins?: readonly string[];
  approvedMediaOrigins?: readonly string[];
  nodeEnv?: string;
};

function isSafeMeta(attribs: Record<string, string>): boolean {
  if (attribs.charset && Object.keys(attribs).length === 1) return true;
  if (attribs.name === "viewport" && typeof attribs.content === "string") {
    return true;
  }
  return false;
}

/**
 * Sanitize email HTML with a strict allowlist, then enforce NGK link/media origins.
 */
export function sanitizeEmailHtml(
  dirtyHtml: string,
  options: SanitizeEmailHtmlOptions = {},
): string {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  const linkOrigins =
    options.approvedOrigins ?? getApprovedEmailLinkOrigins(nodeEnv);
  const mediaOrigins =
    options.approvedMediaOrigins ?? getApprovedEmailMediaOrigins(nodeEnv);

  return sanitizeHtml(dirtyHtml, {
    allowedTags: [...EMAIL_ALLOWED_TAGS],
    nonTextTags: ["style", "script", "textarea", "option"],
    disallowedTagsMode: "completelyDiscard",
    // Ensure active hosts are fully dropped even if mistakenly allowlisted later.
    exclusiveFilter(frame) {
      if (
        COMPLETELY_DISCARD_TAGS.includes(
          frame.tag as (typeof COMPLETELY_DISCARD_TAGS)[number],
        )
      ) {
        return true;
      }
      if (frame.tag === "img" && !frame.attribs.src) {
        return true;
      }
      if (frame.tag === "meta" && !isSafeMeta(frame.attribs)) {
        return true;
      }
      // Invalid / missing href: drop the anchor tag, keep visible children.
      if (frame.tag === "a" && !frame.attribs.href) {
        return "excludeTag";
      }
      return false;
    },
    allowedAttributes: {
      html: ["lang"],
      meta: ["charset", "name", "content"],
      a: ["href", "style"],
      img: ["src", "alt", "width", "height", "style"],
      table: ["role", "width", "cellspacing", "cellpadding", "style", "border"],
      td: ["align", "width", "colspan", "rowspan", "style"],
      th: ["align", "width", "colspan", "rowspan", "style"],
      tr: ["style"],
      p: ["style"],
      div: ["style"],
      span: ["style"],
      h1: ["style"],
      h2: ["style"],
      h3: ["style"],
      ul: ["style"],
      ol: ["style"],
      li: ["style"],
      strong: ["style"],
      b: ["style"],
      em: ["style"],
      i: ["style"],
      body: ["style"],
    },
    allowedSchemes: ["http", "https"],
    allowedSchemesByTag: {
      img: ["http", "https"],
      a: ["http", "https"],
    },
    allowedSchemesAppliedToAttributes: ["href", "src"],
    allowProtocolRelative: false,
    allowedStyles: {
      "*": EMAIL_ALLOWED_STYLES,
    },
    parseStyleAttributes: true,
    transformTags: {
      a(tagName, attribs) {
        const href = attribs.href;
        if (!href) {
          return { tagName, attribs: {} };
        }
        const validated = validateEmailLinkUrl(href, linkOrigins);
        if (!validated) {
          return { tagName, attribs: {} };
        }
        return {
          tagName,
          attribs: {
            ...(attribs.style ? { style: attribs.style } : {}),
            href: validated,
          },
        };
      },
      img(tagName, attribs) {
        const src = attribs.src;
        if (!src) {
          return { tagName, attribs: {} };
        }
        const validated = validateEmailLinkUrl(src, mediaOrigins);
        if (!validated) {
          return { tagName, attribs: {} };
        }
        const next: Record<string, string> = { src: validated };
        if (attribs.alt) next.alt = attribs.alt;
        if (attribs.width) next.width = attribs.width;
        if (attribs.height) next.height = attribs.height;
        if (attribs.style) next.style = attribs.style;
        return { tagName, attribs: next };
      },
      meta(tagName, attribs) {
        if (attribs.charset) {
          const next: Record<string, string> = { charset: attribs.charset };
          return { tagName, attribs: next };
        }
        if (attribs.name === "viewport" && attribs.content) {
          const next: Record<string, string> = {
            name: "viewport",
            content: attribs.content,
          };
          return { tagName, attribs: next };
        }
        return { tagName, attribs: {} };
      },
    },
  });
}

export const EMAIL_HTML_SANITIZE_POLICY = {
  allowedTags: EMAIL_ALLOWED_TAGS,
  completelyDiscardTags: COMPLETELY_DISCARD_TAGS,
  allowedStyles: EMAIL_ALLOWED_STYLES,
} as const;
