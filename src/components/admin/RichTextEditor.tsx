import { useEffect, useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Color from "@tiptap/extension-color";
import TextStyle from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import Link from "@tiptap/extension-link";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Palette,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { uploadImage } from "@/lib/storage";
import { editableContent, sanitizeHtml } from "@/lib/html";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const COLORS = [
  "#111827",
  "#374151",
  "#6b7280",
  "#b91c1c",
  "#ea580c",
  "#d97706",
  "#15803d",
  "#0f766e",
  "#1d4ed8",
  "#6d28d9",
  "#be185d",
  "#ffffff",
];

type Props = {
  id?: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minHeight?: number;
  className?: string;
};

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn("h-8 w-8 shrink-0", active && "bg-accent text-accent-foreground")}
    >
      {children}
    </Button>
  );
}

function Divider() {
  return <span className="mx-1 h-6 w-px shrink-0 bg-border" />;
}

export function RichTextEditor({
  id,
  value,
  onChange,
  placeholder = "Ürün açıklamasını yazın…",
  disabled,
  minHeight = 220,
  className,
}: Props) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [uploading, setUploading] = useState(false);
  const [sourceMode, setSourceMode] = useState(false);
  const [sourceValue, setSourceValue] = useState("");
  const [colorOpen, setColorOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit,
      Underline,
      TextStyle,
      Color,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Image.configure({ allowBase64: false, inline: false }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: "noopener noreferrer nofollow" },
      }),
    ],
    content: editableContent(value),
    editorProps: {
      attributes: {
        class:
          "prose-editor min-h-[var(--editor-min-h)] max-w-none px-4 py-3 text-sm leading-relaxed focus:outline-none",
      },
    },
    onUpdate: ({ editor: ed }) => onChangeRef.current(ed.getHTML()),
  });

  useEffect(() => {
    if (!editor) return;
    const current = editableContent(value);
    if (current !== editor.getHTML()) {
      editor.commands.setContent(current, false);
    }
  }, [value, editor]);

  useEffect(() => {
    if (editor) editor.setEditable(!disabled);
  }, [disabled, editor]);

  function guard(run: () => void) {
    if (!editor || disabled) return;
    run();
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length || !editor) return;
    setUploading(true);
    try {
      const urls = await Promise.all(
        Array.from(files).map((file) => uploadImage(file, "products")),
      );
      for (const url of urls) editor.chain().focus().setImage({ src: url }).run();
      setSourceMode(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Görsel yüklenemedi");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function addImageFromUrl() {
    if (!editor) return;
    const url = window.prompt("Görsel adresi (https://…)");
    if (!url) return;
    if (!/^https?:\/\//i.test(url.trim())) {
      toast.error("Geçerli bir http(s) adresi girin");
      return;
    }
    editor.chain().focus().setImage({ src: url.trim() }).run();
    setSourceMode(false);
  }

  function enterSourceMode() {
    if (!editor) return;
    setSourceValue(editor.getHTML());
    setSourceMode(true);
  }

  function applySource() {
    if (!editor) return;
    const clean = sanitizeHtml(sourceValue);
    editor.commands.setContent(clean, false);
    onChangeRef.current(clean);
    setSourceMode(false);
  }

  function applyLink() {
    if (!editor) return;
    const url = linkUrl.trim();
    if (!url) {
      editor.chain().focus().unsetLink().run();
    } else {
      const href = /^(https?:|mailto:|tel:)/i.test(url) ? url : `https://${url}`;
      editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    }
    setLinkOpen(false);
    setLinkUrl("");
  }

  const headingValue = editor?.isActive("heading", { level: 2 })
    ? "h2"
    : editor?.isActive("heading", { level: 3 })
      ? "h3"
      : "p";

  const tableActive = editor?.isActive("table") ?? false;

  return (
    <div id={id} className={cn("overflow-hidden rounded-md border bg-card", className)}>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => onFiles(event.target.files)}
      />

      <div className="flex flex-wrap items-center gap-1 border-b bg-muted/40 p-1.5">
        {sourceMode ? (
          <>
            <span className="px-2 text-xs font-medium text-muted-foreground">HTML kaynak modu</span>
            <div className="ml-auto flex gap-1">
              <Button type="button" size="sm" onClick={applySource} disabled={disabled}>
                Uygula
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSourceMode(false)}>
                İptal
              </Button>
            </div>
          </>
        ) : (
          <>
            <Select
              value={headingValue}
              onValueChange={(next) =>
                guard(() => {
                  if (!editor) return;
                  if (next === "p") editor.chain().focus().setParagraph().run();
                  else
                    editor
                      .chain()
                      .focus()
                      .toggleHeading({ level: next === "h2" ? 2 : 3 })
                      .run();
                })
              }
            >
              <SelectTrigger className="h-8 w-28 text-xs" aria-label="Başlık seviyesi">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="p">Paragraf</SelectItem>
                <SelectItem value="h2">Başlık 2</SelectItem>
                <SelectItem value="h3">Başlık 3</SelectItem>
              </SelectContent>
            </Select>

            <Divider />

            <ToolButton
              label="Kalın"
              active={editor?.isActive("bold")}
              onClick={() => guard(() => editor?.chain().focus().toggleBold().run())}
            >
              <Bold />
            </ToolButton>
            <ToolButton
              label="İtalik"
              active={editor?.isActive("italic")}
              onClick={() => guard(() => editor?.chain().focus().toggleItalic().run())}
            >
              <Italic />
            </ToolButton>
            <ToolButton
              label="Altı çizili"
              active={editor?.isActive("underline")}
              onClick={() => guard(() => editor?.chain().focus().toggleUnderline().run())}
            >
              <UnderlineIcon />
            </ToolButton>
            <ToolButton
              label="Üstü çizili"
              active={editor?.isActive("strike")}
              onClick={() => guard(() => editor?.chain().focus().toggleStrike().run())}
            >
              <Strikethrough />
            </ToolButton>

            <Popover open={colorOpen} onOpenChange={setColorOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="Metin rengi"
                  aria-label="Metin rengi"
                  className="h-8 w-8"
                >
                  <Palette />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-56 p-3" align="start">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Kurumsal palet</p>
                <div className="mb-3 grid grid-cols-6 gap-1.5">
                  {COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Renk ${color}`}
                      onClick={() => {
                        guard(() => editor?.chain().focus().setColor(color).run());
                        setColorOpen(false);
                      }}
                      className="h-6 w-6 rounded border"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Özel renk seç"
                    className="h-8 w-10 cursor-pointer rounded border bg-transparent"
                    onChange={(event) =>
                      guard(() => editor?.chain().focus().setColor(event.target.value).run())
                    }
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      guard(() => editor?.chain().focus().unsetColor().run());
                      setColorOpen(false);
                    }}
                  >
                    Rengi kaldır
                  </Button>
                </div>
              </PopoverContent>
            </Popover>

            <Divider />

            <ToolButton
              label="Sola hizala"
              active={editor?.isActive({ textAlign: "left" })}
              onClick={() => guard(() => editor?.chain().focus().setTextAlign("left").run())}
            >
              <AlignLeft />
            </ToolButton>
            <ToolButton
              label="Ortala"
              active={editor?.isActive({ textAlign: "center" })}
              onClick={() => guard(() => editor?.chain().focus().setTextAlign("center").run())}
            >
              <AlignCenter />
            </ToolButton>
            <ToolButton
              label="Sağa hizala"
              active={editor?.isActive({ textAlign: "right" })}
              onClick={() => guard(() => editor?.chain().focus().setTextAlign("right").run())}
            >
              <AlignRight />
            </ToolButton>

            <Divider />

            <ToolButton
              label="Madde işaretli liste"
              active={editor?.isActive("bulletList")}
              onClick={() => guard(() => editor?.chain().focus().toggleBulletList().run())}
            >
              <List />
            </ToolButton>
            <ToolButton
              label="Numaralı liste"
              active={editor?.isActive("orderedList")}
              onClick={() => guard(() => editor?.chain().focus().toggleOrderedList().run())}
            >
              <ListOrdered />
            </ToolButton>
            <ToolButton
              label="Alıntı / vurgu"
              active={editor?.isActive("blockquote")}
              onClick={() => guard(() => editor?.chain().focus().toggleBlockquote().run())}
            >
              <Quote />
            </ToolButton>

            <Divider />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="Tablo"
                  aria-label="Tablo"
                  className={cn("h-8 w-8", tableActive && "bg-accent text-accent-foreground")}
                >
                  <Table2 />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuLabel>Tablo ekle</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() =>
                    guard(() =>
                      editor
                        ?.chain()
                        .focus()
                        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                        .run(),
                    )
                  }
                >
                  3 × 3 tablo ekle
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={!tableActive}
                  onClick={() => guard(() => editor?.chain().focus().addRowBefore().run())}
                >
                  Üstüne satır ekle
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!tableActive}
                  onClick={() => guard(() => editor?.chain().focus().addRowAfter().run())}
                >
                  Altına satır ekle
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!tableActive}
                  onClick={() => guard(() => editor?.chain().focus().addColumnBefore().run())}
                >
                  Sola sütun ekle
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!tableActive}
                  onClick={() => guard(() => editor?.chain().focus().addColumnAfter().run())}
                >
                  Sağa sütun ekle
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={!tableActive}
                  onClick={() => guard(() => editor?.chain().focus().deleteRow().run())}
                >
                  Satırı sil
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!tableActive}
                  onClick={() => guard(() => editor?.chain().focus().deleteColumn().run())}
                >
                  Sütunu sil
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!tableActive}
                  className="text-destructive"
                  onClick={() => guard(() => editor?.chain().focus().deleteTable().run())}
                >
                  Tabloyu sil
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Divider />

            <ToolButton
              label="Bilgisayardan görsel ekle"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
            </ToolButton>
            <ToolButton label="URL'den görsel ekle" onClick={addImageFromUrl}>
              <Link2 />
            </ToolButton>

            <Popover
              open={linkOpen}
              onOpenChange={(open) => {
                setLinkOpen(open);
                if (open) setLinkUrl(editor?.getAttributes("link").href ?? "");
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="Bağlantı"
                  aria-label="Bağlantı"
                  className={cn(
                    "h-8 w-8",
                    editor?.isActive("link") && "bg-accent text-accent-foreground",
                  )}
                >
                  <Link2 />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-64 p-3" align="start">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Bağlantı adresi</p>
                <Input
                  value={linkUrl}
                  onChange={(event) => setLinkUrl(event.target.value)}
                  placeholder="https://ornek.com"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      applyLink();
                    }
                  }}
                />
                <div className="mt-2 flex gap-2">
                  <Button type="button" size="sm" className="flex-1" onClick={applyLink}>
                    Uygula
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      guard(() => editor?.chain().focus().unsetLink().run());
                      setLinkOpen(false);
                    }}
                  >
                    <Unlink />
                  </Button>
                </div>
              </PopoverContent>
            </Popover>

            <Divider />

            <ToolButton
              label="Geri al"
              disabled={!editor?.can().undo()}
              onClick={() => guard(() => editor?.chain().focus().undo().run())}
            >
              <Undo2 />
            </ToolButton>
            <ToolButton
              label="Yinele"
              disabled={!editor?.can().redo()}
              onClick={() => guard(() => editor?.chain().focus().redo().run())}
            >
              <Redo2 />
            </ToolButton>

            <div className="ml-auto flex gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={enterSourceMode}
                disabled={disabled}
              >
                <Code2 /> HTML
              </Button>
            </div>
          </>
        )}
      </div>

      {sourceMode ? (
        <Textarea
          value={sourceValue}
          onChange={(event) => setSourceValue(event.target.value)}
          spellCheck={false}
          style={{ minHeight }}
          className="rounded-none border-0 font-mono text-xs focus-visible:ring-0"
        />
      ) : (
        <div
          className="relative"
          style={{ ["--editor-min-h" as string]: `${minHeight}px` }}
          onClick={() => editor?.chain().focus().run()}
        >
          <EditorContent editor={editor} />
          {!value && editor?.isEmpty && (
            <span className="pointer-events-none absolute px-4 py-3 text-sm text-muted-foreground">
              {placeholder}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export type { Editor };
