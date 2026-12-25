// Clean, lightweight inline SVG icons for the PocketGuru EdTech UI.

export function LogoMark({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pgLogoGrad" x1="0" y1="0" x2="36" y2="36">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="10" fill="url(#pgLogoGrad)" />
      <path
        d="M18 9.5L7.5 14.5L18 19.5L28.5 14.5L18 9.5Z"
        fill="#ffffff"
      />
      <path
        d="M11.5 17.5V22.5C11.5 22.5 14.2 25.2 18 25.2C21.8 25.2 24.5 22.5 24.5 22.5V17.5L18 20.6L11.5 17.5Z"
        fill="#e0e7ff"
      />
      <path
        d="M27.5 15.2V22.2"
        stroke="#ffffff"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="27.5" cy="23.2" r="1.4" fill="#ddd6fe" />
    </svg>
  );
}

export function SearchIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20L16.2 16.2" />
    </svg>
  );
}

export function MenuIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7H20" />
      <path d="M4 12H20" />
      <path d="M4 17H20" />
    </svg>
  );
}

export function CloseIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6L18 18" />
      <path d="M18 6L6 18" />
    </svg>
  );
}

export function StarIcon({ size = 15, filled = true }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "#f59e0b" : "none"} stroke="#f59e0b" strokeWidth="1.8" aria-hidden="true">
      <path d="M12 3.2L14.7 8.7L20.8 9.6L16.4 13.9L17.4 20L12 17.1L6.6 20L7.6 13.9L3.2 9.6L9.3 8.7L12 3.2Z" strokeLinejoin="round" />
    </svg>
  );
}

export function ClockIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7V12L15.5 14" />
    </svg>
  );
}

export function UsersIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 19C3 16 5.7 13.5 9 13.5C12.3 13.5 15 16 15 19" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M17 13.5C19.3 13.5 21 15.3 21 17.8" />
    </svg>
  );
}

export function CategoryIcon({ name, size = 24 }) {
  switch (name) {
    case "web":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M3 9H21" />
          <path d="M9.5 14L7.5 15.5L9.5 17" />
          <path d="M14.5 14L16.5 15.5L14.5 17" />
        </svg>
      );
    case "programming":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 7L3 12L8 17" />
          <path d="M16 7L21 12L16 17" />
          <path d="M13.5 5L10.5 19" />
        </svg>
      );
    case "ai":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="7" y="7" width="10" height="10" rx="2" />
          <path d="M10 10H14V14H10Z" />
          <path d="M9 3V7M15 3V7M9 17V21M15 17V21M3 9H7M3 15H7M17 9H21M17 15H21" />
        </svg>
      );
    case "data":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19H20" />
          <rect x="6" y="12" width="3" height="7" rx="1" />
          <rect x="11" y="8" width="3" height="11" rx="1" />
          <rect x="16" y="5" width="3" height="14" rx="1" />
        </svg>
      );
    case "design":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3L19 10L12 17L5 10L12 3Z" />
          <path d="M5 17L9 21H15L19 17" />
        </svg>
      );
    case "cyber":
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3L5 6V11.5C5 16 8.1 19.7 12 21C15.9 19.7 19 16 19 11.5V6L12 3Z" />
          <path d="M9.5 12.2L11.2 13.9L14.8 10.3" />
        </svg>
      );
  }
}

export function FeatureIcon({ name, size = 24 }) {
  switch (name) {
    case "pace":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7V12L15 15" />
        </svg>
      );
    case "expert":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 4L3 8.5L12 13L21 8.5L12 4Z" />
          <path d="M6 10.5V16C6 16 8.7 18.5 12 18.5C15.3 18.5 18 16 18 16V10.5" />
        </svg>
      );
    case "interactive":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 2L4 14H11L10 22L20 10H13L13 2Z" />
        </svg>
      );
    case "certificate":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="9" r="5" />
          <path d="M8.5 13.5L7 21L12 18.5L17 21L15.5 13.5" />
        </svg>
      );
    case "progress":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 17L9 12L13 15L20 7" />
          <path d="M15 7H20V12" />
        </svg>
      );
    case "affordable":
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2V22" />
          <path d="M16.5 6.5C16.5 4.8 14.5 4 12 4C9.5 4 7.5 5 7.5 7C7.5 11 16.5 10 16.5 14.5C16.5 16.8 14.5 18 12 18C9.2 18 7.5 16.8 7.5 15" />
        </svg>
      );
  }
}

export function SocialIcon({ name, size = 18 }) {
  switch (name) {
    case "github":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.58 2 12.22c0 4.5 2.87 8.32 6.84 9.67.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.72-2.78.62-3.37-1.36-3.37-1.36-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.62.07-.62 1 .07 1.53 1.05 1.53 1.05.9 1.56 2.35 1.11 2.92.85.09-.66.35-1.11.63-1.36-2.22-.26-4.56-1.13-4.56-5.04 0-1.11.39-2.02 1.03-2.73-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.04A9.36 9.36 0 0112 6.8c.85 0 1.71.12 2.51.34 1.91-1.31 2.75-1.04 2.75-1.04.55 1.41.2 2.45.1 2.71.64.71 1.03 1.62 1.03 2.73 0 3.92-2.34 4.78-4.57 5.03.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.59.69.49A10.22 10.22 0 0022 12.22C22 6.58 17.52 2 12 2z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5C4.14 3.5 3.25 4.39 3.25 5.5C3.25 6.6 4.14 7.5 5.25 7.5C6.35 7.5 7.25 6.6 7.25 5.5C7.25 4.39 6.35 3.5 5.25 3.5ZM20.44 13.02C20.44 9.88 18.76 8.22 16.09 8.22C14.31 8.22 13.28 9.2 12.78 9.96V8.5H9.41C9.46 9.48 9.41 19.5 9.41 19.5H12.78V13.36C12.78 13.02 12.81 12.69 12.91 12.45C13.18 11.78 13.79 11.09 14.83 11.09C16.19 11.09 17.07 12.12 17.07 13.63V19.5H20.44V13.02Z" />
        </svg>
      );
    case "youtube":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M21.58 7.19C21.35 6.32 20.67 5.64 19.81 5.41C18.25 5 12 5 12 5C12 5 5.75 5 4.19 5.41C3.33 5.64 2.65 6.32 2.42 7.19C2 8.75 2 12 2 12C2 12 2 15.25 2.42 16.81C2.65 17.68 3.33 18.36 4.19 18.59C5.75 19 12 19 12 19C12 19 18.25 19 19.81 18.59C20.67 18.36 21.35 17.68 21.58 16.81C22 15.25 22 12 22 12C22 12 22 8.75 21.58 7.19ZM10 15V9L15.2 12L10 15Z" />
        </svg>
      );
    case "mail":
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 7L12 13L21 7" />
        </svg>
      );
  }
}
