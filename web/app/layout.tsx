import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Urukai | Research in your coding agent",
    template: "%s | Urukai",
  },
  description:
    "Install the Urukai plugin to compare explanations, check sources and write a cited report in your coding agent.",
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
    { media: "(prefers-color-scheme: light)", color: "#f7f3e9" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1321" },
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
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
