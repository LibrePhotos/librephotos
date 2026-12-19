import React, { type ReactNode } from "react";

export function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function WindowsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M3 5.5 10.5 4.5v7H3zM11.5 4.4 21 3v8.5h-9.5zM3 12.5h7.5v7L3 18.5zM11.5 12.5H21V21l-9.5-1.4z" />
    </svg>
  );
}

export function AppleIcon() {
  return (
    <Icon>
      <path d="M8.286 7.008c-3.216 0-4.286 3.23-4.286 5.92 0 3.229 2.143 8.072 4.286 8.072 1.165-.05 1.799-.538 3.214-.538 1.406 0 1.607.538 3.214.538s4.286-3.229 4.286-5.381c-.03-.011-2.649-.434-2.679-3.23-.02-2.336 2.589-3.165 2.679-3.23-1.096-1.61-2.788-2.13-3.214-2.151-1.113-.087-2.201.538-2.679.538-.504 0-1.607-.538-2.678-.538z" />
      <path d="M12 4a2 2 0 0 0 2-2a2 2 0 0 0-2 2" />
    </Icon>
  );
}

export function LinuxIcon() {
  return (
    <Icon>
      <path d="M9 8.5V6.2a3 3 0 0 1 6 0v2.3c0 2 3 4.2 3 7.7 0 3-2.5 4.8-6 4.8s-6-1.8-6-4.8c0-3.5 3-5.7 3-7.7z" />
      <path d="M10.8 7h.01M13.2 7h.01M10.7 9.2 12 10l1.3-.8M6.3 18 4 20.5h4M17.7 18l2.3 2.5h-4" />
    </Icon>
  );
}

export function ServerIcon() {
  return (
    <Icon>
      <path d="M5 4h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM5 13h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM7 7.5v.01M7 16.5v.01" />
    </Icon>
  );
}

export function SearchIcon() {
  return (
    <Icon>
      <path d="M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M21 21l-6-6" />
    </Icon>
  );
}

export function PictureIcon() {
  return (
    <Icon>
      <path d="M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" />
      <path d="m3 16 5-5c.928-.893 2.072-.893 3 0l5 5" />
      <path d="m14 14 1-1c.928-.893 2.072-.893 3 0l3 3" />
    </Icon>
  );
}

export function PhoneIcon() {
  return (
    <Icon>
      <path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM11 4h2M12 17v.01" />
    </Icon>
  );
}

export function BrowserIcon() {
  return (
    <Icon>
      <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 9h16M7 6.5h.01M10 6.5h.01" />
    </Icon>
  );
}

export function CheckIcon() {
  return (
    <Icon>
      <path d="m5 12 5 5L20 7" />
    </Icon>
  );
}
