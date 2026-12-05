import { useCallback, useSyncExternalStore } from "react";
import { Eye, EyeOff, type LucideIcon } from "lucide-react";

export type BalanceTone = "primary" | "purple" | "amber" | "green";

export const MASK = "••••••";

const TONES: Record<BalanceTone, { chip: string; bar: string }> = {
  primary: { chip: "bg-primary/10 text-primary", bar: "bg-primary" },
  purple: { chip: "bg-purple-500/10 text-purple-600", bar: "bg-purple-500" },
  amber: { chip: "bg-amber-500/10 text-amber-600", bar: "bg-amber-500" },
  green: { chip: "bg-green-500/10 text-green-600", bar: "bg-green-500" },
};

/* ---- shared show/hide store: every component using the same id stays in sync ---- */

const storageKey = (id: string) => `balance-hidden:${id}`;
const listeners = new Set<() => void>();
const cache = new Map<string, boolean>();

function readHidden(id: string): boolean {
  const cached = cache.get(id);
  if (cached !== undefined) return cached;

  let value = false;
  try {
    value = localStorage.getItem(storageKey(id)) === "1";
  } catch {
    value = false;
  }
  cache.set(id, value);
  return value;
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

/** Returns [hidden, toggle]. Cards and text using the same id change together. */
export function useBalanceHidden(id: string): [boolean, () => void] {
  const hidden = useSyncExternalStore(
    subscribe,
    () => readHidden(id),
    () => false,
  );

  const toggle = useCallback(() => {
    const next = !readHidden(id);
    cache.set(id, next);
    try {
      localStorage.setItem(storageKey(id), next ? "1" : "0");
    } catch {
      // storage unavailable: the toggle still works for this session
    }
    listeners.forEach((listener) => listener());
  }, [id]);

  return [hidden, toggle];
}

/** Small eye button for any section that needs a show/hide control. */
export function BalanceToggle({ id, label }: { id: string; label: string }) {
  const [hidden, toggle] = useBalanceHidden(id);

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={hidden}
      aria-label={hidden ? `Show ${label}` : `Hide ${label}`}
      title={hidden ? "Show balance" : "Hide balance"}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
    >
      {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );
}

type BalanceCardProps = {
  /** Unique per card, used to remember the show/hide choice. */
  id: string;
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  tone?: BalanceTone;
};

export function BalanceCard({
  id,
  label,
  value,
  hint,
  icon: Icon,
  tone = "primary",
}: BalanceCardProps) {
  const [hidden] = useBalanceHidden(id);
  const styles = TONES[tone];

  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <span className={`absolute inset-x-0 top-0 h-1 ${styles.bar}`} aria-hidden="true" />

      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-xl ${styles.chip}`}
          >
            <Icon className="h-5 w-5" />
          </span>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
        </div>

        <BalanceToggle id={id} label={label} />
      </div>

      <p className="mt-4 truncate text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">
        {hidden ? MASK : value}
      </p>

      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}