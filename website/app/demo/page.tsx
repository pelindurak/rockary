// /demo: a one-click, fully simulated run of the Rockary flow for people who demo it. No API calls, nothing is saved.
import DemoPlayer from "./DemoPlayer";

export const metadata = {
  title: "Rockary demo",
  description: "Watch a rock get rated, earn a medal and join the leaderboard. Simulated, one click.",
};

export default function DemoPage() {
  return (
    <main className="app wide-app">
      <DemoPlayer />
    </main>
  );
}
