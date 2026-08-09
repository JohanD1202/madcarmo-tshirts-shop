export default function TikTokIcon({ size = 24, className }: { size?: number; className?: string }) {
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
      <path d="M23.35 8.66a5.6 5.6 0 0 1-3.27-1.05 5.63 5.63 0 0 1-2.28-3.61h-3.32v16.6a3.3 3.3 0 0 1-5.94 1.98 3.3 3.3 0 0 1 3.63-5.19v-3.36a6.63 6.63 0 0 0-5.66 10.9 6.63 6.63 0 0 0 11.9-4.03V13.1a8.9 8.9 0 0 0 5.2 1.67v-3.32c-.09 0-.17.01-.26.01Z" />
    </svg>
  )
}
