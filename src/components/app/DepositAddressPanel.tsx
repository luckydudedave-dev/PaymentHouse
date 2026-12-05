import { useState } from "react";
import { Check, Copy, Pencil, X } from "lucide-react";
import { toast } from "sonner";

import { Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/firebase/auth";
import { isValidEthAddress, saveDepositAddress, useDepositAddress } from "@/lib/deposit-address";
import { useIsAdmin } from "@/lib/useIsAdmin";

export function DepositAddressPanel() {
  const { user } = useAuth();
  const isAdmin = useIsAdmin();
  const { address, loading } = useDepositAddress();

  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      const el = document.createElement("textarea");
      el.value = address;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    toast.success("Address copied");
    setTimeout(() => setCopied(false), 2000);
  }

  async function save() {
    if (!user?.uid) return;
    if (!isValidEthAddress(draft)) {
      toast.error("Enter a valid Ethereum address (0x + 40 hex characters).");
      return;
    }
    setSaving(true);
    try {
      await saveDepositAddress(draft, user.uid);
      toast.success("Wallet address updated");
      setEditing(false);
    } catch (e) {
      console.error(e);
      toast.error("Could not save. Check your Firestore permissions.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel title="Ethereum payment information">
      <div className="space-y-3">
        {editing ? (
          <>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !saving) save();
              }}
              placeholder="0x..."
              spellCheck={false}
              autoFocus
              className="h-12 w-full rounded-lg border bg-background px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-primary"
            />
            <div className="flex gap-2">
              <Button onClick={save} disabled={saving || draft.trim() === ""}>
                {saving ? "Saving..." : "Save address"}
              </Button>
              <Button variant="outline" onClick={() => setEditing(false)} disabled={saving}>
                <X className="mr-2 h-4 w-4" />
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-lg border bg-muted/40 p-3 font-mono text-sm break-all">
              {loading ? "Loading..." : (address ?? "No wallet address has been set yet.")}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={copyAddress} disabled={!address}>
                {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                {copied ? "Copied" : "Copy address"}
              </Button>
              {isAdmin && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setDraft(address ?? "");
                    setEditing(true);
                  }}
                >
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit address
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}