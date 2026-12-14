"use client";

import { useEffect, useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max"> & {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  /** Allow a decimal point (shows the decimal keypad). */
  decimal?: boolean;
};

/**
 * A number box that can be left empty while typing.
 *
 * A box tied straight to a number turns an empty box into 0, so clearing it
 * and typing "150" gives "0150". This one keeps what is typed as text, passes
 * each whole number up as it is typed, and only on leaving the box puts back
 * the number it had before (if left empty) or keeps it within min and max.
 * Use it for every number box whose value lives in React state.
 */
export function NumberInput({ value, onChange, min, max, decimal, onBlur, onFocus, ...rest }: Props) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);
  // The number the box held before typing began: put back if it is left empty.
  const [before, setBefore] = useState(value);

  // Follow changes made elsewhere (e.g. "Fill in the rest") while not typing.
  useEffect(() => {
    if (!editing) setText(String(value));
  }, [value, editing]);

  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));

  return (
    <input
      {...rest}
      type="text"
      inputMode={decimal ? "decimal" : "numeric"}
      pattern={decimal ? "[0-9]*[.]?[0-9]*" : "[0-9]*"}
      autoComplete="off"
      value={text}
      onFocus={(e) => {
        setEditing(true);
        setBefore(value);
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = decimal ? e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1") : e.target.value.replace(/\D/g, "");
        setText(raw);
        const n = Number(raw);
        if (raw !== "" && raw !== "." && Number.isFinite(n)) onChange(n);
      }}
      onBlur={(e) => {
        setEditing(false);
        const n = Number(text);
        const good = text !== "" && text !== "." && Number.isFinite(n) ? clamp(n) : before;
        if (good !== value) onChange(good);
        setText(String(good));
        onBlur?.(e);
      }}
    />
  );
}
