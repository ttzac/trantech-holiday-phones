import { getClientByToken } from "@/lib/store";
import Form from "./Form";
export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await getClientByToken(token.slice(0, 64));
  if (!c) return <><div className="top"><div className="in"><div className="brand">TranTech Computers</div><h1>This link isn&apos;t valid</h1></div></div>
    <main><div className="card"><p>It may have expired or been mistyped. Please call us on <b>07 4837 1201</b> and we&apos;ll send a fresh one.</p></div></main></>;
  return <><div className="top"><div className="in"><div className="brand">TranTech Computers</div><h1>Christmas phone message for {c.name}</h1>
    <p>Tell us when you&apos;re closed and what callers should hear. It takes about two minutes — we&apos;ll do the rest.</p></div></div>
    <main><Form token={token} company={c.name} /></main></>;
}
