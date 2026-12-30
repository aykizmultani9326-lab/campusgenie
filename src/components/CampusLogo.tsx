interface CampusLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function CampusLogo({ size = 'md', className = '' }: CampusLogoProps) {
  const dimensions =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-12 w-12' : 'h-8 w-8';

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-[#1B4332] text-[#FAF9F6] dark:bg-[#2D6A4F] dark:text-[#F2F0EB] ${dimensions} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={size === 'lg' ? 'h-6 w-6' : 'h-4 w-4'}
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
        <path d="m12 6.5 1.1 2.4 2.4 1.1-2.4 1.1L12 13.5l-1.1-2.4L8.5 10l2.4-1.1Z" />
      </svg>
    </div>
  );
}
