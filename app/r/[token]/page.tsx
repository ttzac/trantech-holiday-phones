import { getClientByToken } from "@/lib/store";
import Form from "./Form";
export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await getClientByToken(token.slice(0, 64));
  if (!c) return <main><div className="card"><h1>Link not valid</h1><p>This link has expired or is incorrect. Please contact TranTech on 07 4837 1201.</p></div></main>;
  return <main><p className="mut">TranTech Computers</p><h1>Christmas phone message — {c.name}</h1>
    <p className="mut">Tell us when you're closed and what callers should hear. We'll set up the message and automatic time switching on your phone system.</p>
    <Form token={token} company={c.name} /></main>;
}
