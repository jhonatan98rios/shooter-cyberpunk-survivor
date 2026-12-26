import Link from "next/link";
import { Preload } from "./city/hud/Preload";
import { SettingsButton } from "./city/hud/SettingsMenu";
import { ShopButton } from "./city/hud/ShopMenu";

const buttonBase =
  "w-64 rounded-lg border border-cyan-400/60 px-6 py-3 text-center text-lg font-semibold tracking-wide uppercase transition";

export default function Home() {
  return (
    <main className="flex h-dvh w-screen flex-col items-center justify-center gap-6 bg-[#05060c] text-white">
      <h1 className="mb-6 text-3xl font-bold tracking-widest text-cyan-300 uppercase">
        Cyberpunk Psycho Survivor
      </h1>

      <Link
        href="/city?mode=fps"
        className={`${buttonBase} bg-cyan-500/10 hover:bg-cyan-400/20`}
      >
        Play
      </Link>

      <ShopButton className={`${buttonBase} bg-cyan-500/10 hover:bg-cyan-400/20`} />

      <Link
        href="/simulation"
        className={`${buttonBase} bg-cyan-500/10 hover:bg-cyan-400/20`}
      >
        Simulator
      </Link>

      <SettingsButton className={`${buttonBase} bg-cyan-500/10 hover:bg-cyan-400/20`} />
      <Preload />
    </main>
  );
}
