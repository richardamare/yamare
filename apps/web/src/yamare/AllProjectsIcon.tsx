// Adapted from krl-gr/upcomputer (MIT). See third-party-licenses/upcomputer.txt.
export function AllProjectsIcon(props: { readonly className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      fillOpacity={0.14}
      aria-hidden="true"
      data-icon="all-projects"
      className={props.className}
    >
      <rect x="1" y="1" width="6" height="6" rx="1.5" />
      <rect x="9" y="1" width="6" height="6" rx="1.5" />
      <rect x="1" y="9" width="6" height="6" rx="1.5" />
      <rect x="9" y="9" width="6" height="6" rx="1.5" />
    </svg>
  );
}
