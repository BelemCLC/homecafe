import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";

const { outputFiles } = await build({
  entryPoints: ["widget/main.tsx"],
  outdir: "dist",
  bundle: true,
  loader: { ".svg":"dataurl" },
  minify: true,
  format: "esm",
  jsx: "automatic",
  target: "es2020",
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const output = extension => outputFiles.find(file => file.path.endsWith(extension)).text;
const js = output(".js").replace(/<\/script/gi, match => "<\\/" + match.slice(2));
await mkdir("dist", { recursive: true });
await writeFile("dist/homecafe.html", `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HomeCafe</title><style>${output(".css")}</style></head>
<body><div id="root"></div><script type="module">${js}</script></body></html>`);
