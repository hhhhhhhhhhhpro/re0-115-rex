import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Script } from "node:vm";

const code = await readFile("src/RE0-115.rex.js");
const source = code.toString("utf8");
new Script(source, { filename: "RE0-115.rex.js" });
const manifest = JSON.parse(source.match(/^var WidgetMetadata = (\{[\s\S]*?\n\});/)[1]);
const version = manifest.version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Invalid module version");
const tag = process.argv[2];
if (tag && tag !== "v" + version) throw new Error("Tag must equal v" + version);
for (const key of ["reCookie", "panCookie"]) {
  const param = manifest.globalParams.find((p) => p.name === key);
  if (!param || (param.value != null && param.value !== "")) throw new Error("Cookie defaults must be empty");
}
if (manifest.globalParams.find((p) => p.name === "allowPoints")?.enumOptions?.[0]?.value !== "0")
  throw new Error("Points must default to disabled");
const banned = [
  /\/(?:share\/receive|files\/(?:add|copy|move|delete|rename)|rb\/delete)\b/i,
  /(?:UID|CID|SEID|csrf_access_token|hdh_sa_token|token)=[A-Za-z0-9_:/.-]{12,}/i,
  /https?:\/\/[A-Za-z0-9.-]*115(?:cdn)?\.com\/s\/[A-Za-z0-9]{4,}/i,
  /[A-Z]:[\\/]+Users[\\/]+|\/(?:home|mnt\/data|Users)\/[^/\s]+/,
  /BEGIN (?:RSA |OPENSSH |EC |ENCRYPTED )?PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30,}/,
];
for (const pattern of banned) {
  if (pattern.test(source)) throw new Error("Publication check failed: " + pattern.source);
}
const filename = "RE0-115-" + version + ".rex.js";
await mkdir("dist", { recursive: true });
await writeFile(join("dist", filename), code);
await writeFile("dist/SHA256SUMS", createHash("sha256").update(code).digest("hex") + "  " + filename + "\n");
console.log("Built " + filename);
