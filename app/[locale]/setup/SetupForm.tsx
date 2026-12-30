"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { FACILITY_CATEGORIES, RMA_TYPES, proposedRmaType, type FacilityCategory } from "@/lib/rma/facility";

const CATEGORY_LABELS: Record<FacilityCategory, string> = {
  general_hospital: "General hospital",
  central_hospital: "Central hospital",
  regional_hospital: "Regional hospital",
  district_hospital: "District hospital",
  cma: "Sub-divisional medical centre (CMA)",
  csi: "Integrated health centre (CSI)",
  other: "Other",
};

const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-400";

export function SetupForm({ locale }: { locale: string }) {
  const router = useRouter();
  const [orgName, setOrgName] = useState("");
  const [facilityCategory, setFacilityCategory] = useState<FacilityCategory | "">("");
  const [rmaType, setRmaType] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v1/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgName, facilityCategory, rmaType, fullName, email, password, confirmPassword, clientSecret }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload?.error || "Setup failed.");
        setIsSubmitting(false);
        return;
      }
      // Hard navigation to login — a fresh page load is simplest here and
      // avoids any stale client-side auth state from before setup existed.
      window.location.href = `/${locale}/login`;
    } catch {
      setError("An unexpected error occurred.");
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="text-sm text-red-600 bg-red-50 p-3 rounded border border-red-200">{error}</div>
      )}

      <div className="space-y-2">
        <Label htmlFor="orgName">Organization name</Label>
        <Input id="orgName" value={orgName} onChange={(e) => setOrgName(e.target.value)} required />
      </div>

      <div className="space-y-2">
        <Label htmlFor="facilityCategory">Facility category (Ministry of Health)</Label>
        <select
          id="facilityCategory"
          value={facilityCategory}
          onChange={(e) => {
            const category = e.target.value as FacilityCategory | "";
            setFacilityCategory(category);
            setRmaType(category ? proposedRmaType(category) ?? "" : "");
          }}
          className={selectClass}
        >
          <option value="">Decide later</option>
          {FACILITY_CATEGORIES.map((category) => (
            <option key={category} value={category}>{CATEGORY_LABELS[category]}</option>
          ))}
        </select>
      </div>

      {facilityCategory && (
        <div className="space-y-2">
          <Label htmlFor="rmaType">Monthly activity report (RMA)</Label>
          <select id="rmaType" value={rmaType} onChange={(e) => setRmaType(e.target.value)} className={selectClass} required>
            <option value="">Choose…</option>
            {RMA_TYPES.map((type) => (
              <option key={type} value={type}>{type.toUpperCase().replace("RMA", "RMA ")}</option>
            ))}
          </select>
          <p className="text-xs text-slate-500">Proposed from the category. Change it if your health district requires another one.</p>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="fullName">Your full name</Label>
        <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <PasswordInput
          id="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={12}
          required
        />
        <p className="text-xs text-slate-500">At least 12 characters.</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <PasswordInput
          id="confirmPassword"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          minLength={12}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="clientSecret">Site secret</Label>
        <Input
          id="clientSecret"
          value={clientSecret}
          onChange={(e) => setClientSecret(e.target.value)}
          className="font-mono"
          required
        />
        <p className="text-xs text-slate-500">
          The secret you received when this site&apos;s license was activated.
        </p>
      </div>

      <Button type="submit" disabled={isSubmitting} className="w-full">
        {isSubmitting ? "Creating account…" : "Create organization"}
      </Button>
    </form>
  );
}
