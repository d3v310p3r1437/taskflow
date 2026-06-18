"use client";

import { useCallback, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import {
  Bold, Italic, List, ListOrdered,
  AlignLeft, AlignCenter, AlignRight,
  Heading1, Heading2, ImageIcon, Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { uploadBriefingImage } from "@/server/actions/briefing-image-upload";
import { useState } from "react";

interface Props {
  value:    string;
  onChange: (html: string) => void;
  disabled?: boolean;
  minHeight?: number;
  placeholder?: string;
}

export function RichTextEditor({ value, onChange, disabled, minHeight = 200, placeholder }: Props) {
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Image.configure({ inline: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: value || "",
    immediatelyRender: false,
    editable: !disabled,
    onUpdate: ({ editor }) => {
      const html = editor.isEmpty ? "" : editor.getHTML();
      onChange(html);
    },
  });

  const handleImageFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || !editor) return;
      e.target.value = "";

      setUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const result = await uploadBriefingImage(fd);
        if (result.ok) {
          editor.chain().focus().setImage({ src: result.data.url }).run();
        }
      } finally {
        setUploading(false);
      }
    },
    [editor],
  );

  if (!editor) return null;

  const btn = (active: boolean, onClick: () => void, title: string, icon: React.ReactNode) => (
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
      {icon}
    </button>
  );

  return (
    <div className={cn("rounded-lg border border-border overflow-hidden", disabled && "opacity-60 pointer-events-none")}>
      {/* Toolbar */}
      <div className="flex flex-wrap gap-0.5 border-b border-border bg-muted/40 px-2 py-1.5">
        {btn(editor.isActive("heading", { level: 1 }), () => editor.chain().focus().toggleHeading({ level: 1 }).run(), "Гарчиг 1", <Heading1 className="h-4 w-4" />)}
        {btn(editor.isActive("heading", { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), "Гарчиг 2", <Heading2 className="h-4 w-4" />)}
        <div className="mx-1 w-px bg-border" />
        {btn(editor.isActive("bold"),   () => editor.chain().focus().toggleBold().run(),   "Тод",    <Bold className="h-4 w-4" />)}
        {btn(editor.isActive("italic"), () => editor.chain().focus().toggleItalic().run(), "Налуу",  <Italic className="h-4 w-4" />)}
        <div className="mx-1 w-px bg-border" />
        {btn(editor.isActive("bulletList"),  () => editor.chain().focus().toggleBulletList().run(),  "Жагсаалт",     <List className="h-4 w-4" />)}
        {btn(editor.isActive("orderedList"), () => editor.chain().focus().toggleOrderedList().run(), "Дугаарт жагсаалт", <ListOrdered className="h-4 w-4" />)}
        <div className="mx-1 w-px bg-border" />
        {btn(editor.isActive({ textAlign: "left" }),   () => editor.chain().focus().setTextAlign("left").run(),   "Зүүн",    <AlignLeft className="h-4 w-4" />)}
        {btn(editor.isActive({ textAlign: "center" }), () => editor.chain().focus().setTextAlign("center").run(), "Төв",     <AlignCenter className="h-4 w-4" />)}
        {btn(editor.isActive({ textAlign: "right" }),  () => editor.chain().focus().setTextAlign("right").run(),  "Баруун",  <AlignRight className="h-4 w-4" />)}
        <div className="mx-1 w-px bg-border" />
        <button
          type="button"
          title="Зураг оруулах"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="flex h-7 w-7 items-center justify-center rounded text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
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
      </div>

      {/* Editor */}
      <EditorContent
        editor={editor}
        className={cn(
          "prose prose-sm dark:prose-invert max-w-none px-4 py-3 focus-within:outline-none [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[var(--editor-min-h)]",
          "[&_.ProseMirror_img]:max-w-full [&_.ProseMirror_img]:rounded",
          !value && placeholder &&
            "[&_.ProseMirror_p.is-editor-empty:first-child_::before]:content-[attr(data-placeholder)] [&_.ProseMirror_p.is-editor-empty:first-child_::before]:text-muted-foreground [&_.ProseMirror_p.is-editor-empty:first-child_::before]:pointer-events-none [&_.ProseMirror_p.is-editor-empty:first-child_::before]:float-left [&_.ProseMirror_p.is-editor-empty:first-child_::before]:h-0",
        )}
        style={{ "--editor-min-h": `${minHeight}px` } as React.CSSProperties}
      />
    </div>
  );
}
