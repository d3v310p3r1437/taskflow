"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import {
  Bold, Italic, List, ListOrdered,
  AlignLeft, AlignCenter, AlignRight,
  Heading1, Heading2, ImageIcon, Loader2,
  Trash2, Smile, MoveLeft, MoveRight, ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── FontSize extension ────────────────────────────────────────────
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
  }
}
const FontSize = Extension.create({
  name: "fontSize",
  addOptions() { return { types: ["textStyle"] }; },
  addGlobalAttributes() {
    return [{
      types: this.options.types,
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (el) => el.style.fontSize || null,
          renderHTML: (attrs) => attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {},
        },
      },
    }];
  },
  addCommands() {
    return {
      setFontSize: (fontSize: string) => ({ chain }: { chain: any }) =>
        chain().setMark("textStyle", { fontSize }).run(),
      unsetFontSize: () => ({ chain }: { chain: any }) =>
        chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run(),
    } as any;
  },
});

const FONT_SIZES = [
  { label: "Жижиг",   value: "12px" },
  { label: "Энгийн",  value: null   },
  { label: "Том",     value: "18px" },
  { label: "Маш том", value: "24px" },
] as const;

// ── Types ─────────────────────────────────────────────────────────
interface NodeViewComponentProps {
  node: { attrs: Record<string, unknown> };
  updateAttributes: (attrs: Record<string, unknown>) => void;
  deleteNode: () => void;
  selected: boolean;
}

// ── Resizable Image NodeView ──────────────────────────────────────
function ResizableImageView({ node, updateAttributes, deleteNode, selected }: NodeViewComponentProps) {
  const { src, alt, title, width, align } = node.attrs as {
    src: string;
    alt?: string;
    title?: string;
    width?: number | null;
    align?: string;
  };
  const imgRef  = useRef<HTMLImageElement>(null);
  const startX  = useRef(0);
  const startW  = useRef(0);

  const onResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    startX.current = e.clientX;
    startW.current = imgRef.current?.offsetWidth ?? (width ? Number(width) : 300);

    const onMove = (ev: MouseEvent) => {
      const newW = Math.max(80, startW.current + ev.clientX - startX.current);
      if (imgRef.current) imgRef.current.style.width = `${newW}px`;
    };
    const onUp = (ev: MouseEvent) => {
      const newW = Math.max(80, startW.current + ev.clientX - startX.current);
      updateAttributes({ width: newW });
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const currentAlign = (align as string | undefined) ?? "left";
  const isFloatLeft  = currentAlign === "float-left";
  const isFloatRight = currentAlign === "float-right";

  const wrapperStyle: React.CSSProperties = isFloatLeft
    ? { float: "left", marginRight: 8, marginBottom: 4 }
    : isFloatRight
    ? { float: "right", marginLeft: 8, marginBottom: 4 }
    : currentAlign === "center"
    ? { display: "flex", justifyContent: "center" }
    : currentAlign === "right"
    ? { display: "flex", justifyContent: "flex-end" }
    : {};

  const ALIGN_BUTTONS = [
    { a: "left",        icon: <AlignLeft  className="h-3.5 w-3.5" />, title: "Зүүн" },
    { a: "center",      icon: <AlignCenter className="h-3.5 w-3.5" />, title: "Төв" },
    { a: "right",       icon: <AlignRight className="h-3.5 w-3.5" />, title: "Баруун" },
    { a: "float-left",  icon: <MoveLeft   className="h-3.5 w-3.5" />, title: "Текст тойрох (зүүн)" },
    { a: "float-right", icon: <MoveRight  className="h-3.5 w-3.5" />, title: "Текст тойрох (баруун)" },
  ] as const;

  return (
    <NodeViewWrapper as="div" className={isFloatLeft || isFloatRight ? "" : "my-2"} style={wrapperStyle}>
      <div
        className={cn("relative inline-block select-none", selected && "ring-2 ring-primary ring-offset-2 rounded")}
        style={{ width: width ? `${width}px` : "auto", maxWidth: "100%" }}
      >
        <img
          ref={imgRef}
          src={src}
          alt={alt ?? ""}
          title={title}
          className="block w-full rounded"
        />

        {selected && (
          <>
            {/* SE resize handle */}
            <div
              onMouseDown={onResizeStart}
              className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-se-resize rounded-sm bg-primary shadow z-10"
            />
            {/* Floating control bar */}
            <div className="absolute top-1.5 left-1/2 -translate-x-1/2 flex items-center gap-0.5 rounded-lg bg-background/95 backdrop-blur shadow-md border border-border px-1.5 py-1 z-10 whitespace-nowrap">
              {ALIGN_BUTTONS.map(({ a, icon, title: t }, i) => (
                <Fragment key={a}>
                  {i === 3 && <div className="w-px h-4 bg-border mx-0.5" />}
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); updateAttributes({ align: a }); }}
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded text-xs transition-colors",
                      currentAlign === a
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                    title={t}
                  >
                    {icon}
                  </button>
                </Fragment>
              ))}
              <div className="w-px h-4 bg-border mx-0.5" />
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); deleteNode(); }}
                className="flex h-6 w-6 items-center justify-center rounded text-danger hover:bg-danger-subtle transition-colors"
                title="Зураг устгах"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </>
        )}
      </div>
    </NodeViewWrapper>
  );
}

