import React, { useEffect, useState } from "react";
import { Loader2, UserPlus } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { MapView } from "../components/MapView";
import { apiFetch, type Role, type User } from "../lib/api";
import { useAuth } from "../lib/auth";

function parseRoleParam(param: string | null): Role {
  return param?.toUpperCase() === "NGO" ? "NGO" : "DONOR";
}

export function Register() {
  const [searchParams] = useSearchParams();
  const initialRole = parseRoleParam(searchParams.get("role"));

  const [role, setRole] = useState<Role>(initialRole);
  const [name, setName] = useState("");
  const [businessType, setBusinessType] = useState(
    initialRole === "DONOR" ? "bakery" : "Community Kitchen"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: 31.4504,
    lng: 73.135,
  });
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const param = searchParams.get("role");
    if (!param) return;
    const nextRole = parseRoleParam(param);
    setRole(nextRole);
    setBusinessType(nextRole === "DONOR" ? "bakery" : "Community Kitchen");
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>(
        "/auth/register",
        {
          method: "POST",
          body: JSON.stringify({
            role,
            name,
            businessType,
            email,
            password,
            phone: phone || undefined,
            address: address || undefined,
            lat: coords.lat,
            lng: coords.lng,
          }),
        }
      );
      login(res.token, res.user);
      toast.success("Account created! Welcome to FoodLoop.");
      navigate(res.user.role === "DONOR" ? "/donor" : "/ngo");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <div className="fl-box p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h1 className="fl-heading text-4xl sm:text-5xl text-[var(--text-main)]">
            Join the loop
          </h1>
          <p className="text-sm font-medium text-[var(--text-muted)]">
            Choose whether you donate surplus food or collect it for your
            community.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {(["DONOR", "NGO"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRole(r);
                  setBusinessType(
                    r === "DONOR" ? "bakery" : "Community Kitchen"
                  );
                }}
                className={`py-3 px-4 rounded-2xl border-2.5 border-[var(--border-ink)] text-sm font-extrabold transition-all ${
                  role === r
                    ? r === "DONOR"
                      ? "bg-fl-orange text-fl-ink shadow-fl-btn"
                      : "bg-fl-gold text-fl-ink shadow-fl-btn"
                    : "bg-[var(--surface-card)] text-[var(--text-muted)] hover:bg-[var(--surface-sage)]"
                }`}
              >
                {r === "DONOR"
                  ? "Food Donor (Bakery / Shop)"
                  : "NGO / Charity"}
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
                Organization Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={role === "DONOR" ? "Sunrise Bakery" : "Hope NGO"}
                className="fl-input text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
                {role === "DONOR" ? "Business Type" : "Charity Type"}
              </label>
              <input
                type="text"
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
                placeholder={
                  role === "DONOR" ? "bakery, restaurant" : "shelter"
                }
                className="fl-input text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="fl-input text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
                Password (min 6 chars)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="fl-input text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
                Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+92-300-1234567"
                className="fl-input text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
                Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="D Ground, Faisalabad"
                className="fl-input text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide">
              <span>Click map to set your location</span>
              <span className="font-mono text-[var(--text-muted)]">
                {coords.lat}, {coords.lng}
              </span>
            </div>
            <div className="rounded-2xl overflow-hidden border-2.5 border-[var(--border-ink)]">
              <MapView
                pickerValue={coords}
                onPickLocation={(lat, lng) => setCoords({ lat, lng })}
                heightClass="h-56"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="fl-btn fl-btn-forest w-full text-base"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            Create Account
          </button>
        </form>

        <p className="text-center text-sm font-medium text-[var(--text-muted)]">
          Already registered?{" "}
          <Link
            to={`/login?role=${role}`}
            className="text-fl-forest dark:text-fl-gold font-extrabold underline"
          >
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
