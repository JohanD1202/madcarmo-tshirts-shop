export default function FacebookIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M29 16c0-7.18-5.82-13-13-13S3 8.82 3 16c0 6.49 4.756 11.87 10.969 12.85V19.71h-3.301V16h3.301v-2.825c0-3.259 1.941-5.061 4.913-5.061 1.423 0 2.912.254 2.912.254v3.2h-1.64c-1.616 0-2.12 1.003-2.12 2.032V16h3.609l-.577 3.71h-3.032v9.14C24.244 27.87 29 22.49 29 16Z" />
    </svg>
  )
}
