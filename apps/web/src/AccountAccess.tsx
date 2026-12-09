import { useEffect, useState, type FormEvent } from "react";
import App from "./App";
import FamilyEntryScreen from "./FamilyEntryScreen";
import Brand from "./ui/Brand";
import { buildApiUrl } from "./api/client";

type Membership = { id: string; name: string };
type Account = { username: string; families: Membership[] };

async function auth<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch(buildApiUrl(`/api/auth/${path}`), {
    credentials: "same-origin", cache: "no-store",
    ...(data === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : "Não foi possível concluir. Verifica os dados e tenta novamente.");
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export default function AccountAccess() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<"login" | "register" | "family">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function enter(next: Account, auto = true) {
    setAccount(next);
    const stored = localStorage.getItem("nutriflow-family-id");
    const preferred = next.families.find(f => f.id === stored);
    setSelected(auto ? preferred?.id ?? (next.families.length === 1 ? next.families[0]?.id ?? null : null) : null);
    setError("");
    setPassword("");
  }

  useEffect(() => {
    let active = true;
    void auth<{ enabled: boolean }>("status").then(async status => {
      if (!active) return;
      if (status.enabled) {
        const session = await auth<Account>("me").catch(() => null);
        if (!active) return;
        if (session) enter(session);
      }
      setEnabled(status.enabled);
    }).catch(() => { if (active) setError("Não foi possível contactar o servidor. Atualiza a página para tentar novamente."); });
    const expired = () => { setAccount(null); setSelected(null); setError("A sessão terminou. Volta a entrar."); };
    window.addEventListener("nutriflow-session-expired", expired);
    return () => { active = false; window.removeEventListener("nutriflow-session-expired", expired); };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    if (mode === "register" && password !== confirmation) { setError("As palavras-passe não coincidem."); return; }
    setBusy(true);
    try {
      const next = await auth<Account>(mode === "register" ? "register" : "login", {
        username: username.trim(), password,
        ...(mode === "register" ? { family: { name: familyName.trim(), timezone: "Europe/Lisbon" } } : {}),
      });
      enter(next); setMode("login");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Erro ao entrar."); }
    finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true); setError("");
    try { await auth("logout", {}); localStorage.removeItem("nutriflow-family-id"); setAccount(null); setSelected(null); setMode("login"); }
    catch { setError("Não foi possível terminar a sessão. Tenta novamente."); }
    finally { setBusy(false); }
  }

  if (enabled === false) return <App />;
  if (enabled === null) return <main className="entry-screen"><div className="entry-card"><Brand /><p role="status">{error || "A abrir o teu espaço…"}</p></div></main>;
  if (account && selected) return <App key={`${account.username}:${selected}`} accountFamilyId={selected} onChooseFamily={() => { setSelected(null); setMode("login"); }} onLogout={() => { void logout(); }} />;
  if (account && mode === "family") return <FamilyEntryScreen initialFamilyId="" externalError={null} accountMode onCancel={() => setMode("login")} onCreated={family => { void auth<Account>("me").then(next => { enter(next, false); setSelected(family.id); setMode("login"); }).catch(() => { setMode("login"); setError("Não foi possível atualizar as famílias."); }); }} onOpenExisting={() => setMode("login")} />;

  return <main className="entry-screen"><div className="entry-card family-entry-card">
    <Brand />
    {error && <div role="alert" className="error-banner">{error}</div>}
    {account ? <div className="stack">
      <span className="eyebrow">Olá, {account.username}</span><h1>As tuas famílias</h1>
      <p>Escolhe o espaço onde queres entrar.</p>
      {account.families.map(f => <button key={f.id} type="button" className="button secondary large" onClick={() => { localStorage.setItem("nutriflow-family-id", f.id); setSelected(f.id); }}>{f.name} →</button>)}
      {account.families.length === 0 && <p>Ainda não tens famílias associadas a esta conta.</p>}
      <button type="button" className="button primary" onClick={() => setMode("family")}>Criar outra família</button>
      <button type="button" className="button ghost" disabled={busy} onClick={() => { void logout(); }}>Terminar sessão</button>
    </div> : <>
      <div className="segmented-control family-entry-mode">
        <button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>Entrar</button>
        <button type="button" className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); }}>Criar conta e família</button>
      </div>
      <form className="stack" onSubmit={submit}>
        <h1>{mode === "register" ? "Uma conta. A tua família." : "Bem-vindo à tua mesa"}</h1>
        <p>{mode === "register" ? "Cria o acesso e o espaço da família no mesmo passo. Depois adicionas as pessoas." : "Entra para abrir as famílias associadas à tua conta."}</p>
        {mode === "register" && <label className="field"><span>Nome da família</span><input required maxLength={120} value={familyName} onChange={e => setFamilyName(e.target.value)} /></label>}
        <label className="field"><span>Utilizador</span><input required autoComplete="username" maxLength={120} pattern="[a-zA-Z0-9_.@+\-]+" value={username} onChange={e => setUsername(e.target.value)} /></label>
        <label className="field"><span>Palavra-passe{mode === "register" ? " · mínimo de 8 caracteres" : ""}</span><input required type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={mode === "register" ? 8 : 1} maxLength={256} value={password} onChange={e => setPassword(e.target.value)} /></label>
        {mode === "register" && <label className="field"><span>Confirmar palavra-passe</span><input required type="password" autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>}
        <button className="button primary large" disabled={busy} type="submit">{busy ? "A aguardar…" : mode === "register" ? "Criar conta e família" : "Entrar"}</button>
      </form>
    </>}
  </div></main>;
}
