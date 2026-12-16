import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";

const RETRY_DELAYS_MS = [450, 1350];

function appendRetryParam(src: string, attempt: number): string {
  if (attempt <= 0) return src;
  const sep = src.includes("?") ? "&" : "?";
  return `${src}${sep}r=${attempt}`;
}

export interface ResilientImgProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "onError"> {
  src: string;
  maxRetries?: number;
  onFinalError?: () => void;
}

/**
 * Image component with lazy loading, async decoding, and exponential-backoff retry
 * to transparently recover from transient GitHub Pages HTTP 503 bursts.
 */
export function ResilientImg({
  src,
  maxRetries = RETRY_DELAYS_MS.length,
  loading = "lazy",
  decoding = "async",
  onFinalError,
  ...rest
}: ResilientImgProps) {
  const [attempt, setAttempt] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setAttempt(0);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [src]);

  const handleError = () => {
    if (attempt < maxRetries) {
      const delay = RETRY_DELAYS_MS[attempt] ?? 1500;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setAttempt((cur) => cur + 1);
      }, delay);
      return;
    }
    onFinalError?.();
  };

  return (
    <img
      {...rest}
      src={appendRetryParam(src, attempt)}
      loading={loading}
      decoding={decoding}
      onError={handleError}
    />
  );
}
