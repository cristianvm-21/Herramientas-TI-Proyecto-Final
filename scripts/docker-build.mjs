import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"

// pnpm no expone dependencias transitivas en la raíz: resolver desde Next.
const requireFromNext = createRequire(import.meta.resolve("next"))
const { loadEnvConfig } = requireFromNext("@next/env")

// Lee el entorno con las mismas reglas de Next, sin imprimir valores privados.
loadEnvConfig(process.cwd())
const publicNames = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
]
for (const name of publicNames) {
  if (!process.env[name]?.trim()) throw new Error(`Falta ${name}`)
}
const result = spawnSync(
  "docker",
  [
    "build",
    "--tag",
    "tech-store:local",
    ...publicNames.flatMap((name) => ["--build-arg", name]),
    ".",
  ],
  { stdio: "inherit", env: process.env }
)
if (result.error) throw result.error
process.exitCode = result.status ?? 1
