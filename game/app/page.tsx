import Link from "next/link";
import { MenuBackdrop } from "./city/hud/MenuBackdrop";
import { SettingsButton } from "./city/hud/SettingsMenu";
import { ShopButton } from "./city/hud/ShopMenu";

export default function Home() {
  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#05060c] text-white">
      <MenuBackdrop />
      {/* the panel is a layer of its own: a blur around the buttons would trap the full-screen settings inside it */}
      <div aria-hidden="true" className="menu-panel" />
      <div className="menu-column">
        <h1 className="menu-title">
          <span>Cyberpunk</span>
          <span>Psycho</span>
          <span>Survivor</span>
        </h1>
        <nav aria-label="Main menu" className="menu-list">
          <Link href="/city?mode=fps" className="menu-item menu-item-main">
            Play
          </Link>
          <ShopButton className="menu-item" />
          <Link href="/simulation" className="menu-item">
            Simulator
          </Link>
          <SettingsButton className="menu-item" />
        </nav>
      </div>
    </main>
  );
}
