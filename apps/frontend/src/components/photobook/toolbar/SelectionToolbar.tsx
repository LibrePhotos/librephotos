import type { ReactNode } from "react";

export function SelectionToolbar({ compact = false }: Readonly<{ compact?: boolean }>): ReactNode {
  return <div data-compact={compact} />;
}
