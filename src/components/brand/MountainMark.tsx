type MountainMarkProps = {
  className?: string;
};

export function MountainMark({ className }: MountainMarkProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 42 42"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect fill="#dfe6d9" height="42" rx="14" width="42" />
      <path d="M8 29.5 17.2 17l4.2 5.2 4.1-6.7L34 29.5H8Z" fill="#78917a" />
      <path d="m14 29.5 7-9.1 6.2 9.1H14Z" fill="#f6f5ef" />
      <path d="M7.5 32.5h27" stroke="#506c57" strokeLinecap="round" strokeWidth="1.3" />
      <circle cx="30" cy="11" fill="#c69461" r="2.5" />
      <circle cx="10" cy="11" fill="#78917a" r=".8" />
      <circle cx="13" cy="11" fill="#78917a" r=".8" />
    </svg>
  );
}
