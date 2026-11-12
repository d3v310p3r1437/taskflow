import DOMPurify from "isomorphic-dompurify";

// Tags produced by TipTap StarterKit + Image + TextAlign + Color + Highlight extensions
const ALLOWED_TAGS = [
  "h1","h2","h3","h4","h5","h6",
  "p","strong","em","s","b","i","u",
  "ul","ol","li","blockquote","hr","br",
  "pre","code","img","a",
  "span",  // Color extension: <span style="color:...">
  "mark",  // Highlight extension: <mark style="background-color:...">
];

// Only safe CSS properties allowed in style attributes.
const ALLOWED_STYLE_PROPS = new Set([
  "color",
  "background-color",
  "width",
  "height",
  "text-align",
  "float",
  "font-size",
  "margin-left",
  "margin-right",
  "margin-top",
  "margin-bottom",
  "display",
]);

// Block dangerous CSS value patterns regardless of property.
// Covers IE expression(), javascript: URLs, and HoudiniPaint/behavior.
const DANGEROUS_VALUE_RE = /expression\s*\(|url\s*\(\s*['"]?\s*javascript:/i;

const CONFIG = {
  ALLOWED_TAGS,
  // No "class" (BRIEF-005): app utility classes (e.g. "fixed inset-0 z-50") would let content overlay the UI.
  // Keep SAFE_FOR_TEMPLATES / IN_PLACE / RETURN_DOM* off — the dompurify advisories (DEP-003) need them.
  ALLOWED_ATTR: ["href","src","alt","title","style","rel","target","width","height"],
  ALLOW_DATA_ATTR: false,
  FORCE_BODY: true,
};

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  const el = node as HTMLElement;

  // Prevent reverse-tabnabbing: force rel="noopener noreferrer" on a[target=_blank]
  if (el.tagName === "A" && el.getAttribute("target") === "_blank") {
    el.setAttribute("rel", "noopener noreferrer");
  }

  // Filter style attribute: only allow safe CSS properties.
  // Parse the raw attribute string to avoid relying on CSSStyleDeclaration (server-safe).
  const rawStyle = el.getAttribute?.("style");
  if (rawStyle) {
    const filtered = rawStyle
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((decl) => {
        const colonIdx = decl.indexOf(":");
        if (colonIdx === -1) return false;
        const prop  = decl.slice(0, colonIdx).trim().toLowerCase();
        const value = decl.slice(colonIdx + 1).trim();
        return ALLOWED_STYLE_PROPS.has(prop) && !DANGEROUS_VALUE_RE.test(value);
      })
      .join("; ");

    if (filtered) {
      el.setAttribute("style", filtered);
    } else {
      el.removeAttribute("style");
    }
  }
});

export function sanitizeHtml(html: string | null | undefined): string {
  if (!html) return "";
  return DOMPurify.sanitize(html, CONFIG as any) as any;
}
