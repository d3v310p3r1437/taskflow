import DOMPurify from "isomorphic-dompurify";

// Tags produced by TipTap StarterKit + Image + TextAlign extensions
const ALLOWED_TAGS = [
  "h1","h2","h3","h4","h5","h6",
  "p","strong","em","s","b","i","u",
  "ul","ol","li","blockquote","hr","br",
  "pre","code","img","a",
];

const CONFIG = {
  ALLOWED_TAGS,
  // style: TipTap TextAlign (text-align:left/center/right/justify)
  // target: TipTap Link extension opens links in new tab
  ALLOWED_ATTR: ["href","src","alt","title","class","style","rel","target","width","height"],
  ALLOW_DATA_ATTR: false,
  FORCE_BODY: true,
};

// Prevent reverse-tabnabbing: force rel="noopener noreferrer" on a[target=_blank]
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A" && node.getAttribute("target") === "_blank") {
    node.setAttribute("rel", "noopener noreferrer");
  }
});

export function sanitizeHtml(html: string | null | undefined): string {
  if (!html) return "";
  return DOMPurify.sanitize(html, CONFIG as any) as any;
}
