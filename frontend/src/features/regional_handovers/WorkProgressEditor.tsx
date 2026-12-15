import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Image } from "@tiptap/extension-image";
import { Table, TableKit } from "@tiptap/extension-table";
import type { Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { EditorContent, Extension, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

import ErrorMessage from "../../shared/components/ErrorMessage";
import { errorMessage } from "../../shared/errors";
import { uploadWorkProgressImage } from "./api";
import { workProgressTitle } from "./WorkProgressDocument";

const tableSize = {
  width: { min: 20, max: 100, unit: "%", initial: 100 },
  height: { min: 40, max: 1200, unit: "px", initial: 120 },
};

function boundedSize(text: string, dimension: keyof typeof tableSize) {
  const rule = tableSize[dimension];
  if (!text.trim() || !Number.isFinite(Number(text))) return rule.initial;
  return Math.max(rule.min, Math.min(rule.max, Math.round(Number(text))));
}

const sizes = { small: "작게", normal: "보통", large: "크게" } as const;
type TextSize = keyof typeof sizes;

function listDepth(node: Node, parentDepth = 0): number {
  const depth = parentDepth + Number(node.type.name === "bulletList");
  let maximum = depth;
  node.forEach(child => { maximum = Math.max(maximum, listDepth(child, depth)); });
  return maximum;
}

const progressTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...Object.fromEntries(Object.entries(tableSize).map(([dimension, rule]) => [
        dimension,
        {
          default: rule.initial,
          parseHTML: (table: HTMLElement) => {
            const value = table.style.getPropertyValue(dimension);
            return value.endsWith(rule.unit)
              ? boundedSize(value.slice(0, -rule.unit.length), dimension as keyof typeof tableSize)
              : rule.initial;
          },
          renderHTML: (attributes: Record<string, number>) => ({
            style: `${dimension}: ${attributes[dimension]}${rule.unit}`,
          }),
        },
      ])),
    };
  },
}).configure({ View: null, renderWrapper: true });

function TableSizeInput({ dimension, label, value, disabled, onChange }: {
  dimension: keyof typeof tableSize;
  label: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const { min, max, unit } = tableSize[dimension];
  function commitOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.currentTarget.blur();
  }
  return <label>{label} ({unit})
    <input type="number" min={min} max={max} defaultValue={value} disabled={disabled}
      onKeyDown={commitOnEnter}
      onBlur={event => {
        const size = boundedSize(event.currentTarget.value, dimension);
        event.currentTarget.value = String(size);
        if (value !== size) onChange(size);
      }} />
  </label>;
}

const documentFormat = Extension.create({
  addGlobalAttributes() {
    return [{
      types: ["paragraph"],
      attributes: {
        size: {
          default: "normal",
          parseHTML: element => {
            const size = element.dataset.size;
            return size === "small" || size === "large" ? size : "normal";
          },
          renderHTML: attrs => attrs.size === "normal" ? {} : { "data-size": attrs.size },
        },
      },
    }];
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      filterTransaction: transaction => !transaction.docChanged || listDepth(transaction.doc) <= 2,
    })];
  },
});

