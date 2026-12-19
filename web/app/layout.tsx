import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Outfit } from "next/font/google";
import type { ReactNode } from "react";
import { InteractionFeedback } from "@/components/InteractionFeedback";
import { SiteNav } from "@/components/SiteNav";
import "./globals.css";

/* Self-hosted at build time: no font request leaves the browser. */
const display = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Urukai — an autonomous research engine that runs on your machine",
    template: "%s | Urukai",
  },
  description:
    "Download Urukai, point it at any OpenAI-compatible model, and run a Supervisor plus six specialist agents that draft, review and rank hypotheses — locally, with every source recorded.",
  icons: {
    icon: [
      { url: "/logo-dark.svg", media: "(prefers-color-scheme: light)" },
      { url: "/logo-light.svg", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/logo-light.svg",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#edf0f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1224" },
  ],
};

/** Applies the stored (or system) theme before first paint so it does not flash. */
const themeInit = `(function () {
  var theme;
  try {
    theme = localStorage.getItem("uruk-theme");
  } catch (e) {
    theme = null;
  }
  if (theme !== "light" && theme !== "dark") {
    theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.dataset.theme = theme;
})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${display.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <div className="glass-backdrop" aria-hidden="true" />
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <SiteNav />
        <InteractionFeedback />

        <main id="main">{children}</main>
      </body>
    </html>
  );
}
