import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { directoryPublicKey, openDirectoryFile } from "@/lib/directory/crypto";
import { startExportUi } from "../../tools/autotask-export/export-ui.mjs";

// Fictional Autotask responses.
const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
const stub = (async (url: string, init: RequestInit) => {
  const headers = init.headers as Record<string, string>;
  if (headers.Secret !== "s3cret") return new Response("unauthorised", { status: 401 });
  if (url.endsWith("/Companies/entityInformation/fields")) return json({ fields: [] });
  if (url.endsWith("/Companies/query")) return json({ items: [{ id: 1, companyName: "Lorikeet Cafe", isActive: true }], pageDetails: {} });
  if (url.endsWith("/Contacts/query")) return json({ items: [{ id: 2, companyID: 1, firstName: "Zoe", emailAddress: "zoe@lorikeet.example", isActive: 1 }], pageDetails: {} });
  return new Response("not found", { status: 404 });
}) as unknown as typeof fetch;

let ui: { url: string; close: () => Promise<void> };
let origin: string;

beforeAll(async () => {
  ui = await startExportUi({ port: 0, fetchImpl: stub });
  origin = new URL(ui.url).origin;
});
afterAll(() => ui.close());

const body = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ key: directoryPublicKey(), username: "api@example.test", secret: "s3cret", integrationCode: "CODE", zoneUrl: "https://ws.example.test/ATServicesRest/", ...over });
const post = (path: string, payload: string, headers: Record<string, string> = {}) =>
  fetch(ui.url + path, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin, ...headers }, body: payload });
const lines = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l));

describe("Autotask export window", () => {
  it("serves the page only with this run's token, with a strict CSP", async () => {
    const res = await fetch(ui.url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toMatch(/default-src 'none'/);
    expect(await res.text()).toContain("Export from Autotask");
    expect((await fetch(`${origin}/`)).status).toBe(404);
    expect((await fetch(ui.url.replace(/\/s\/[^/]+\//, "/s/wrong-token-wrong-token-wrong-to/"))).status).toBe(404);
  });

  it("refuses requests from other sites", async () => {
    expect((await post("export", body(), { Origin: "https://evil.example" })).status).toBe(403);
    expect((await fetch(ui.url + "export", { method: "POST", headers: { "Content-Type": "text/plain" }, body: body() })).status).toBe(403);
  });

  it("exports, encrypts and returns the file without the plain data", async () => {
    const out = await lines(await post("export", body()));
    expect(out.filter((m) => m.type === "stage").map((m) => m.stage)).toEqual(["zone", "download", "encrypt"]);
    const done = out.find((m) => m.type === "done");
    expect(done).toMatchObject({ companies: 1, contacts: 1 });
    expect(JSON.stringify(out)).not.toMatch(/Lorikeet|lorikeet\.example|s3cret/);
    const opened = openDirectoryFile(Buffer.from(done.file, "base64")) as { companies: { name: string; contacts: { email: string }[] }[] };
    expect(opened.companies[0]).toMatchObject({ name: "Lorikeet Cafe", contacts: [{ email: "zoe@lorikeet.example" }] });
  });

  it("reports readable errors", async () => {
    expect((await lines(await post("export", body({ secret: "wrong" })))).at(-1)).toMatchObject({ type: "error", message: expect.stringMatching(/rejected the API credentials/) });
    expect((await lines(await post("export", body({ key: "nope" })))).at(-1)).toMatchObject({ type: "error", message: expect.stringMatching(/ttdk1_/) });
    expect((await lines(await post("export", body({ zoneUrl: "http://ws.example.test/" })))).at(-1)).toMatchObject({ type: "error", message: expect.stringMatching(/https/) });
  });
});
