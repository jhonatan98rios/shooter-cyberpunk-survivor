"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LEVELS, levelUrl } from "../config/levels";

// "Play" in the main menu. With one level it starts it; with more it opens a carousel to choose one.

export function PlayButton({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Next.js keeps the menu as it was while he plays: without this the carousel would still be open when he comes back
  useLayoutEffect(() => () => setOpen(false), []);
  if (LEVELS.length === 1) {
    return (
      <Link href={levelUrl(LEVELS[0])} className={className}>
        Play
      </Link>
    );
  }
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <>
      <button ref={button} type="button" onClick={() => setOpen(true)} className={className}>
        Play
      </button>
      {open && createPortal(<LevelCarousel onClose={close} />, document.body)}
    </>
  );
}

// The row scrolls by itself under a finger or a wheel and snaps to a card; the arrows only scroll it. The card in the
// middle is the chosen one.
function LevelCarousel({ onClose }: { onClose: () => void }) {
  const [at, setAt] = useState(0);
  const row = useRef<HTMLUListElement>(null);
  const play = useRef<HTMLAnchorElement>(null);
  const level = LEVELS[at];

  useEffect(() => play.current?.focus({ preventScroll: true }), []);

  const go = (i: number) => {
    const card = row.current?.children[i];
    if (!card) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ behavior: calm ? "auto" : "smooth", inline: "center", block: "nearest" });
  };
  const onScroll = () => {
    const { scrollLeft, clientWidth, children } = row.current!;
    const middle = scrollLeft + clientWidth / 2;
    const off = [...children].map((c) => Math.abs((c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth / 2 - middle));
    setAt(off.indexOf(Math.min(...off)));
  };
  // on the window: a click on a picture takes the focus out of the menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      e.preventDefault(); // the browser would scroll the row a little too
      go(at + step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div role="dialog" aria-modal="true" aria-label="Choose a level" className="level-menu">
      <h2 className="level-heading">Choose a level</h2>
      <div className="relative w-full">
        <ul ref={row} onScroll={onScroll} className="level-row">
          {LEVELS.map(({ map, name, picture }, i) => (
            <li key={map} className={`level-card ${i === at ? "level-card-on" : ""}`}>
              {/* a click on a card at the side brings it to the middle; the buttons below do the same for the keyboard */}
              <Image src={picture} alt="" fill unoptimized draggable={false} onClick={() => go(i)} className="object-cover" />
              <span className="level-name">{name}</span>
            </li>
          ))}
        </ul>
        <Arrow label="Previous level" sign="‹" className="left-2 sm:left-6" disabled={at === 0} onClick={() => go(at - 1)} />
        <Arrow label="Next level" sign="›" className="right-2 sm:right-6" disabled={at === LEVELS.length - 1} onClick={() => go(at + 1)} />
      </div>
      <p aria-live="polite" className="min-h-10 max-w-xl px-4 text-center text-sm text-white/80">
        <span className="sr-only">{level.name}. </span>
        {level.description}
      </p>
      <div className="flex w-full max-w-md gap-4 px-6">
        <button type="button" onClick={onClose} className="menu-item">
          Back
        </button>
        <Link ref={play} href={levelUrl(level)} className="menu-item menu-item-main">
          Play
        </Link>
      </div>
    </div>
  );
}

function Arrow({ label, sign, className, disabled, onClick }: { label: string; sign: string; className: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={`level-arrow ${className}`}>
      <span aria-hidden="true">{sign}</span>
    </button>
  );
}
