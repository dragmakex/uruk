import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { InteractionFeedback } from "@/components/InteractionFeedback";
import { SiteNav } from "@/components/SiteNav";
import { ThemeFeedbackToast } from "@/components/ThemeFeedbackToast";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "URUKAI",
    template: "%s | URUKAI",
  },
  description:
    "Urukai is an autonomous research engine. This local console specifies runs, watches the agent tournament live, and reads the exported reports.",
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
    { media: "(prefers-color-scheme: light)", color: "#edf0f8" },
    { media: "(prefers-color-scheme: dark)", color: "#080c1b" },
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
    <html lang="en" data-theme="light" suppressHydrationWarning>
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
        <ThemeFeedbackToast />
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
