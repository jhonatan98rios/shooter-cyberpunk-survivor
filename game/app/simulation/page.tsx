import Link from "next/link";
import BuildingCollapseDemo from "../components/BuildingCollapseDemo";

export default function SimulationPage() {
  return (
    <div className="relative h-dvh w-screen">
      <BuildingCollapseDemo />
      <Link
        href="/"
        className="absolute bottom-4 left-4 z-20 rounded-md border border-cyan-400/60 bg-black/50 px-3 py-1.5 text-sm font-semibold tracking-wide text-cyan-300 uppercase hover:bg-cyan-400/20 sm:bottom-6 sm:left-6"
      >
        ← Menu
      </Link>
    </div>
  );
}
