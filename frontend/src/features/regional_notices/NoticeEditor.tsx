import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import HardBreak from "@tiptap/extension-hard-break";
import { Image } from "@tiptap/extension-image";
import { UndoRedo } from "@tiptap/extensions";
import type { NoticeImage } from "./api";
import { bodyParts } from "./NoticeBody";

const LineBreak = HardBreak.extend({
  addKeyboardShortcuts() {
    return { ...this.parent?.(), Enter: () => this.editor.commands.setHardBreak() };
  },
});

function textNodes(text: string): JSONContent[] {
  return text.split(/(\r\n?|\n)/).filter(Boolean).map(value =>
    /^[\r\n]/.test(value) ? { type: "hardBreak" } : { type: "text", text: value });
}

export default function NoticeEditor({ content, images, disabled, onChange }: {
  content: string;
  images: NoticeImage[];
  disabled: boolean;
  onChange: (content: string, images: NoticeImage[]) => void;
}) {
  const [error, setError] = useState("");
  const [initial] = useState(() => bodyParts(content, images).flatMap(part =>
    typeof part === "string" ? textNodes(part) : [{ type: "image", attrs: { src: part.src, alt: "공지 사진" } }]));
  // Keep preview URLs alive for undo until the form closes.
  const previews = useRef(new Map<string, File>());
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [Document, Paragraph, Text, LineBreak, Image.configure({ inline: true }), UndoRedo],
    content: { type: "doc", content: [{ type: "paragraph", content: initial }] },
    editorProps: {
      attributes: { role: "textbox", "aria-label": "작업 내용", "aria-multiline": "true", "aria-required": "true" },
      handleDrop: () => true,
      handlePaste(view, event) {
        const data = event.clipboardData;
        if (!data || !view.editable) return true;
        const files = Array.from(data.files).filter(file => file.type.startsWith("image/"));
        setError("");
        if (files.some(file => !/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024)) {
          setError("사진은 한 장당 5MB 이하의 PNG, JPEG, GIF, WebP만 가능합니다.");
          return true;
        }
        const nodes = files.length ? files.map(file => {
          const src = URL.createObjectURL(file);
          previews.current.set(src, file);
          return { type: "image", attrs: { src, alt: file.name } };
        }) : textNodes(data.getData("text/plain"));
        if (nodes.length) {
          const { state } = view;
          view.dispatch(state.tr.replaceWith(state.selection.from, state.selection.to,
            nodes.map(node => state.schema.nodeFromJSON(node))).scrollIntoView());
        }
        return true;
      },
    },
    onUpdate({ editor }) {
      let text = "";
      let offset = 0;
      const next: NoticeImage[] = [];
      editor.state.doc.forEach((paragraph, _, index) => {
        if (index) { text += "\n"; offset++; }
        paragraph.forEach(node => {
          if (node.type.name === "image") {
            const src = node.attrs.src;
            const saved = images.find(image => image.src === src);
            next.push({ src, offset, id: saved?.id, file: previews.current.get(src) });
          } else {
            const value = node.text ?? "\n";
            text += value;
            offset += Array.from(value).length;
          }
        });
      });
      onChange(text, next);
    },
  });
  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((_, src) => URL.revokeObjectURL(src));
  }, []);

  return <>
    <EditorContent className="notice-body-editor" editor={editor} />
    <small>사진을 복사해 본문에 붙여넣을 수 있습니다. 한 장당 최대 5MB</small>
    {error && <p role="alert">{error}</p>}
  </>;
}