// ── Custom ResizableImage Extension ──────────────────────────────
const ResizableImageExtension = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el) => {
          const w = el.getAttribute("width");
          return w ? Number(w) : null;
        },
        renderHTML: (attrs) => (attrs.width ? { width: String(attrs.width) } : {}),
      },
      align: {
        default: "left",
        parseHTML: (el) => {
          const cls   = el.getAttribute("class") ?? "";
          const style = el.getAttribute("style") ?? "";
          if (style.includes("float: left")  || style.includes("float:left"))  return "float-left";
          if (style.includes("float: right") || style.includes("float:right")) return "float-right";
          if (cls.includes("float-right")) return "float-right";
          if (cls.includes("mx-auto"))     return "center";
          if (style.includes("margin-left: auto") || style.includes("margin-left:auto")) return "right";
          return "left";
        },
        renderHTML: (attrs) => {
          if (attrs.align === "center")      return { style: "display: block; margin-left: auto; margin-right: auto;" };
          if (attrs.align === "right")       return { style: "display: block; margin-left: auto;" };
          if (attrs.align === "float-left")  return { style: "float: left; margin-right: 8px; margin-bottom: 4px;" };
          if (attrs.align === "float-right") return { style: "float: right; margin-left: 8px; margin-bottom: 4px;" };
          return {};
        },
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ResizableImageView as any);
  },
});

// ── Emoji list ────────────────────────────────────────────────────
const EMOJIS = [
  "✅","❌","⚠️","ℹ️","📌","🎯",
  "✨","💡","📊","📈","🔔","👍",
  "👎","😊","😐","😢","🎉","🔥",
  "⏰","📋","🌟","💪","🏆","📝",
  "🔑","💼","🗓️","📧","🔍","✍️",
];

// ── Color palettes ────────────────────────────────────────────────
const TEXT_COLORS = [
  "#ef4444","#f97316","#eab308","#22c55e",
  "#3b82f6","#8b5cf6","#ec4899","#000000",
  "#6b7280","#ffffff",
];
const HIGHLIGHT_COLORS = [
  "#fef08a","#bbf7d0","#bfdbfe","#fecaca",
  "#e9d5ff","#fed7aa","#fce7f3","#d1fae5",
];

