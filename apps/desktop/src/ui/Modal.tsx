import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import "./controls.css";

export function Modal({
  title,
  children,
  actions,
  onClose,
  width = 440,
}: {
  title: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  onClose(): void;
  width?: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      style={{ "--modal-width": `${width}px` } as CSSProperties}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={e => e.stopPropagation()}
      onClick={e => {
        if (e.target === ref.current) onClose();
      }}
    >
      <h2 className="modal-title">{title}</h2>
      <div className="modal-body">{children}</div>
      <div className="modal-actions">{actions}</div>
    </dialog>
  );
}
