import React, { type ReactNode, useEffect } from "react";
import SearchBar, { type SearchBarProps } from "@theme-original/SearchBar";
import { guardSearchFocus } from "./guardSearchFocus";

export default function SearchBarWrapper(props: SearchBarProps): ReactNode {
  useEffect(() => guardSearchFocus(document), []);
  return <SearchBar {...props} />;
}