export default function WorkProgressEditor({ month, initial, disabled, onChange, onUploadState }: {
  month: string;
  onUploadState: (uploading: boolean) => void;
  initial: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        blockquote: false, code: false, codeBlock: false, heading: false,
        horizontalRule: false, link: false, orderedList: false, strike: false, underline: false,
      }),
      documentFormat,
      TableKit.configure({ table: false }),
      progressTable,
      Image.configure({ allowBase64: false }),
    ],
    editable: !disabled,
    content: initial,
    editorProps: { attributes: { role: "textbox", "aria-label": `${workProgressTitle} 본문`, "aria-multiline": "true" } },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
  });
  useEffect(() => { editor?.setEditable(!disabled); }, [editor, disabled]);

  const tools = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor) return null;
      const { $from } = editor.state.selection;
      let depth = 0;
      let item: Node | undefined;
      for (let index = 1; index <= $from.depth; index++) {
        const node = $from.node(index);
        if (node.type.name === "bulletList") depth++;
        if (node.type.name === "listItem") item = node;
      }
      return {
        size: (editor.getAttributes("paragraph").size ?? "normal") as TextSize,
        table: editor.isActive("table") ? editor.getAttributes("table") as { width: number; height: number } : null,
        bold: editor.isActive("bold"),
        italic: editor.isActive("italic"),
        list: depth > 0,
        canIndent: depth === 1 && !!item && listDepth(item) === 0 && editor.can().sinkListItem("listItem"),
        canOutdent: depth > 0 && editor.can().liftListItem("listItem"),
      };
    },
  });

  async function insertImage(file?: File) {
    if (!file || !editor || uploading) return;
    setImageError("");
    setUploading(true);
    onUploadState(true);
    try {
      const image = await uploadWorkProgressImage(month, file);
      editor.chain().focus().setImage({ src: image.url, alt: image.original_name }).run();
    } catch (cause) {
      setImageError(errorMessage(cause));
    } finally {
      setUploading(false);
      onUploadState(false);
      if (input.current) input.current.value = "";
    }
  }

  return <div className="work-progress-editor">
    <div className="work-progress-toolbar" role="group" aria-label="본문 서식">
      <label>글자 크기
        <select value={tools?.size ?? "normal"} disabled={disabled || !tools}
          onChange={event => editor?.chain().focus().updateAttributes("paragraph", { size: event.target.value }).run()}>
          {Object.entries(sizes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <button type="button" aria-pressed={tools?.bold} disabled={disabled || !tools}
        onClick={() => editor?.chain().focus().toggleBold().run()}>굵게</button>
      <button type="button" aria-pressed={tools?.italic} disabled={disabled || !tools}
        onClick={() => editor?.chain().focus().toggleItalic().run()}>기울임</button>
      <button type="button" aria-pressed={tools?.list} disabled={disabled || !tools}
        onClick={() => editor?.chain().focus().toggleBulletList().run()}>▪ 목록</button>
      <button type="button" disabled={disabled || !tools?.canIndent}
        onClick={() => editor?.chain().focus().sinkListItem("listItem").run()}>들여쓰기</button>
      <button type="button" disabled={disabled || !tools?.canOutdent}
        onClick={() => editor?.chain().focus().liftListItem("listItem").run()}>내어쓰기</button>
      <button type="button" disabled={disabled || !tools || !!tools.table}
        onClick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>표 삽입</button>
      <button type="button" disabled={disabled || uploading || !tools} onClick={() => input.current?.click()}>
        {uploading ? "사진 업로드 중…" : "사진 삽입"}
      </button>
      <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/gif,image/webp"
        onChange={event => void insertImage(event.currentTarget.files?.[0])} />
    </div>
    {tools?.table && <div className="work-progress-toolbar work-progress-table-controls" role="group" aria-label="표 설정">
      <TableSizeInput key={`width-${tools.table.width}`} dimension="width" label="가로 너비" value={tools.table.width} disabled={disabled}
        onChange={width => editor?.commands.updateAttributes("table", { width })} />
      <TableSizeInput key={`height-${tools.table.height}`} dimension="height" label="세로 높이" value={tools.table.height} disabled={disabled}
        onChange={height => editor?.commands.updateAttributes("table", { height })} />
      <button type="button" disabled={disabled} onClick={() => editor?.chain().focus().addRowAfter().run()}>행 추가</button>
      <button type="button" disabled={disabled} onClick={() => editor?.chain().focus().addColumnAfter().run()}>열 추가</button>
      <button type="button" disabled={disabled} onClick={() => editor?.chain().focus().deleteRow().run()}>행 삭제</button>
      <button type="button" disabled={disabled} onClick={() => editor?.chain().focus().deleteColumn().run()}>열 삭제</button>
      <button type="button" disabled={disabled} onClick={() => editor?.chain().focus().deleteTable().run()}>표 삭제</button>
    </div>}
    <ErrorMessage message={imageError} />
    <EditorContent editor={editor} className="work-progress-document" />
  </div>;
}
