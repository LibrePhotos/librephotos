declare module "@theme-original/SearchBar" {
  import type { ReactNode } from "react";

  export type SearchBarProps = { handleSearchBarToggle?: (expanded: boolean) => void };

  export default function SearchBar(props: SearchBarProps): ReactNode;
}
