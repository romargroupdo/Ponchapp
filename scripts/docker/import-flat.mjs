// node import-flat.mjs <dir-save> <flat.tar> <tag>
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [dir, tar, tag] = process.argv.slice(2);
const digest = readFileSync(`${dir}/../config-digest`, "utf8").trim();
const cfg = JSON.parse(readFileSync(`${dir}/blobs/sha256/${digest}`, "utf8")).config ?? {};
const changes = [];
for (const e of cfg.Env ?? []) changes.push(`ENV ${e.replace("=", "=\"")}"`);
if (cfg.Entrypoint) changes.push(`ENTRYPOINT ${JSON.stringify(cfg.Entrypoint)}`);
if (cfg.Cmd) changes.push(`CMD ${JSON.stringify(cfg.Cmd)}`);
if (cfg.WorkingDir) changes.push(`WORKDIR ${cfg.WorkingDir}`);
if (cfg.User) changes.push(`USER ${cfg.User}`);
if (cfg.StopSignal) changes.push(`STOPSIGNAL ${cfg.StopSignal}`);
for (const p of Object.keys(cfg.ExposedPorts ?? {})) changes.push(`EXPOSE ${p}`);
for (const [k, v] of Object.entries(cfg.Labels ?? {})) changes.push(`LABEL ${JSON.stringify(k)}=${JSON.stringify(v)}`);
const args = ["import", ...changes.flatMap((c) => ["--change", c]), tar, tag];
console.log(execFileSync("docker", args, { encoding: "utf8" }).trim());
console.log(JSON.stringify({ Entrypoint: cfg.Entrypoint, Cmd: cfg.Cmd, User: cfg.User }));
