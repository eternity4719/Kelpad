// Kelpad 标志:一株海藻当 </> 中间那道斜杠。和 assets/branding/kelpad.svg 是同一张图
type Props = { size?: number; muted?: boolean };

export function Logo({ size = 28, muted = false }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" style={{ opacity: muted ? 0.35 : 1 }} aria-hidden>
      <defs>
        <linearGradient id="kp-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#134e4a" />
          <stop offset="1" stopColor="#0b1d26" />
        </linearGradient>
        <linearGradient id="kp-kelp" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#059669" />
          <stop offset="1" stopColor="#6ee7b7" />
        </linearGradient>
      </defs>
      <rect x="48" y="48" width="928" height="928" rx="216" fill="url(#kp-bg)" />
      <g fill="none" stroke="#99f6e4" strokeWidth="64" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="318,372 196,512 318,652" />
        <polyline points="706,372 828,512 706,652" />
      </g>
      <path d="M436 812 C 452 690, 560 610, 540 480 C 526 390, 600 320, 600 212" fill="none" stroke="url(#kp-kelp)" strokeWidth="58" strokeLinecap="round" />
      <g fill="url(#kp-kelp)">
        <path d="M478 668 C 400 668, 360 610, 352 560 C 420 566, 472 606, 478 668 Z" />
        <path d="M552 520 C 630 516, 676 462, 686 410 C 616 414, 560 456, 552 520 Z" />
        <path d="M566 356 C 500 352, 462 306, 456 262 C 516 266, 560 300, 566 356 Z" />
      </g>
    </svg>
  );
}
