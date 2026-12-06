"use client";

import {
  useEffect,
  useRef,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";

const DIGIT_COUNT = 6;

type OtpDigitInputProps = {
  idPrefix?: string;
  value: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onChange: (value: string) => void;
  /** Fires once when all digits are present (paste or typing). */
  onComplete?: (value: string) => void;
};

function onlyDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, DIGIT_COUNT);
}

function readClipboardText(event: ClipboardEvent): string {
  const data = event.clipboardData;
  if (!data) return "";
  return (
    data.getData("text/plain") ||
    data.getData("text") ||
    data.getData("Text") ||
    ""
  );
}

export function OtpDigitInput({
  idPrefix = "otp",
  value,
  disabled = false,
  autoFocus = true,
  onChange,
  onComplete,
}: OtpDigitInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const completedRef = useRef<string | null>(null);
  const digits = Array.from({ length: DIGIT_COUNT }, (_, i) => value[i] ?? "");

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const firstEmpty = Math.min(value.length, DIGIT_COUNT - 1);
    inputsRef.current[firstEmpty]?.focus();
  }, [autoFocus, disabled, value.length]);

  // Parent-driven value (setup reveal) should also auto-complete once.
  useEffect(() => {
    if (value.length === DIGIT_COUNT && completedRef.current !== value) {
      completedRef.current = value;
      onComplete?.(value);
      return;
    }
    if (value.length < DIGIT_COUNT) {
      completedRef.current = null;
    }
  }, [value, onComplete]);

  function emitValue(next: string) {
    const normalized = onlyDigits(next);
    onChange(normalized);
    if (normalized.length === DIGIT_COUNT) {
      if (completedRef.current === normalized) return;
      completedRef.current = normalized;
      onComplete?.(normalized);
    } else {
      completedRef.current = null;
    }
  }

  function applyPasteText(raw: string) {
    const pasted = onlyDigits(raw);
    if (!pasted) return false;
    emitValue(pasted);
    const focusAt = Math.min(Math.max(pasted.length - 1, 0), DIGIT_COUNT - 1);
    queueMicrotask(() => {
      inputsRef.current[focusAt]?.focus();
      inputsRef.current[focusAt]?.select();
    });
    return true;
  }

  function handleChange(index: number, event: FormEvent<HTMLInputElement>) {
    const raw = onlyDigits(event.currentTarget.value);
    if (!raw) {
      const next = value.split("");
      next[index] = "";
      emitValue(next.join(""));
      return;
    }

    // Autofill / paste landed in onChange instead of onPaste
    if (raw.length > 1) {
      applyPasteText(raw);
      return;
    }

    const next = value.padEnd(DIGIT_COUNT, " ").split("").slice(0, DIGIT_COUNT);
    next[index] = raw;
    const merged = onlyDigits(next.join(""));
    emitValue(merged);
    if (index < DIGIT_COUNT - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    const isPasteShortcut =
      (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v";

    if (isPasteShortcut) {
      // Let the paste event run; also try async clipboard as a fallback for
      // browsers that swallow paste on maxLength=1 inputs.
      void navigator.clipboard
        ?.readText?.()
        .then((text) => {
          if (text) applyPasteText(text);
        })
        .catch(() => {
          // Permission denied — rely on the native paste event instead.
        });
      return;
    }

    if (event.key === "Backspace") {
      event.preventDefault();
      if (digits[index]) {
        const next = value.split("");
        next[index] = "";
        emitValue(onlyDigits(next.join("")));
        return;
      }
      if (index > 0) {
        const next = value.split("");
        next[index - 1] = "";
        emitValue(onlyDigits(next.join("")));
        inputsRef.current[index - 1]?.focus();
      }
      return;
    }

    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      inputsRef.current[index - 1]?.focus();
      return;
    }

    if (event.key === "ArrowRight" && index < DIGIT_COUNT - 1) {
      event.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    applyPasteText(readClipboardText(event));
  }

  return (
    <div
      className="flex items-center justify-between gap-2 sm:gap-2.5"
      role="group"
      aria-label="One-time verification code"
      onPaste={handlePaste}
    >
      {digits.map((digit, index) => (
        <input
          key={`${idPrefix}-${index}`}
          ref={(el) => {
            inputsRef.current[index] = el;
          }}
          id={index === 0 ? idPrefix : `${idPrefix}-${index}`}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          enterKeyHint="done"
          pattern="\d*"
          // First box allows multi-digit paste/autofill; others stay single-digit.
          maxLength={index === 0 ? DIGIT_COUNT : 1}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${index + 1} of ${DIGIT_COUNT}`}
          onChange={(event) => handleChange(index, event)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          onFocus={(event) => event.currentTarget.select()}
          className="h-12 w-10 rounded-lg border border-slate-300 bg-white text-center text-lg font-semibold text-slate-900 shadow-xs transition focus:border-blue-600 focus:outline-none focus:ring-3 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70 sm:h-12 sm:w-11"
        />
      ))}
    </div>
  );
}

export const OTP_DIGIT_COUNT = DIGIT_COUNT;
