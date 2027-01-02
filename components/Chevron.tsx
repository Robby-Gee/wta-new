// Down arrow for expandable sections; flips when its <details class="group"> is open
export function Chevron({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 transition-transform group-open:rotate-180 ${className}`}>
      <path d="M5 8l5 5 5-5" />
    </svg>
  )
}
