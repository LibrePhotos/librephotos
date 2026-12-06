import React from "react";
import { EmptyState, type EmptyStateProps } from "../common/EmptyState";
import { useListPreparation } from "./useListPreparation";

export function LibraryEmptyState(props: EmptyStateProps) {
  const preparing = useListPreparation({ isEmpty: true, fillsByItself: false });
  return <EmptyState {...(preparing ?? props)} />;
}
