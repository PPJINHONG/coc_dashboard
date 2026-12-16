import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import Icon from "./Icon";

function selectInputText(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.defaultPrevented || !event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  if (event.key.toLowerCase() !== "a") return;

  const input = event.target;
  const isTextInput = input instanceof HTMLInputElement && /^(text|search|url|tel|email|password)$/.test(input.type);
  if (!isTextInput && !(input instanceof HTMLTextAreaElement)) return;

  event.preventDefault();
  input.select();
}

export default function Modal({
  title,
  children,
  onClose,
  className = "",
  closeOnBackdrop = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  closeOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`report-modal${className ? ` ${className}` : ""}`}
      aria-label={title}
      onKeyDown={selectInputText}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-button borderless"
          onClick={onClose}
          aria-label="닫기"
        >
          <Icon name="close" size={17} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
