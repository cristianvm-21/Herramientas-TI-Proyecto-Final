import type { Metadata } from "next"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { SiteFooter } from "@/components/layout/site-footer"
import { SiteHeader } from "@/components/layout/site-header"
import siteConfig from "@/site.config.mjs"
import { AssistantWidget } from "@/components/assistant/assistant-widget"

export const metadata: Metadata = {
  title: siteConfig.title,
  description: siteConfig.description,
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className="antialiased" suppressHydrationWarning>
      <body className="min-h-svh bg-background font-sans text-foreground">
        <ThemeProvider>
          <div className="flex min-h-svh flex-col">
            <SiteHeader />
            <main className="flex-1">{children}</main>
            <SiteFooter />
          </div>
          <AssistantWidget />
        </ThemeProvider>
      </body>
    </html>
  )
}