// ── Toolbar button helper ─────────────────────────────────────────
const ToolBtn = ({
  active, onClick, title, children,
}: { active: boolean; onClick: () => void; title: string; children: React.ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className={cn(
      "flex h-7 w-7 items-center justify-center rounded text-sm transition-colors",
      active
        ? "bg-primary text-primary-foreground"
        : "text-muted-foreground hover:bg-muted hover:text-foreground",
    )}
  >
    {children}
  </button>
);

const Divider = () => <div className="mx-1 w-px self-stretch bg-border" />;

// ── Props ─────────────────────────────────────────────────────────
interface Props {
  value:            string;
  onChange:         (html: string) => void;
  disabled?:        boolean;
  minHeight?:       number;
  placeholder?:     string;
  /** Accessible name of the editing area (9.2 axe «aria-input-field-name»). */
  ariaLabel?:       string;
  uploadImageFn?:   (fd: FormData) => Promise<{ ok: true; data: { url: string } } | { ok: false; error: string }>;
}

// ── Component ─────────────────────────────────────────────────────
export function RichTextEditor({ value, onChange, disabled, minHeight = 200, placeholder, ariaLabel, uploadImageFn }: Props) {
  const [uploading,      setUploading]     = useState(false);
  const [showColors,     setShowColors]    = useState(false);
  const [showHighlight,  setShowHighlight] = useState(false);
  const [showEmoji,      setShowEmoji]     = useState(false);
  const [showFontSize,   setShowFontSize]  = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    if (!showColors && !showHighlight && !showEmoji && !showFontSize) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-rte-popup]")) {
        setShowColors(false);
        setShowHighlight(false);
        setShowEmoji(false);
        setShowFontSize(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [showColors, showHighlight, showEmoji, showFontSize]);

  const editor = useEditor({
    extensions: [
      StarterKit,
      TextStyle,
      Color,
      FontSize,
      Highlight.configure({ multicolor: true }),
      ResizableImageExtension.configure({ inline: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: value || "",
    immediatelyRender: false,
    editorProps: {
      attributes: { role: "textbox", "aria-multiline": "true", "aria-label": ariaLabel ?? placeholder ?? "Текст засварлагч" },
    },
    editable: !disabled,
    onUpdate: ({ editor }) => {
      const html = editor.isEmpty ? "" : editor.getHTML();
      onChange(html);
    },
  });

  // Clear editor when parent resets value to empty string
  useEffect(() => {
    if (!value && editor && !editor.isEmpty) {
      editor.commands.clearContent(true);
    }
  }, [value, editor]);

  const handleImageFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || !editor) return;
      e.target.value = "";
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        if (!uploadImageFn) return;
        const result = await uploadImageFn(fd);
        if (result.ok) {
          editor.chain().focus().setImage({ src: result.data.url } as any).run();
        }
      } finally {
        setUploading(false);
      }
    },
    [editor, uploadImageFn],
  );

  if (!editor) return null;

  const currentColor     = editor.getAttributes("textStyle").color as string | undefined;
  const currentHighlight = editor.getAttributes("highlight").color as string | undefined;

  return (
    <div className={cn("rounded-lg border border-border overflow-hidden", disabled && "opacity-60 pointer-events-none")}>
      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 px-2 py-1.5">
        {/* Headings */}
        <ToolBtn active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title="Гарчиг 1">
          <Heading1 className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title="Гарчиг 2">
          <Heading2 className="h-4 w-4" />
        </ToolBtn>
        <Divider />

        {/* Bold / Italic */}
        <ToolBtn active={editor.isActive("bold")}   onClick={() => editor.chain().focus().toggleBold().run()}   title="Тод">   <Bold   className="h-4 w-4" /></ToolBtn>
        <ToolBtn active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()} title="Налуу"> <Italic className="h-4 w-4" /></ToolBtn>
        <Divider />

        {/* Lists */}
        <ToolBtn active={editor.isActive("bulletList")}  onClick={() => editor.chain().focus().toggleBulletList().run()}  title="Жагсаалт">           <List        className="h-4 w-4" /></ToolBtn>
        <ToolBtn active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Дугаарт жагсаалт">   <ListOrdered className="h-4 w-4" /></ToolBtn>
        <Divider />

        {/* Alignment */}
        <ToolBtn active={editor.isActive({ textAlign: "left" })}   onClick={() => editor.chain().focus().setTextAlign("left").run()}   title="Зүүн">   <AlignLeft   className="h-4 w-4" /></ToolBtn>
        <ToolBtn active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()} title="Төв">    <AlignCenter className="h-4 w-4" /></ToolBtn>
        <ToolBtn active={editor.isActive({ textAlign: "right" })}  onClick={() => editor.chain().focus().setTextAlign("right").run()}  title="Баруун"> <AlignRight  className="h-4 w-4" /></ToolBtn>
        <Divider />

        {/* ── TEXT COLOR ── */}
        <div className="relative" data-rte-popup>
          <button
            type="button"
            title="Текстийн өнгө"
            onClick={() => { setShowColors(!showColors); setShowHighlight(false); setShowEmoji(false); }}
            className="flex h-7 items-center gap-1 rounded px-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <span className="text-sm font-bold leading-none" style={{ color: currentColor ?? "currentColor" }}>A</span>
            <span className="block h-1 w-4 rounded-sm" style={{ backgroundColor: currentColor ?? "#6b7280" }} />
          </button>

          {showColors && (
            <div className="absolute top-8 left-0 z-50 min-w-[136px] rounded-lg border border-border bg-popover p-2 shadow-lg" data-rte-popup>
              <div className="grid grid-cols-5 gap-1 mb-2">
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    className="h-5 w-5 rounded border border-border/50 hover:scale-110 transition-transform"
                    style={{ backgroundColor: c }}
                    onClick={() => { editor.chain().focus().setColor(c).run(); setShowColors(false); }}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1.5 border-t border-border pt-1.5">
                <input
                  type="color"
                  className="h-5 w-5 cursor-pointer rounded border-0 p-0 bg-transparent"
                  value={currentColor ?? "#000000"}
                  onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                  title="Өөрийн өнгө"
                />
                <span className="text-xs text-muted-foreground flex-1">Өөрийн өнгө</span>
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => { editor.chain().focus().unsetColor().run(); setShowColors(false); }}
                >
                  Арилгах
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── HIGHLIGHT ── */}
        <div className="relative" data-rte-popup>
          <button
            type="button"
            title="Тодруулах"
            onClick={() => { setShowHighlight(!showHighlight); setShowColors(false); setShowEmoji(false); }}
            className="flex h-7 items-center gap-1 rounded px-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <span
              className="text-xs font-bold leading-none px-0.5 rounded"
              style={{ backgroundColor: currentHighlight ?? "transparent", color: "currentColor" }}
            >
              ab
            </span>
          </button>

          {showHighlight && (
            <div className="absolute top-8 left-0 z-50 rounded-lg border border-border bg-popover p-2 shadow-lg" data-rte-popup>
              <div className="grid grid-cols-4 gap-1 mb-1">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="h-5 w-5 rounded border border-border/50 hover:scale-110 transition-transform"
                    style={{ backgroundColor: c }}
                    onClick={() => { editor.chain().focus().setHighlight({ color: c }).run(); setShowHighlight(false); }}
                  />
                ))}
              </div>
              <button
                type="button"
                className="mt-1 text-xs text-muted-foreground hover:text-foreground w-full text-left border-t border-border pt-1"
                onClick={() => { editor.chain().focus().unsetHighlight().run(); setShowHighlight(false); }}
              >
                Арилгах
              </button>
            </div>
          )}
        </div>

        {/* ── FONT SIZE ── */}
        <div className="relative" data-rte-popup>
          <button
            type="button"
            title="Текстийн хэмжээ"
            onClick={() => { setShowFontSize(!showFontSize); setShowColors(false); setShowHighlight(false); setShowEmoji(false); }}
            className="flex h-7 items-center gap-0.5 rounded px-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <span className="text-sm font-bold leading-none">T</span>
            <ChevronDown className="h-3 w-3" />
          </button>
          {showFontSize && (
            <div className="absolute top-8 left-0 z-50 rounded-lg border border-border bg-popover p-1 shadow-lg w-28" data-rte-popup>
              {FONT_SIZES.map(({ label, value }) => (
                <button
                  key={label}
                  type="button"
                  className="w-full text-left rounded px-2 py-1 hover:bg-muted transition-colors text-foreground"
                  style={value ? { fontSize: value } : { fontSize: "0.875rem" }}
                  onClick={() => {
                    if (value) {
                      editor.chain().focus().setFontSize(value).run();
                    } else {
                      editor.chain().focus().unsetFontSize().run();
                    }
                    setShowFontSize(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── EMOJI ── */}
        <div className="relative" data-rte-popup>
          <button
            type="button"
            title="Эможи"
            onClick={() => { setShowEmoji(!showEmoji); setShowColors(false); setShowHighlight(false); }}
            className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <Smile className="h-4 w-4" />
          </button>

          {showEmoji && (
            <div className="absolute top-8 left-0 z-50 rounded-lg border border-border bg-popover p-2 shadow-lg w-48" data-rte-popup>
              <div className="grid grid-cols-6 gap-0.5">
                {EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="flex h-7 w-7 items-center justify-center rounded text-base hover:bg-muted transition-colors"
                    onClick={() => { editor.chain().focus().insertContent(emoji).run(); setShowEmoji(false); }}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── IMAGE UPLOAD ── only when the caller passes its module's upload action (RM-23) */}
        {uploadImageFn && (
          <>
            <Divider />
            <button
              type="button"
              title="Зураг оруулах"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleImageFile}
            />
          </>
        )}
      </div>

      {/* ── Editor content ── */}
      <EditorContent
        editor={editor}
        className={cn(
          "prose prose-sm dark:prose-invert max-w-none px-4 py-3 focus-within:outline-none",
          "[&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[var(--editor-min-h)]",
          "[&_.ProseMirror_img]:max-w-full [&_.ProseMirror_img]:rounded",
          !value && placeholder &&
            "[&_.ProseMirror_p.is-editor-empty:first-child_::before]:content-[attr(data-placeholder)] [&_.ProseMirror_p.is-editor-empty:first-child_::before]:text-muted-foreground [&_.ProseMirror_p.is-editor-empty:first-child_::before]:pointer-events-none [&_.ProseMirror_p.is-editor-empty:first-child_::before]:float-left [&_.ProseMirror_p.is-editor-empty:first-child_::before]:h-0",
        )}
        style={{ "--editor-min-h": `${minHeight}px` } as React.CSSProperties}
      />
    </div>
  );
}
