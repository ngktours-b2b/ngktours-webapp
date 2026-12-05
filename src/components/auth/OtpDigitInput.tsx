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

  // Keep completedRef in sync when the parent sets value (e.g. setup reveal code).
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

  function setDigitAt(index: number, digit: string) {
    const next = digits.slice();
    next[index] = digit;
    emitValue(next.join(""));
  }

  function handleChange(index: number, event: FormEvent<HTMLInputElement>) {
    const raw = onlyDigits(event.currentTarget.value);
    if (!raw) {
      setDigitAt(index, "");
      return;
    }

    if (raw.length > 1) {
      // Mobile autofill / multi-char input into one box
      const merged = onlyDigits(`${value.slice(0, index)}${raw}`);
      emitValue(merged);
      const focusAt = Math.min(merged.length, DIGIT_COUNT - 1);
      inputsRef.current[focusAt]?.focus();
      return;
    }

    setDigitAt(index, raw);
    if (index < DIGIT_COUNT - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (digits[index]) {
        setDigitAt(index, "");
        return;
      }
      if (index > 0) {
        setDigitAt(index - 1, "");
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

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const pasted = onlyDigits(event.clipboardData.getData("text"));
    if (!pasted) return;
    emitValue(pasted);
    const focusAt = Math.min(pasted.length, DIGIT_COUNT - 1);
    inputsRef.current[focusAt]?.focus();
  }

  return (
    <div
      className="flex items-center justify-between gap-2 sm:gap-2.5"
      role="group"
      aria-label="One-time verification code"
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
          pattern="\d*"
          maxLength={DIGIT_COUNT}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${index + 1} of ${DIGIT_COUNT}`}
          onChange={(event) => handleChange(index, event)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          className="h-12 w-10 rounded-lg border border-slate-300 bg-white text-center text-lg font-semibold text-slate-900 shadow-xs transition focus:border-blue-600 focus:outline-none focus:ring-3 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70 sm:h-12 sm:w-11"
        />
      ))}
    </div>
  );
}

export const OTP_DIGIT_COUNT = DIGIT_COUNT;
