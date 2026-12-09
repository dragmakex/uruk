import Image from "next/image";
import Link from "next/link";
import { Button } from "./Button";
import { ThemeToggle } from "./ThemeToggle";

/** The persistent URUKAI Liquid Glass top bar and its primary navigation. */
export function SiteNav() {
  return (
    <header className="site-nav">
      <div className="site-nav-inner">
        <Link href="/" className="wordmark" aria-label="URUKAI home">
          <Image
            src="/logo-light.svg"
            alt=""
            className="wordmark-mark wordmark-mark--light"
            width={34}
            height={34}
            unoptimized
          />
          <Image
            src="/logo-dark.svg"
            alt=""
            className="wordmark-mark wordmark-mark--dark"
            width={34}
            height={34}
            unoptimized
          />
          <span className="wordmark-name">URUKAI</span>
        </Link>
        <nav className="nav-links" aria-label="Primary">
          <Link href="/runs" className="nav-pill">
            Runs
          </Link>
          <Link href="/library" className="nav-pill">
            Library
          </Link>
          {/* The second word drops on the narrowest phones; the name stays. */}
          <Button
            href="/runs/new"
            size="xs"
            className="nav-start"
            aria-label="Start research"
          >
            Start<span className="nav-start-rest">&nbsp;research</span>
          </Button>
          <div className="nav-theme-controls">
            <ThemeToggle />
          </div>
        </nav>
      </div>
    </header>
  );
}
