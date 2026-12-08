import { Check, Copy } from "lucide-react";
import { AnimatePresence, m as motion } from "motion/react";
import { useState } from "react";
import { Button, type ButtonProps } from "./button";
import { toast } from "./toaster";
import { Tooltip } from "./tooltip";

export async function copyText(text: string, label = "已复制") {
  if (await writeClipboard(text)) {
    toast.success(label);
    return true;
  }
  toast.error("复制失败，请手动选择复制");
  return false;
}

async function writeClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // No user gesture or permission denied; try the legacy path below.
    }
  }
  // Older mobile webviews (Android WebView, in-app browsers) lack the async
  // clipboard API. Copy is inherently imperative, so a throwaway textarea is
  // the standard execCommand fallback; it never enters the React tree.
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  try {
    area.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(area);
  }
}

export function CopyButton({
  value,
  label = "复制",
  toastLabel,
  size = "icon-sm",
  variant = "ghost",
  children,
  ...props
}: Omit<ButtonProps, "value" | "onClick"> & { value: string; label?: string; toastLabel?: string }) {
  const [done, setDone] = useState(false);
  const onClick = async () => {
    if (await copyText(value, toastLabel ?? `${label}成功`)) {
      setDone(true);
      setTimeout(() => setDone(false), 1400);
    }
  };
  const icon = (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={done ? "done" : "copy"}
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.6, opacity: 0 }}
        transition={{ duration: 0.12 }}
        className="grid place-items-center"
      >
        {done ? <Check className="text-signal" /> : <Copy />}
      </motion.span>
    </AnimatePresence>
  );
  if (children) {
    return (
      <Button size={size === "icon-sm" ? "sm" : size} variant={variant} onClick={onClick} {...props}>
        {icon}
        {children}
      </Button>
    );
  }
  return (
    <Tooltip content={label}>
      <Button size={size} variant={variant} onClick={onClick} aria-label={label} {...props}>
        {icon}
      </Button>
    </Tooltip>
  );
}
