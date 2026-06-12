import type { ReactNode } from "react";
import { useState, useEffect } from "react";

export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <div className="section-title">{children}</div>;
}

export function PrimaryButton({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick?: () => void }) {
  return (
    <button className="primary" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function SecondaryButton({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick?: () => void }) {
  return (
    <button className="secondary" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function GhostButton({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick?: () => void }) {
  return (
    <button className="ghost" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function DangerButton({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick?: () => void }) {
  return (
    <button className="danger" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, message, confirmLabel = "\u5220\u9664", onConfirm, onCancel }: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="modal-actions">
          <GhostButton onClick={onCancel}>\u53D6\u6D88</GhostButton>
          <DangerButton onClick={onConfirm}>{confirmLabel}</DangerButton>
        </div>
      </div>
    </div>
  );
}

interface AccordionProps {
  title: string;
  icon?: string;
  defaultOpen?: boolean;
  badge?: string | number;
  children: ReactNode;
}

export function Accordion({ title, icon, defaultOpen = false, badge, children }: AccordionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`accordion${open ? " open" : ""}`}>
      <div className="accordion-header" onClick={() => setOpen(!open)}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {icon && <span>{icon}</span>}
          <strong style={{ fontSize: 14 }}>{title}</strong>
          {badge !== undefined && <span className="badge">{badge}</span>}
        </div>
        <span className="chevron">▸</span>
      </div>
      <div className="accordion-body">
        {children}
      </div>
    </div>
  );
}
