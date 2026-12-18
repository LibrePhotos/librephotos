import type { ReactNode } from "react";

export function DownloadPdf({ compact = false }: Readonly<{ compact?: boolean }>): ReactNode {
  return <div data-compact={compact} />;
}
