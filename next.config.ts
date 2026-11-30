import type { NextConfig } from "next"

const bucketPath = "/storage/v1/object/public/product-images/**"
const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const remotePatterns: NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> = [
  // Permite las imágenes guardadas en los pedidos históricos.
  { protocol: "https", hostname: "fakestoreapi.com", pathname: "/img/**", search: "" },
]

if (projectUrl) {
  remotePatterns.push(new URL(bucketPath, projectUrl))
}

const nextConfig: NextConfig = {
  output: "standalone",
  images: { remotePatterns },
  outputFileTracingIncludes: { "/api/assistant": ["./ai/assistant-instructions.md"] },
}

export default nextConfig
