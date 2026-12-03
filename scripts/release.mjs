import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const packages = [
  { dir: "packages/table", notes: "Headless TanStack Table v9 adapter for Solid 2." },
  { dir: "packages/form", notes: "Headless TanStack Form v1 adapter for Solid 2." },
];

const repository = process.env.RELEASE_REPOSITORY ?? "TryParcel24/tanstack-solid-2-adapters";

for (const entry of packages) {
  const manifest = JSON.parse(readFileSync(join(entry.dir, "package.json"), "utf8"));
  const short = manifest.name.split("/")[1];
  const tag = `${short}-v${manifest.version}`;

  execSync(`pnpm --filter ${manifest.name} run build`, { stdio: "inherit" });

  const packJson = execSync(`npm pack --json --pack-destination ${entry.dir}`, {
    cwd: entry.dir,
    encoding: "utf8",
  });
  const tarball = JSON.parse(packJson)[0].filename;
  const tarballPath = join(entry.dir, tarball);

  const notes = `${entry.notes}\n\nInstall:\n\n\`\`\`sh\npnpm add ${manifest.name}@https://github.com/${repository}/releases/download/${tag}/${tarball}\n\`\`\``;

  execSync(
    `gh release create ${tag} ${tarballPath} --repo ${repository} --title ${tag} --notes ${JSON.stringify(notes)}`,
    { stdio: "inherit" },
  );

  console.log(`released ${tag} -> ${tarball}`);
}